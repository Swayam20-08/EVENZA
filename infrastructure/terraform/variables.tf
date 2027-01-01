variable "aws_region" {
  description = "AWS region for EVENZA infrastructure"
  type        = string
  default     = "ap-southeast-2"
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

variable "jwt_access_secret" {
  description = "Secret used to sign JWT access tokens (minimum 32 characters)"
  type        = string
  sensitive   = true

  validation {
    condition     = length(var.jwt_access_secret) >= 32
    error_message = "jwt_access_secret must be at least 32 characters."
  }
}

variable "qr_ticket_secret" {
  description = "Secret used to sign QR ticket payloads (minimum 32 characters)"
  type        = string
  sensitive   = true

  validation {
    condition     = length(var.qr_ticket_secret) >= 32
    error_message = "qr_ticket_secret must be at least 32 characters."
  }
}

variable "backend_image" {
  description = "Docker image for the EVENZA backend container"
  type        = string
  default     = "ghcr.io/swayam20-08/evenza-backend:latest"
}

variable "ghcr_username" {
  description = "Optional GitHub username if the GHCR package is private"
  type        = string
  default     = ""
}

variable "ghcr_token" {
  description = "Optional GitHub token (read:packages) if the GHCR package is private"
  type        = string
  sensitive   = true
  default     = ""
}

variable "db_multi_az" {
  description = "Enable Multi-AZ standby for RDS PostgreSQL (higher cost; set true for HA failover demos)"
  type        = bool
  default     = false
}

variable "db_deletion_protection" {
  description = "Protect RDS instance from accidental deletion (set true for long-lived production)"
  type        = bool
  default     = false
}

variable "db_skip_final_snapshot" {
  description = "Skip final RDS snapshot on destroy (set true for disposable demos)"
  type        = bool
  default     = true
}

variable "db_backup_retention_period" {
  description = "Automated RDS backup retention in days (0 required on AWS Free Plan)"
  type        = number
  default     = 0
}

variable "asg_min_size" {
  description = "Minimum number of EC2 instances in the Auto Scaling Group"
  type        = number
  default     = 2
}

variable "asg_desired_capacity" {
  description = "Desired number of EC2 instances in the Auto Scaling Group"
  type        = number
  default     = 2
}

variable "asg_max_size" {
  description = "Maximum number of EC2 instances in the Auto Scaling Group"
  type        = number
  default     = 4
}