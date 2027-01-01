resource "aws_ssm_parameter" "database_url" {
  name        = "/evenza/${var.environment}/database-url"
  description = "PostgreSQL connection URL for EVENZA backend"
  type        = "SecureString"
  value       = "postgresql://${urlencode(aws_db_instance.evenza.username)}:${urlencode(var.db_password)}@${aws_db_instance.evenza.address}:${aws_db_instance.evenza.port}/${urlencode(aws_db_instance.evenza.db_name)}?sslmode=require"
}

resource "aws_ssm_parameter" "jwt_access_secret" {
  name        = "/evenza/${var.environment}/jwt-access-secret"
  description = "JWT access token signing secret for EVENZA backend"
  type        = "SecureString"
  value       = var.jwt_access_secret
}

resource "aws_ssm_parameter" "qr_ticket_secret" {
  name        = "/evenza/${var.environment}/qr-ticket-secret"
  description = "HMAC signing secret for EVENZA QR ticket payloads"
  type        = "SecureString"
  value       = var.qr_ticket_secret
}

resource "aws_ssm_parameter" "ghcr_token" {
  count       = var.ghcr_token != "" ? 1 : 0
  name        = "/evenza/${var.environment}/ghcr-token"
  description = "GitHub Container Registry pull token for private images"
  type        = "SecureString"
  value       = var.ghcr_token
}
