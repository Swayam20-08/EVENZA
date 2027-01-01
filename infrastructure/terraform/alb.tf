resource "aws_lb" "evenza" {
  name               = "evenza-alb"
  internal           = false
  load_balancer_type = "application"
  security_groups    = [aws_security_group.alb.id]
  subnets            = aws_subnet.public[*].id

  tags = {
    Name = "evenza-alb"
  }
}

resource "aws_lb_target_group" "backend" {
  name     = "evenza-backend-tg"
  port     = 3000
  protocol = "HTTP"
  vpc_id   = aws_vpc.evenza.id

  health_check {
    path                = "/health"
    protocol            = "HTTP"
    matcher             = "200"
    interval            = 30
    healthy_threshold   = 2
    unhealthy_threshold = 3
  }
}

resource "aws_lb_listener" "http" {
  load_balancer_arn = aws_lb.evenza.arn
  port              = 80
  protocol          = "HTTP"

  default_action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.backend.arn
  }
}