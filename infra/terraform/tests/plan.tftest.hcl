# Offline checks of the plan with a mocked AWS provider (no credentials, nothing created).
# Run from infra/terraform after building the bundle:  terraform init && terraform test

mock_provider "aws" {
  mock_data "aws_caller_identity" {
    defaults = { account_id = "123456789012" }
  }
  # Mocked resources need valid-looking ARNs where the provider validates them.
  mock_resource "aws_iam_role" {
    defaults = { arn = "arn:aws:iam::123456789012:role/mock" }
  }
  mock_resource "aws_s3_bucket" {
    defaults = { arn = "arn:aws:s3:::mock-bucket" }
  }
  mock_resource "aws_cloudwatch_log_group" {
    defaults = { arn = "arn:aws:logs:ap-south-1:123456789012:log-group:mock" }
  }
  mock_resource "aws_lambda_function" {
    defaults = { arn = "arn:aws:lambda:ap-south-1:123456789012:function:mock" }
  }
}

variables {
  aws_region         = "ap-south-1"
  cors_origins       = ["https://medical-report-explainer.vercel.app", "http://localhost:5173"]
  gemini_api_key     = "test-gemini-key"
  qdrant_url         = "https://example.cloud.qdrant.io:6333"
  qdrant_api_key     = "test-qdrant-key"
  budget_alert_email = "owner@example.com"
}

run "api_lambda_is_configured_for_production" {
  command = plan

  assert {
    condition     = aws_lambda_function.api.runtime == "nodejs22.x" && aws_lambda_function.api.handler == "index.handler"
    error_message = "Lambda must run the bundled index.mjs on Node 22."
  }
  assert {
    condition     = aws_lambda_function.api.environment[0].variables["BACKGROUND_JOBS"] == "lambda"
    error_message = "Background jobs must run as async Lambda invocations, not in the frozen request."
  }
  assert {
    condition     = aws_lambda_function.api.environment[0].variables["CORS_ORIGIN"] == "https://medical-report-explainer.vercel.app,http://localhost:5173"
    error_message = "CORS_ORIGIN must list every frontend origin, comma-separated."
  }
  assert {
    condition     = aws_lambda_function.api.environment[0].variables["EMBEDDING_PROVIDER"] == "gemini"
    error_message = "Lambda has no Ollama; search embeddings must come from Gemini."
  }
  assert {
    condition     = aws_lambda_function.api.environment[0].variables["MAX_FILE_SIZE_MB"] == "4"
    error_message = "Uploads must stay under the 6 MB Function URL request limit."
  }
  assert {
    condition     = aws_lambda_function.api.environment[0].variables["JOB_STALE_AFTER_MS"] == "360000"
    error_message = "A job is stale one minute after the Lambda timeout."
  }
  assert {
    condition     = aws_lambda_function_event_invoke_config.api.maximum_retry_attempts == 0
    error_message = "AWS must not retry background jobs."
  }
}

run "endpoint_is_public_but_the_bucket_is_private" {
  command = plan

  assert {
    condition     = aws_lambda_function_url.api.authorization_type == "NONE"
    error_message = "The browser calls the Function URL directly."
  }
  assert {
    condition     = aws_lambda_permission.public_url.function_url_auth_type == "NONE"
    error_message = "Public URL permission is limited to the NONE auth type."
  }
  assert {
    condition = alltrue([
      aws_s3_bucket_public_access_block.reports.block_public_acls,
      aws_s3_bucket_public_access_block.reports.block_public_policy,
      aws_s3_bucket_public_access_block.reports.restrict_public_buckets,
    ])
    error_message = "The reports bucket holds patient data and must never be public."
  }
  assert {
    condition     = aws_s3_bucket.reports.bucket == "medical-report-explainer-prod-reports-123456789012"
    error_message = "Bucket name must include the account id to be globally unique."
  }
  assert {
    condition     = one([for r in aws_s3_bucket_lifecycle_configuration.reports.rule : r.expiration[0].days]) == 30
    error_message = "Reports must expire after report_retention_days."
  }
  assert {
    condition     = length(aws_budgets_budget.monthly) == 1
    error_message = "A budget alert is created when an email is given."
  }
}

run "rejects_upload_limits_lambda_cannot_accept" {
  command = plan
  variables {
    max_file_size_mb = 10
  }
  expect_failures = [var.max_file_size_mb]
}

run "rejects_a_local_qdrant" {
  command = plan
  variables {
    qdrant_url = "http://localhost:6333"
  }
  expect_failures = [var.qdrant_url]
}
