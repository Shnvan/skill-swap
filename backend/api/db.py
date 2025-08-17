import os
from dotenv import load_dotenv
import boto3
import logging

# Load environment variables from .env file
load_dotenv()

# Set up logging
logger = logging.getLogger(__name__)

# Get environment variables with defaults
aws_region = os.getenv("AWS_REGION", "us-east-1")
user_table_name = os.getenv("USER_TABLE_NAME", "skillswap-users")
rating_table_name = os.getenv("RATING_TABLE_NAME", "skillswap-ratings")
report_table_name = os.getenv("REPORT_TABLE_NAME", "skillswap-reports")
task_table_name = os.getenv("TASK_TABLE_NAME", "skillswap-tasks")

# Initialize AWS resources with error handling
try:
    # DynamoDB resource initialization
    dynamodb = boto3.resource("dynamodb", region_name=aws_region)
    
    # S3 client initialization
    s3 = boto3.client("s3", region_name=aws_region)
    
    # Tables initialization
    user_table = dynamodb.Table(user_table_name)
    rating_table = dynamodb.Table(rating_table_name)
    report_table = dynamodb.Table(report_table_name)
    task_table = dynamodb.Table(task_table_name)
    
    logger.info(f"Successfully initialized AWS resources in region: {aws_region}")
    
except Exception as e:
    logger.error(f"Error initializing AWS resources: {e}")
    # Create dummy objects to prevent import errors
    dynamodb = None
    s3 = None
    user_table = None
    rating_table = None
    report_table = None
    task_table = None