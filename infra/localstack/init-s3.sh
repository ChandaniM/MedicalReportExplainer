#!/bin/sh
# Runs inside LocalStack once S3 is ready: creates the private reports bucket.
set -e
awslocal s3api create-bucket --bucket "$S3_BUCKET" --create-bucket-configuration LocationConstraint="$S3_REGION" 2>/dev/null \
  || awslocal s3api head-bucket --bucket "$S3_BUCKET"
awslocal s3api put-public-access-block --bucket "$S3_BUCKET" \
  --public-access-block-configuration BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true
echo "bucket ready: $S3_BUCKET"
