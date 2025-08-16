# api/config.py
import os
from typing import Optional, List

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
    
    # Gmail SMTP Configuration for OTP
    GMAIL_EMAIL: str = os.getenv("GMAIL_EMAIL", "noreplypupskillswap@gmail.com")
    GMAIL_APP_PASSWORD: str = os.getenv("GMAIL_APP_PASSWORD", "")
    GMAIL_MAX_RETRIES: int = int(os.getenv("GMAIL_MAX_RETRIES", "3"))
    GMAIL_RETRY_DELAY: float = float(os.getenv("GMAIL_RETRY_DELAY", "2.0"))
    GMAIL_CONNECTION_TIMEOUT: int = int(os.getenv("GMAIL_CONNECTION_TIMEOUT", "30"))
    ENABLE_CONSOLE_OTP: bool = os.getenv("ENABLE_CONSOLE_OTP", "True").lower() == "true"
    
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
    
    # NEW: PUP-specific validation rules
    MAX_PROGRAM_LENGTH: int = 100
    MIN_PROGRAM_LENGTH: int = 2
    MAX_SKILLS_OFFERED: int = 10
    MAX_SKILLS_WANTED: int = 10
    MIN_SKILLS_OFFERED: int = 1
    
    # Rate Limiting (tasks per user per day)
    MAX_TASKS_PER_DAY: int = int(os.getenv("MAX_TASKS_PER_DAY", "10"))
    MAX_REPORTS_PER_DAY: int = int(os.getenv("MAX_REPORTS_PER_DAY", "5"))

# Create global settings instance
settings = Settings()

# NEW: PUP Branch/Campus constants
PUP_BRANCHES: List[str] = [
    "Manila",
    "Taguig", 
    "Quezon City",
    "San Juan",
    "Makati",
    "Parañaque",
    "Lopez",
    "Mulanay", 
    "Ragay",
    "Sariaya",
    "Sto. Tomas (Batangas)",
    "Cabiao",
    "Pulilan"
]

# NEW: Year level constants
YEAR_LEVELS: List[str] = [
    "1st Year",
    "2nd Year", 
    "3rd Year",
    "4th Year",
    "5th Year",
    "Graduate"
]

# NEW: Common PUP Programs (can be expanded)
COMMON_PUP_PROGRAMS: List[str] = [
    # College of Engineering
    "BS Civil Engineering",
    "BS Computer Engineering", 
    "BS Electrical Engineering",
    "BS Electronics Engineering",
    "BS Industrial Engineering",
    "BS Mechanical Engineering",
    "BS Mining Engineering",
    "BS Geodetic Engineering",
    
    # College of Computer and Information Sciences
    "BS Computer Science",
    "BS Information Technology",
    "BS Information Systems",
    
    # College of Business Administration
    "BS Accountancy",
    "BS Business Administration",
    "BS Entrepreneurship",
    "BS Marketing Management",
    "BS Human Resource Management",
    
    # College of Liberal Arts
    "BA Communication Research",
    "BA English Language Studies",
    "BA Journalism",
    "BA Literature",
    "AB Psychology",
    
    # College of Science
    "BS Biology",
    "BS Chemistry", 
    "BS Physics",
    "BS Mathematics",
    "BS Statistics",
    
    # College of Architecture, Design and the Built Environment
    "BS Architecture",
    "BS Interior Design",
    
    # Graduate Programs
    "Master of Science in Computer Science",
    "Master of Business Administration",
    "Master of Engineering",
    "PhD in Engineering",
    "PhD in Computer Science"
]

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

# NEW: PUP-specific validation functions
def is_valid_pup_branch(branch: str) -> bool:
    """Check if branch is a valid PUP branch"""
    return branch in PUP_BRANCHES

def is_valid_year_level(year: str) -> bool:
    """Check if year level is valid"""
    return year in YEAR_LEVELS

def is_valid_program_length(program: str) -> bool:
    """Check if program name meets length requirements"""
    return settings.MIN_PROGRAM_LENGTH <= len(program.strip()) <= settings.MAX_PROGRAM_LENGTH

def validate_skills_list(skills: List[str], max_count: int, min_count: int = 0) -> tuple[bool, str]:
    """
    Validate skills list
    Returns: (is_valid, error_message)
    """
    if len(skills) < min_count:
        return False, f"At least {min_count} skill(s) required"
    
    if len(skills) > max_count:
        return False, f"Maximum {max_count} skills allowed"
    
    # Check for duplicates
    skills_lower = [skill.lower().strip() for skill in skills]
    if len(skills_lower) != len(set(skills_lower)):
        return False, "Duplicate skills not allowed"
    
    # Check individual skill length
    for skill in skills:
        skill_clean = skill.strip()
        if len(skill_clean) < 2:
            return False, "Each skill must be at least 2 characters long"
        if len(skill_clean) > settings.MAX_SKILL_LENGTH:
            return False, f"Each skill must be less than {settings.MAX_SKILL_LENGTH} characters"
    
    return True, ""

# Logging configuration
def get_log_level() -> str:
    if is_development():
        return "DEBUG"
    return "INFO"