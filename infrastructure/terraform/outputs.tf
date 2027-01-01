output "cloudfront_url" {
  description = "Live HTTPS URL for the EVENZA frontend and /api/* backend"
  value       = "https://${aws_cloudfront_distribution.evenza.domain_name}"
}

output "alb_dns_name" {
  description = "DNS name of the backend Application Load Balancer"
  value       = aws_lb.evenza.dns_name
}

output "rds_endpoint" {
  description = "Endpoint for the RDS PostgreSQL instance"
  value       = aws_db_instance.evenza.endpoint
}

output "frontend_bucket_name" {
  description = "S3 bucket name where frontend/dist should be uploaded"
  value       = aws_s3_bucket.frontend.id
}

output "assets_bucket_name" {
  description = "S3 bucket name for EVENZA application assets"
  value       = aws_s3_bucket.evenza.id
}

output "asg_name" {
  description = "Name of the backend Auto Scaling Group"
  value       = aws_autoscaling_group.evenza.name
}

output "cloudwatch_log_group" {
  description = "CloudWatch log group receiving backend container logs"
  value       = aws_cloudwatch_log_group.evenza.name
}
