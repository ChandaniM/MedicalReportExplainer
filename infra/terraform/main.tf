locals {
  name          = "${var.project_name}-${var.environment}-api"
  account_id    = data.aws_caller_identity.current.account_id
  function_arn  = "arn:aws:lambda:${var.aws_region}:${local.account_id}:function:${local.name}"
  bundle_source = "${path.module}/../../Backend/dist-lambda/index.mjs"
}

# =====================================================================
# Reports bucket: uploaded reports and their JSON (patient data, private)
# =====================================================================

resource "aws_s3_bucket" "reports" {
  # Bucket names are global, so the account id makes it unique (max 63 characters).
  bucket = "${var.project_name}-${var.environment}-reports-${local.account_id}"
}

resource "aws_s3_bucket_ownership_controls" "reports" {
  bucket = aws_s3_bucket.reports.id
  rule {
    object_ownership = "BucketOwnerEnforced"
  }
}

resource "aws_s3_bucket_public_access_block" "reports" {
  bucket                  = aws_s3_bucket.reports.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_server_side_encryption_configuration" "reports" {
  bucket = aws_s3_bucket.reports.id
  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

resource "aws_s3_bucket_lifecycle_configuration" "reports" {
  bucket = aws_s3_bucket.reports.id

  rule {
    id     = "delete-old-reports"
    status = "Enabled"
    filter {
      prefix = "reports/"
    }
    expiration {
      days = var.report_retention_days
    }
  }
}

# Only HTTPS requests are accepted.
resource "aws_s3_bucket_policy" "reports" {
  bucket     = aws_s3_bucket.reports.id
  depends_on = [aws_s3_bucket_public_access_block.reports]
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Sid       = "DenyInsecureTransport"
      Effect    = "Deny"
      Principal = "*"
      Action    = "s3:*"
      Resource  = [aws_s3_bucket.reports.arn, "${aws_s3_bucket.reports.arn}/*"]
      Condition = { Bool = { "aws:SecureTransport" = "false" } }
    }]
  })
}

# =====================================================================
# Lambda: the Express API, plus its own background jobs (async self-invoke)
# =====================================================================

resource "aws_cloudwatch_log_group" "api" {
  name              = "/aws/lambda/${local.name}"
  retention_in_days = var.log_retention_days
}

resource "aws_iam_role" "api" {
  name = local.name
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Principal = { Service = "lambda.amazonaws.com" }
      Action    = "sts:AssumeRole"
    }]
  })
}

resource "aws_iam_role_policy" "api" {
  name = "${local.name}-permissions"
  role = aws_iam_role.api.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid      = "WriteLogs"
        Effect   = "Allow"
        Action   = ["logs:CreateLogStream", "logs:PutLogEvents"]
        Resource = "${aws_cloudwatch_log_group.api.arn}:*"
      },
      {
        Sid      = "ReadWriteReports"
        Effect   = "Allow"
        Action   = ["s3:GetObject", "s3:PutObject"]
        Resource = "${aws_s3_bucket.reports.arn}/reports/*"
      },
      {
        # Without ListBucket, S3 answers 403 instead of 404 for a missing object, and the API
        # could not tell "not uploaded / not ready yet" from a real error.
        Sid      = "TellMissingFromForbidden"
        Effect   = "Allow"
        Action   = "s3:ListBucket"
        Resource = aws_s3_bucket.reports.arn
      },
      {
        # Background jobs: the API starts an async run of itself for Gemini work.
        Sid      = "StartBackgroundJobs"
        Effect   = "Allow"
        Action   = "lambda:InvokeFunction"
        Resource = local.function_arn
      },
    ]
  })
}

# Build the bundle first: cd Backend && npm run build:lambda (deploy-backend.sh does this).
data "archive_file" "api" {
  type        = "zip"
  source_file = local.bundle_source
  output_path = "${path.module}/build/api.zip"
}

