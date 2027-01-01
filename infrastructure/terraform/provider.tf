provider "aws" {
  region = var.aws_region

  default_tags {
    tags = {
      Project     = "EVENZA"
      Environment = var.environment
      ManagedBy   = "Terraform"
    }
  }
}