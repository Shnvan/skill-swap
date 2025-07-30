# api/config.py
import os
from typing import Optional

class Settings:
    """Application settings and configuration"""
    
    # Database Configuration
    DYNAMODB_REGION: str = os.getenv("AWS_REGION", "us-east-1")
    DYNAMODB_ENDPOINT: Optional[str] = os.getenv("DYNAMODB_ENDPOINT")  # For local development
    
    # Table Names
    USER_TABLE_NAME: str = os.getenv("USER_TABLE_NAME", "skillswap-users")
    TASK_TABLE_NAME: str = os.getenv("TASK_TABLE_NAME", "skillswap-tasks")
    RATING_TABLE_NAME: str = os.getenv("RATING_TABLE_NAME", "skillswap-ratings")
    REPORT_TABLE_NAME: str = os.getenv("REPORT_TABLE_NAME", "skillswap-reports")
    
    # Authentication
    SESSION_EXPIRE_HOURS: int = int(os.getenv("SESSION_EXPIRE_HOURS", "24"))
    JWT_SECRET_KEY: str = os.getenv("JWT_SECRET_KEY", "your-secret-key-change-in-production")
    
    # Email Configuration (for future OTP implementation)
    AWS_SES_REGION: str = os.getenv("AWS_SES_REGION", "us-east-1")
    FROM_EMAIL: str = os.getenv("FROM_EMAIL", "noreply@skillswap.com")
    
    # API Configuration
    API_TITLE: str = "SkillSwap API"
    API_VERSION: str = "1.0.0"
    DEBUG: bool = os.getenv("DEBUG", "True").lower() == "true"
    
    # CORS Configuration
    ALLOWED_ORIGINS: list = [
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://localhost:8080",
        "http://127.0.0.1:8080",
        "*"  # Remove in production and specify exact origins
    ]
    
    # Validation Rules
    MAX_TASK_TITLE_LENGTH: int = 100
    MAX_TASK_DESCRIPTION_LENGTH: int = 1000
    MAX_USER_BIO_LENGTH: int = 250
    MAX_SKILL_LENGTH: int = 50
    
    # Rate Limiting (tasks per user per day)
    MAX_TASKS_PER_DAY: int = int(os.getenv("MAX_TASKS_PER_DAY", "10"))
    MAX_REPORTS_PER_DAY: int = int(os.getenv("MAX_REPORTS_PER_DAY", "5"))

# Create global settings instance
settings = Settings()

# Helper function to check if running in development mode
def is_development() -> bool:
    return settings.DEBUG

# Helper function to get database endpoint
def get_dynamodb_endpoint() -> Optional[str]:
    if is_development() and settings.DYNAMODB_ENDPOINT:
        return settings.DYNAMODB_ENDPOINT
    return None

# Email validation settings
PUP_EMAIL_DOMAIN = "@iskolarngbayan.pup.edu.ph"

def is_valid_pup_email(email: str) -> bool:
    """Check if email is a valid PUP email"""
    return email.lower().endswith(PUP_EMAIL_DOMAIN)

# Logging configuration
def get_log_level() -> str:
    if is_development():
        return "DEBUG"
    return "INFO"