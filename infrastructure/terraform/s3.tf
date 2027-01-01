resource "random_id" "bucket_suffix" {
  byte_length = 4
}

resource "aws_s3_bucket" "evenza" {
  bucket = "evenza-assets-${random_id.bucket_suffix.hex}"

  tags = {
    Name = "evenza-assets"
  }
}

resource "aws_s3_bucket_public_access_block" "evenza" {
  bucket = aws_s3_bucket.evenza.id

  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_versioning" "evenza" {
  bucket = aws_s3_bucket.evenza.id

  versioning_configuration {
    status = "Enabled"
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "evenza" {
  bucket = aws_s3_bucket.evenza.id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

resource "aws_iam_role_policy" "s3_access" {
  name = "evenza-s3-access"
  role = aws_iam_role.ec2.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Action = [
          "s3:ListBucket"
        ]
        Resource = aws_s3_bucket.evenza.arn
      },
      {
        Effect = "Allow"
        Action = [
          "s3:GetObject",
          "s3:PutObject",
          "s3:DeleteObject"
        ]
        Resource = "${aws_s3_bucket.evenza.arn}/*"
      }
    ]
  })
}