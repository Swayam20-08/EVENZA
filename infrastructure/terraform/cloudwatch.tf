resource "aws_cloudwatch_log_group" "evenza" {
  name              = "/evenza/backend"
  retention_in_days = 7

  tags = {
    Name = "evenza-backend-logs"
  }
}

resource "aws_cloudwatch_metric_alarm" "high_cpu" {
  alarm_name          = "evenza-high-cpu"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 2
  metric_name         = "CPUUtilization"
  namespace           = "AWS/EC2"
  period              = 300
  statistic           = "Average"
  threshold           = 80

  dimensions = {
    AutoScalingGroupName = aws_autoscaling_group.evenza.name
  }

  alarm_description = "Average EVENZA EC2 CPU utilization is above 80%"
}