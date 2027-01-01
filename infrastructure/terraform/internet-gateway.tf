resource "aws_internet_gateway" "evenza" {
  vpc_id = aws_vpc.evenza.id

  tags = {
    Name = "evenza-igw"
  }
}