from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, EmailStr
import smtplib
import ssl
import random
import time
import logging
import os
import asyncio
from pathlib import Path
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart

# Load environment variables
try:
    from dotenv import load_dotenv
    # Look for .env file in parent directory (root of project)
    env_path = Path(__file__).parent.parent.parent / '.env'
    load_dotenv(env_path)
except ImportError:
    # dotenv not installed, will use os.getenv with defaults
    pass

# Set up logging to see detailed error messages
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

router = APIRouter()

# Temporary OTP storage (replace with DB or Redis in prod)
otp_store = {}

class OTPRequest(BaseModel):
    email: EmailStr

class OTPVerification(BaseModel):
    email: EmailStr
    otp: str

# Gmail SMTP configuration
class GmailSMTPConfig:
    def __init__(self):
        self.sender_email = os.getenv("GMAIL_EMAIL", "noreplypupskillswap@gmail.com")
        self.sender_password = os.getenv("GMAIL_APP_PASSWORD", "bxpa lysn fbrn vhbi")
        self.smtp_server = "smtp.gmail.com"
        self.smtp_port = 587
        self.max_retries = int(os.getenv("GMAIL_MAX_RETRIES", "3"))
        self.retry_delay = float(os.getenv("GMAIL_RETRY_DELAY", "2.0"))
        self.connection_timeout = int(os.getenv("GMAIL_CONNECTION_TIMEOUT", "30"))
        self.enable_console_otp = os.getenv("ENABLE_CONSOLE_OTP", "True").lower() == "true"
        self.is_debug = os.getenv("DEBUG", "True").lower() == "true"

gmail_config = GmailSMTPConfig()

async def send_email_with_retry(to_email: str, subject: str, body: str) -> dict:
    """Send email via Gmail SMTP with retry logic"""
    
    # Validate configuration
    if not gmail_config.sender_email or not gmail_config.sender_password:
        if gmail_config.enable_console_otp:
            logger.warning("Gmail not configured, but OTP shown in console for development")
            return {"success": True, "provider": "console_only", "development_note": "Check console for OTP code"}
        raise HTTPException(status_code=500, detail="Email configuration not properly set")
    
    # Validate email format
    if not to_email or "@" not in to_email:
        raise HTTPException(status_code=400, detail="Invalid email format")
    
    last_error = None
    
    for attempt in range(gmail_config.max_retries):
        try:
            logger.info(f"Email attempt {attempt + 1}/{gmail_config.max_retries} to {to_email}")
            
            # Create email message
            msg = MIMEMultipart()
            msg['From'] = gmail_config.sender_email
            msg['To'] = to_email
            msg['Subject'] = subject
            msg.attach(MIMEText(body, 'plain'))

            # Enhanced SMTP connection with better settings
            context = ssl.create_default_context()
            context.check_hostname = False
            context.verify_mode = ssl.CERT_NONE
            
            # Use connection timeout and better error handling
            with smtplib.SMTP(gmail_config.smtp_server, gmail_config.smtp_port, timeout=gmail_config.connection_timeout) as server:
                if gmail_config.is_debug:
                    server.set_debuglevel(1)
                
                server.starttls(context=context)
                server.login(gmail_config.sender_email, gmail_config.sender_password)
                server.sendmail(gmail_config.sender_email, to_email, msg.as_string())
            
            logger.info(f"✅ Email sent successfully to {to_email} on attempt {attempt + 1}")
            return {
                "success": True,
                "provider": "gmail_smtp",
                "message": f"Email sent successfully on attempt {attempt + 1}",
                "attempts": attempt + 1
            }
            
        except smtplib.SMTPAuthenticationError as e:
            logger.error(f"[ERROR] SMTP Authentication failed on attempt {attempt + 1}: {str(e)}")
            last_error = f"Gmail authentication failed: {str(e)}"
            # Don't retry auth errors
            break
            
        except smtplib.SMTPConnectError as e:
            logger.error(f"[ERROR] SMTP Connection failed on attempt {attempt + 1}: {str(e)}")
            last_error = f"Could not connect to Gmail server: {str(e)}"
            
        except smtplib.SMTPRecipientsRefused as e:
            logger.error(f"[ERROR] SMTP Recipients refused on attempt {attempt + 1}: {str(e)}")
            last_error = f"Email address was rejected: {str(e)}"
            # Don't retry recipient errors
            break
            
        except smtplib.SMTPServerDisconnected as e:
            logger.error(f"[ERROR] SMTP Server disconnected on attempt {attempt + 1}: {str(e)}")
            last_error = f"Email server connection lost: {str(e)}"
            
        except Exception as e:
            logger.error(f"[ERROR] Unexpected email error on attempt {attempt + 1}: {str(e)}")
            last_error = f"Failed to send email: {str(e)}"
        
        # Wait before retry (except on last attempt)
        if attempt < gmail_config.max_retries - 1:
            wait_time = gmail_config.retry_delay * (2 ** attempt)  # Exponential backoff
            logger.info(f"Waiting {wait_time} seconds before retry...")
            await asyncio.sleep(wait_time)
    
    # All attempts failed
    logger.error(f"[ERROR] All {gmail_config.max_retries} email attempts failed for {to_email}")
    return {
        "success": False,
        "provider": "gmail_smtp",
        "error": last_error,
        "attempts": gmail_config.max_retries
    }

