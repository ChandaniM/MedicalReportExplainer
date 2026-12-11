#!/usr/bin/env bash
# Builds the API into one Lambda bundle and deploys it with Terraform.
# Needs: Node 22+, Terraform 1.6+, AWS CLI v2 signed in (aws configure / aws sso login),
# and infra/terraform/terraform.tfvars filled in (copy terraform.tfvars.example).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"

echo "==> Testing and bundling the backend"
cd "$ROOT/Backend"
npm ci
npx vitest run
npm run build:lambda

echo "==> Deploying with Terraform"
cd "$ROOT/infra/terraform"
if [ ! -f terraform.tfvars ]; then
  echo "Missing infra/terraform/terraform.tfvars. Copy terraform.tfvars.example and fill it in." >&2
  exit 1
fi
terraform init -input=false
terraform apply

echo
echo "==> Checking the API"
curl -fsS "$(terraform output -raw health_check_url)" && echo
echo "Frontend setting: VITE_API_BASE_URL=$(terraform output -raw api_base_url)"
