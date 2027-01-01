resource "aws_subnet" "public" {
  count                   = 2
  vpc_id                  = aws_vpc.evenza.id
  cidr_block              = ["10.0.1.0/24", "10.0.2.0/24"][count.index]
  availability_zone       = local.azs[count.index]
  map_public_ip_on_launch = true

  tags = {
    Name = "evenza-public-${count.index + 1}"
    Tier = "Public"
  }
}

resource "aws_subnet" "private" {
  count             = 2
  vpc_id            = aws_vpc.evenza.id
  cidr_block        = ["10.0.11.0/24", "10.0.12.0/24"][count.index]
  availability_zone = local.azs[count.index]

  tags = {
    Name = "evenza-private-${count.index + 1}"
    Tier = "Private"
  }
}