terraform {
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
  }
}

provider "aws" {
  region = "ap-south-1"
}

locals {
  common_tags = {
    Application = "orders-api"
    Environment = var.environment
    ManagedBy   = "terraform"
    Owner       = "platform"
  }
}

resource "aws_security_group" "orders_api_sg" {
  name        = "orders-api-sg"
  description = "Security group for orders API"
  tags        = local.common_tags

  ingress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]   # wide open
  }
}

resource "aws_s3_bucket" "order_exports" {
  bucket = "ecom-order-exports"
  tags   = local.common_tags
  # no encryption, no versioning
}

resource "aws_db_instance" "orders_db" {
  identifier        = "orders-db"
  engine            = "mysql"
  engine_version    = "5.7"            # outdated
  instance_class    = "db.t3.micro"
  username          = "admin"
  password          = "password123"    # hardcoded
  allocated_storage = 20
  publicly_accessible = true           # exposed to internet
  skip_final_snapshot = true
  tags              = local.common_tags
}
