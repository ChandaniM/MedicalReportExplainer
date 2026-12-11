output "api_base_url" {
  description = "Set this as VITE_API_BASE_URL in the frontend host (Vercel / Netlify / Cloudflare Pages)."
  value       = "${trimsuffix(aws_lambda_function_url.api.function_url, "/")}/api/v1"
}

output "health_check_url" {
  description = "Open this to check the API is up."
  value       = "${trimsuffix(aws_lambda_function_url.api.function_url, "/")}/health"
}

output "function_name" {
  description = "Lambda name, for logs: aws logs tail /aws/lambda/<name> --follow"
  value       = aws_lambda_function.api.function_name
}

output "reports_bucket" {
  description = "Private bucket holding uploaded reports."
  value       = aws_s3_bucket.reports.bucket
}

output "max_file_size_mb" {
  description = "Set the frontend VITE_MAX_FILE_SIZE_MB to this value."
  value       = var.max_file_size_mb
}
