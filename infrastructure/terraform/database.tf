resource "aws_db_subnet_group" "evenza" {
  name       = "evenza-db-subnet-group"
  subnet_ids = aws_subnet.private[*].id

  tags = {
    Name = "evenza-db-subnet-group"
  }
}

resource "aws_security_group" "database" {
  name        = "evenza-db-sg"
  description = "Allow PostgreSQL only from backend"
  vpc_id      = aws_vpc.evenza.id

  ingress {
    from_port       = 5432
    to_port         = 5432
    protocol        = "tcp"
    security_groups = [aws_security_group.backend.id]
  }

  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }
}

resource "aws_db_instance" "evenza" {
  identifier        = "evenza-postgres"
  engine            = "postgres"
  instance_class    = "db.t3.micro"
  allocated_storage = 20
  storage_type      = "gp3"
  storage_encrypted = true

  db_name  = "evenza"
  username = "evenza_app"
  password = var.db_password

  db_subnet_group_name   = aws_db_subnet_group.evenza.name
  vpc_security_group_ids = [aws_security_group.database.id]

  multi_az                = var.db_multi_az
  publicly_accessible     = false
  backup_retention_period = var.db_backup_retention_period

  deletion_protection       = var.db_deletion_protection
  skip_final_snapshot       = var.db_skip_final_snapshot
  final_snapshot_identifier = var.db_skip_final_snapshot ? null : "evenza-postgres-final"

  tags = {
    Name = "evenza-postgres"
  }
}