resource "aws_lambda_function" "api" {
  function_name                  = local.name
  description                    = "Medical Report Explainer API (Express) and its background jobs"
  role                           = aws_iam_role.api.arn
  runtime                        = "nodejs22.x"
  architectures                  = [var.lambda_architecture]
  handler                        = "index.handler"
  filename                       = data.archive_file.api.output_path
  source_code_hash               = data.archive_file.api.output_base64sha256
  memory_size                    = var.lambda_memory_mb
  timeout                        = var.lambda_timeout_seconds
  reserved_concurrent_executions = var.reserved_concurrency

  logging_config {
    log_format = "Text"
    log_group  = aws_cloudwatch_log_group.api.name
  }

  environment {
    variables = {
      NODE_ENV         = "production"
      CORS_ORIGIN      = join(",", var.cors_origins)
      STORAGE_DRIVER   = "s3"
      S3_BUCKET        = aws_s3_bucket.reports.bucket
      S3_REGION        = var.aws_region
      MAX_FILE_SIZE_MB = tostring(var.max_file_size_mb)
      RATE_LIMIT_MAX   = tostring(var.rate_limit_max)
      TRUST_PROXY_HOPS = "1"
      BACKGROUND_JOBS  = "lambda"
      # A job still "processing" after the Lambda timeout (plus a margin) crashed: report it as failed.
      JOB_STALE_AFTER_MS   = tostring((var.lambda_timeout_seconds + 60) * 1000)
      GEMINI_API_KEY       = var.gemini_api_key
      GEMINI_MODEL         = var.gemini_model
      QDRANT_URL           = var.qdrant_url
      QDRANT_API_KEY       = var.qdrant_api_key
      QDRANT_COLLECTION    = var.qdrant_collection
      EMBEDDING_PROVIDER   = "gemini"
      EMBEDDING_DIMENSIONS = tostring(var.embedding_dimensions)
      RAG_MIN_SCORE        = tostring(var.rag_min_score)
    }
  }

  depends_on = [aws_iam_role_policy.api, aws_cloudwatch_log_group.api]
}

# Background jobs store their own failed status; AWS must not run them twice.
resource "aws_lambda_function_event_invoke_config" "api" {
  function_name                = aws_lambda_function.api.function_name
  maximum_retry_attempts       = 0
  maximum_event_age_in_seconds = 3600
}

# =====================================================================
# Public HTTPS endpoint: Lambda Function URL (no API Gateway, no extra cost,
# no 30-second limit). CORS is handled by the Express app, not here.
# =====================================================================

resource "aws_lambda_function_url" "api" {
  function_name      = aws_lambda_function.api.function_name
  authorization_type = "NONE"
  invoke_mode        = "BUFFERED"
}

# Since October 2025 a public function URL needs both permissions below.
resource "aws_lambda_permission" "public_url" {
  statement_id           = "AllowPublicFunctionUrl"
  action                 = "lambda:InvokeFunctionUrl"
  function_name          = aws_lambda_function.api.function_name
  principal              = "*"
  function_url_auth_type = "NONE"
}

# The second permission must carry the lambda:InvokedViaFunctionUrl condition; without it anyone
# with AWS credentials could invoke the function directly (and fake background jobs). The AWS
# provider has no argument for that condition yet, so the AWS CLI (v2, Oct 2025 or newer) adds it.
# It runs again whenever the function is replaced; deleting the function deletes the permission.
resource "terraform_data" "public_invoke_via_url" {
  triggers_replace = [aws_lambda_function.api.arn]

  provisioner "local-exec" {
    command = <<-EOT
      aws lambda remove-permission --region ${var.aws_region} --function-name ${aws_lambda_function.api.function_name} --statement-id AllowPublicInvokeViaFunctionUrl >/dev/null 2>&1 || true
      aws lambda add-permission --region ${var.aws_region} --function-name ${aws_lambda_function.api.function_name} \
        --statement-id AllowPublicInvokeViaFunctionUrl --action lambda:InvokeFunction --principal '*' --invoked-via-function-url
    EOT
  }

  depends_on = [aws_lambda_permission.public_url]
}
