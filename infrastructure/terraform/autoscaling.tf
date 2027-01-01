resource "aws_autoscaling_group" "evenza" {
  name             = "evenza-backend-asg"
  min_size         = var.asg_min_size
  desired_capacity = var.asg_desired_capacity
  max_size         = var.asg_max_size

  # Public subnets avoid NAT Gateway charges (~$35/mo) on credit-limited accounts.
  # Security group still restricts inbound traffic to port 3000 from the ALB only (no SSH).
  vpc_zone_identifier = aws_subnet.public[*].id

  target_group_arns = [
    aws_lb_target_group.backend.arn
  ]

  health_check_type         = "ELB"
  health_check_grace_period = 300

  launch_template {
    id      = aws_launch_template.evenza.id
    version = "$Latest"
  }

  tag {
    key                 = "Name"
    value               = "evenza-backend"
    propagate_at_launch = true
  }
}

resource "aws_autoscaling_policy" "cpu" {
  name                   = "evenza-cpu-scaling"
  autoscaling_group_name = aws_autoscaling_group.evenza.name
  policy_type            = "TargetTrackingScaling"

  target_tracking_configuration {
    predefined_metric_specification {
      predefined_metric_type = "ASGAverageCPUUtilization"
    }

    target_value = 60
  }
}