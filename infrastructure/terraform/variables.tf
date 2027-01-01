variable "aws_region" {
  description = "AWS region for EVENZA infrastructure"
  type        = string
  default     = "ap-south-1"
}

variable "environment" {
  description = "Deployment environment"
  type        = string
  default     = "production"
}

variable "db_password" {
  description = "Password for the EVENZA PostgreSQL database"
  type        = string
  sensitive   = true
}