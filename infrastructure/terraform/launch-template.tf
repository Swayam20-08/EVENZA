data "aws_ami" "amazon_linux" {
  most_recent = true
  owners      = ["amazon"]

  filter {
    name   = "name"
    values = ["al2023-ami-2023.*-x86_64"]
  }

  filter {
    name   = "virtualization-type"
    values = ["hvm"]
  }
}

resource "aws_launch_template" "evenza" {
  name_prefix   = "evenza-backend-"
  image_id      = data.aws_ami.amazon_linux.id
  instance_type = "t3.micro"

  vpc_security_group_ids = [
    aws_security_group.backend.id
  ]

  iam_instance_profile {
    name = aws_iam_instance_profile.ec2.name
  }

  metadata_options {
    http_endpoint               = "enabled"
    http_tokens                 = "required"
    http_put_response_hop_limit = 2
  }

  user_data = base64encode(templatefile("${path.module}/user_data.sh.tftpl", {
    aws_region           = var.aws_region
    backend_image        = var.backend_image
    cloudwatch_log_group = aws_cloudwatch_log_group.evenza.name
    frontend_origin      = "https://${aws_cloudfront_distribution.evenza.domain_name}"
    database_url_param   = aws_ssm_parameter.database_url.name
    jwt_secret_param     = aws_ssm_parameter.jwt_access_secret.name
    qr_secret_param      = aws_ssm_parameter.qr_ticket_secret.name
    ghcr_username        = var.ghcr_username
    ghcr_token_param     = var.ghcr_token != "" ? aws_ssm_parameter.ghcr_token[0].name : ""
  }))

  tag_specifications {
    resource_type = "instance"

    tags = {
      Name = "evenza-backend"
    }
  }

  update_default_version = true

  depends_on = [
    aws_db_instance.evenza,
    aws_iam_role_policy.ssm_secrets,
    aws_iam_role_policy.cloudwatch_logs,
    aws_ssm_parameter.database_url,
    aws_ssm_parameter.jwt_access_secret,
    aws_ssm_parameter.qr_ticket_secret,
  ]
}