@router.post("/send-otp")
async def send_otp(data: OTPRequest):
    """
    Main OTP sending endpoint with Gmail SMTP and retry logic
    
    This endpoint:
    1. Validates PUP email format
    2. Generates 6-digit OTP
    3. Sends email with retry logic (up to 3 attempts)
    4. Shows OTP in console for development
    """
    email = data.email.lower().strip()

    # Validate PUP email format
    if not email.endswith("@iskolarngbayan.pup.edu.ph"):
        raise HTTPException(status_code=400, detail="Invalid PUP email format. Please use your @iskolarngbayan.pup.edu.ph email address.")

    # Generate OTP
    otp = str(random.randint(100000, 999999))
    otp_store[email] = {"otp": otp, "expires": time.time() + 600}  # 10 minutes expiry

    # Development mode: Always show OTP in console
    if gmail_config.enable_console_otp:
        logger.info(f"[OTP] DEVELOPMENT OTP for {email}: {otp}")
        print(f"\n{'='*50}")
        print(f"[OTP] OTP CODE FOR {email}")
        print(f"Code: {otp}")
        print(f"{'='*50}\n")

    try:
        # Send email with retry logic
        subject = "SkillSwap OTP Code"
        body = f"""Your One-Time Password (OTP) is: {otp}

Please enter this code to complete your verification. This OTP will expire in 10 minutes.

If you did not request this, please ignore this message.

Best regards,
SkillSwap Team
Polytechnic University of the Philippines"""

        result = await send_email_with_retry(email, subject, body)
        
        if result["success"]:
            logger.info(f"✅ OTP sent successfully to {email} via {result['provider']} in {result.get('attempts', 1)} attempt(s)")
            
            response_data = {
                "message": "OTP sent successfully",
                "email": email,
                "provider": result["provider"],
                "attempts": result.get("attempts", 1)
            }
            
            if gmail_config.enable_console_otp:
                response_data["development_note"] = "Check console for OTP code"
                
            return response_data
        else:
            logger.error(f"[ERROR] Failed to send OTP to {email} after {result.get('attempts', 0)} attempts: {result.get('error')}")
            
            # If console OTP is enabled, still succeed for development
            if gmail_config.enable_console_otp:
                return {
                    "message": "OTP sent successfully (console only for development)",
                    "email": email,
                    "provider": "console_only",
                    "development_note": "Check console for OTP code. Email delivery failed but OTP is available in console.",
                    "email_error": result.get("error")
                }
            
            raise HTTPException(
                status_code=500,
                detail=f"Failed to send OTP after {result.get('attempts', 0)} attempts. Please try again or contact support if the problem persists."
            )
            
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"[ERROR] Unexpected error sending OTP to {email}: {str(e)}")
        raise HTTPException(
            status_code=500,
            detail=f"An unexpected error occurred while sending OTP: {str(e)}"
        )

