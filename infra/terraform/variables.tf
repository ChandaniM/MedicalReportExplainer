# ---------- General ----------

variable "project_name" {
  description = "Prefix for every resource name."
  type        = string
  default     = "medical-report-explainer"
}

variable "environment" {
  description = "Environment name, used in tags and resource names."
  type        = string
  default     = "prod"
}

variable "aws_region" {
  description = "Region for the API Lambda and the reports bucket. ap-south-1 (Mumbai) is closest to users in India."
  type        = string
  default     = "ap-south-1"
}

# ---------- Frontend ----------

variable "cors_origins" {
  description = "Frontend origins allowed to call the API, e.g. [\"https://medical-report-explainer.vercel.app\"]. Add http://localhost:5173 to test a local frontend against the deployed API."
  type        = list(string)

  validation {
    condition     = length(var.cors_origins) > 0 && alltrue([for o in var.cors_origins : can(regex("^https?://[^/]+$", o))])
    error_message = "Each origin must look like https://example.com (scheme and host, no trailing slash or path)."
  }
}

# ---------- Secrets (never commit terraform.tfvars) ----------

variable "gemini_api_key" {
  description = "Gemini API key (https://aistudio.google.com/apikey)."
  type        = string
  sensitive   = true
}

variable "qdrant_url" {
  description = "Qdrant Cloud cluster URL, e.g. https://xxxx.ap-south-1-0.aws.cloud.qdrant.io:6333. The explanation step fails without a reachable library."
  type        = string

  validation {
    condition     = can(regex("^https://", var.qdrant_url))
    error_message = "qdrant_url must be an https:// Qdrant Cloud URL (Lambda cannot reach a Qdrant on your laptop)."
  }
}

variable "qdrant_api_key" {
  description = "Qdrant Cloud API key."
  type        = string
  sensitive   = true
}

# ---------- App settings ----------

variable "gemini_model" {
  description = "Gemini model. Empty = the backend default (gemini-flash-lite-latest)."
  type        = string
  default     = ""
}

variable "qdrant_collection" {
  description = "Qdrant collection holding the knowledge library."
  type        = string
  default     = "medical_knowledge"
}

variable "embedding_dimensions" {
  description = "Embedding size. Must match the library in Qdrant (built with Gemini embeddings, see DEPLOY.md)."
  type        = number
  default     = 768
}

variable "rag_min_score" {
  description = "Lowest search score for a library passage to count as a match."
  type        = number
  default     = 0.6
}

variable "max_file_size_mb" {
  description = "Largest report upload. A Lambda Function URL accepts at most 6 MB per request, and the file is base64-encoded on the way in, so 4 MB is the safe maximum."
  type        = number
  default     = 4

  validation {
    condition     = var.max_file_size_mb > 0 && var.max_file_size_mb <= 4
    error_message = "max_file_size_mb must be between 0 and 4 (Lambda request limit). Larger files need direct-to-S3 uploads."
  }
}

variable "rate_limit_max" {
  description = "Requests per 15 minutes per IP (per Lambda instance). The frontend polls every 1.5 s, so the local default of 100 is too low (plan task T-007)."
  type        = number
  default     = 1000
}

# ---------- Lambda sizing ----------

variable "lambda_memory_mb" {
  description = "Lambda memory. More memory also means more CPU; 512 MB is plenty for an API that mostly waits on Gemini."
  type        = number
  default     = 512
}

variable "lambda_timeout_seconds" {
  description = "Lambda timeout. Background extraction and explanation calls to Gemini can take over a minute."
  type        = number
  default     = 300
}

variable "lambda_architecture" {
  description = "arm64 (Graviton) is about 20% cheaper per second than x86_64; the bundle is plain JavaScript, so both work."
  type        = string
  default     = "arm64"

  validation {
    condition     = contains(["arm64", "x86_64"], var.lambda_architecture)
    error_message = "lambda_architecture must be arm64 or x86_64."
  }
}

variable "reserved_concurrency" {
  description = "Cap on parallel Lambda runs, to limit cost if the public URL is abused. -1 = no cap. New AWS accounts often have a total limit of 10, which leaves nothing to reserve; raise the account quota first."
  type        = number
  default     = -1
}

# ---------- Data retention, logs, cost ----------

variable "report_retention_days" {
  description = "Uploaded reports and their JSON are deleted after this many days. They contain patient data; keep this short."
  type        = number
  default     = 30
}

variable "log_retention_days" {
  description = "CloudWatch log retention for the API."
  type        = number
  default     = 14
}

variable "budget_alert_email" {
  description = "Email for AWS budget alerts. Empty = no budget is created."
  type        = string
  default     = ""
}

variable "monthly_budget_usd" {
  description = "Monthly cost (USD) that triggers the budget alert."
  type        = number
  default     = 1
}
