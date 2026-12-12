#!/bin/bash
# Runs inside LocalStack when it is ready: creates the bucket the backend stores reports in.
set -euo pipefail
awslocal s3api head-bucket --bucket "${S3_BUCKET:-medical-reports}" 2>/dev/null \
  || awslocal s3 mb "s3://${S3_BUCKET:-medical-reports}"