@router.post("/verify-otp")
async def verify_otp(data: OTPVerification):
    """
    Verify OTP code
    
    This endpoint:
    1. Validates email format and OTP format
    2. Checks if OTP exists and hasn't expired
    3. Verifies the OTP code
    4. Removes OTP after successful verification (one-time use)
    """
    email = data.email.lower().strip()
    entered_otp = data.otp.strip()
   
    # Validate email format
    if not email.endswith("@iskolarngbayan.pup.edu.ph"):
        raise HTTPException(status_code=400, detail="Invalid PUP email format")
   
    # Validate OTP format
    if not entered_otp.isdigit() or len(entered_otp) != 6:
        raise HTTPException(status_code=400, detail="OTP must be exactly 6 digits")
   
    # Check if OTP exists for this email
    if email not in otp_store:
        raise HTTPException(status_code=400, detail="No OTP found for this email. Please request a new OTP.")
   
    stored_data = otp_store[email]
    stored_otp = stored_data["otp"]
    expires_at = stored_data["expires"]
   
    # Check if OTP has expired
    current_time = time.time()
    if current_time > expires_at:
        # Remove expired OTP
        del otp_store[email]
        raise HTTPException(status_code=400, detail="OTP has expired. Please request a new one.")
   
    # Verify the OTP
    if entered_otp != stored_otp:
        raise HTTPException(status_code=400, detail="Invalid OTP. Please check your code and try again.")
   
    # OTP is valid - remove it from store (one-time use)
    del otp_store[email]
    
    logger.info(f"✅ OTP verified successfully for {email}")
   
    return {
        "message": "OTP verified successfully",
        "email": email,
        "verified": True
    }

@router.post("/resend-otp")
async def resend_otp(data: OTPRequest):
    """Resend OTP - same as send-otp but with different endpoint name for clarity"""
    return await send_otp(data)

# Optional: Endpoint to check OTP status (for debugging)
@router.get("/otp-status/{email}")
async def check_otp_status(email: str):
    """Check if OTP exists and when it expires (for debugging only)"""
    email = email.lower().strip()
    
    if email not in otp_store:
        return {"exists": False, "message": "No OTP found"}
   
    stored_data = otp_store[email]
    expires_at = stored_data["expires"]
    current_time = time.time()
    time_remaining = max(0, expires_at - current_time)
   
    return {
        "exists": True,
        "expires_in_seconds": round(time_remaining),
        "expired": time_remaining <= 0,
        "email": email
    }

# Test endpoint for Gmail configuration
@router.post("/test-gmail-config")
async def test_gmail_config():
    """Test Gmail SMTP configuration without sending emails (for debugging)"""
    try:
        if not gmail_config.sender_email or not gmail_config.sender_password:
            return {
                "status": "error",
                "message": "Gmail credentials not configured",
                "config": {
                    "email_configured": bool(gmail_config.sender_email),
                    "password_configured": bool(gmail_config.sender_password),
                    "console_otp_enabled": gmail_config.enable_console_otp
                }
            }
        
        # Test connection without sending email
        context = ssl.create_default_context()
        context.check_hostname = False
        context.verify_mode = ssl.CERT_NONE
        
        with smtplib.SMTP(gmail_config.smtp_server, gmail_config.smtp_port, timeout=gmail_config.connection_timeout) as server:
            server.starttls(context=context)
            server.login(gmail_config.sender_email, gmail_config.sender_password)
        
        return {
            "status": "success",
            "message": "Gmail SMTP connection successful",
            "config": {
                "sender_email": gmail_config.sender_email,
                "smtp_server": gmail_config.smtp_server,
                "smtp_port": gmail_config.smtp_port,
                "max_retries": gmail_config.max_retries,
                "retry_delay": gmail_config.retry_delay,
                "connection_timeout": gmail_config.connection_timeout,
                "console_otp_enabled": gmail_config.enable_console_otp,
                "debug_enabled": gmail_config.is_debug
            }
        }
        
    except Exception as e:
        return {
            "status": "error",
            "message": f"Gmail SMTP test failed: {str(e)}",
            "error_type": type(e).__name__,
            "config": {
                "email_configured": bool(gmail_config.sender_email),
                "password_configured": bool(gmail_config.sender_password),
                "console_otp_enabled": gmail_config.enable_console_otp
            }
        }