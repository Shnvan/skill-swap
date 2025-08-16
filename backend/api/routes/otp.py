from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, EmailStr
import smtplib
import ssl
import random
import time
import logging
import os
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

# Import the new email service
from api.email_service import email_service




# Set up logging to see detailed error messages
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)




router = APIRouter()




# Temporary OTP storage (replace with DB or Redis in prod)
otp_store = {}




class OTPRequest(BaseModel):
    email: EmailStr


# Main OTP sending endpoint (used by frontend)
@router.post("/send-otp")
async def send_otp(data: OTPRequest):
    """Main OTP sending endpoint with multiple provider fallback"""
    email = data.email

    # Validate PUP email format
    if not email.endswith("@iskolarngbayan.pup.edu.ph"):
        raise HTTPException(status_code=400, detail="Invalid PUP email")

    # Generate OTP
    otp = str(random.randint(100000, 999999))
    otp_store[email] = {"otp": otp, "expires": time.time() + 600}

    try:
        # Use the new email service with fallback
        result = await email_service.send_otp_email(email, otp)
        
        if result["success"]:
            logger.info(f"✅ OTP sent successfully to {email} via {result['provider']}")
            return {
                "message": "OTP sent successfully",
                "email": email,
                "provider": result["provider"],
                "development_note": result.get("development_note")
            }
        else:
            logger.error(f"[ERROR] All email providers failed for {email}: {result.get('errors', [])}")
            raise HTTPException(
                status_code=500,
                detail=f"Failed to send OTP. All email providers failed."
            )
            
    except Exception as e:
        logger.error(f"[ERROR] Unexpected error sending OTP to {email}: {str(e)}")
        raise HTTPException(
            status_code=500,
            detail=f"Failed to send OTP: {str(e)}"
        )

# Alternative version using Gmail (if you want to switch)
@router.post("/send-otp-gmail")
async def send_otp_gmail(data: OTPRequest):
    """Alternative implementation using Gmail SMTP"""
    email = data.email




    if not email.endswith("@iskolarngbayan.pup.edu.ph"):
        raise HTTPException(status_code=400, detail="Invalid PUP email")




    otp = str(random.randint(100000, 999999))
    otp_store[email] = {"otp": otp, "expires": time.time() + 600}




    # Get email credentials from environment variables
    sender_email = os.getenv("GMAIL_EMAIL", "noreplypupskillswap@gmail.com")
    sender_password = os.getenv("GMAIL_APP_PASSWORD", "bxpa lysn fbrn vhbi")
    enable_console_otp = os.getenv("ENABLE_CONSOLE_OTP", "True").lower() == "true"
    is_debug = os.getenv("DEBUG", "True").lower() == "true"




    try:
        # Development mode: Always show OTP in console for testing
        if enable_console_otp:
            logger.info(f"[OTP] DEVELOPMENT OTP for {email}: {otp}")
            print(f"\n{'='*50}")
            print(f"[OTP] OTP CODE FOR {email}")
            print(f"Code: {otp}")
            print(f"{'='*50}\n")
        
        # Validate email credentials
        if not sender_email or not sender_password:
            if enable_console_otp:
                logger.warning("Email not configured, but OTP shown in console for development")
                return {"message": "OTP sent successfully", "development_note": "Check console for OTP code"}
            raise HTTPException(status_code=500, detail="Email configuration not properly set")
        
        # Validate email format more strictly
        if not email or "@" not in email:
            raise HTTPException(status_code=400, detail="Invalid email format")
        
        # Create email message
        msg = MIMEMultipart()
        msg['From'] = sender_email
        msg['To'] = email
        msg['Subject'] = "SkillSwap OTP Code"
       
        body = f"Your One-Time Password (OTP) is: {otp}\n\nPlease enter this code to complete your verification. This OTP will expire in 10 minutes.\n\nIf you did not request this, please ignore this message."
        msg.attach(MIMEText(body, 'plain'))

        # Enhanced SMTP connection with better error handling
        context = ssl.create_default_context()
        context.check_hostname = False
        context.verify_mode = ssl.CERT_NONE
        
        logger.info(f"Attempting to send OTP email to {email} via {sender_email}")
       
        with smtplib.SMTP("smtp.gmail.com", 587) as server:
            if is_debug:
                server.set_debuglevel(1)  # Enable debug output in development
            
            server.starttls(context=context)
            server.login(sender_email, sender_password)
            server.sendmail(sender_email, email, msg.as_string())




        logger.info(f"✅ OTP email sent successfully to {email}")
        return {
            "message": "OTP sent successfully", 
            "email": email,
            "development_note": "Check console for OTP code" if enable_console_otp else None
        }
    except HTTPException:
        raise
    except smtplib.SMTPAuthenticationError as e:
        logger.error(f"[ERROR] SMTP Authentication failed: {str(e)}")
        raise HTTPException(
            status_code=500, 
            detail="Email authentication failed. Please check Gmail credentials and App Password."
        )
    except smtplib.SMTPConnectError as e:
        logger.error(f"[ERROR] SMTP Connection failed: {str(e)}")
        raise HTTPException(
            status_code=500, 
            detail="Could not connect to Gmail server. Please check internet connection."
        )
    except smtplib.SMTPRecipientsRefused as e:
        logger.error(f"[ERROR] SMTP Recipients refused: {str(e)}")
        raise HTTPException(
            status_code=400, 
            detail="Email address was rejected. Please check the recipient email."
        )
    except smtplib.SMTPServerDisconnected as e:
        logger.error(f"[ERROR] SMTP Server disconnected: {str(e)}")
        raise HTTPException(
            status_code=500, 
            detail="Email server connection lost. Please try again."
        )
    except Exception as e:
        error_msg = str(e)
        logger.error(f"[ERROR] Unexpected email error for {email}: {error_msg}")
        logger.error(f"Sender email: {sender_email}")
        logger.error(f"Email credentials present: {bool(sender_email and sender_password)}")
       
        # Provide detailed error information
        if "invalid argument" in error_msg.lower():
            raise HTTPException(status_code=500, detail="Invalid email configuration or format")
        else:
            raise HTTPException(status_code=500, detail=f"Failed to send OTP: {error_msg}")
       
class OTPVerification(BaseModel):
    email: EmailStr
    otp: str




# Add this endpoint to verify the OTP
@router.post("/verify-otp")
async def verify_otp(data: OTPVerification):
    email = data.email
    entered_otp = data.otp.strip()
   
    # Validate email format
    if not email.endswith("@iskolarngbayan.pup.edu.ph"):
        raise HTTPException(status_code=400, detail="Invalid PUP email")
   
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
   
    # Here you can add additional logic like:
    # - Create user session
    # - Generate JWT token
    # - Update user login status in database
    # - etc.
   
    return {
        "message": "OTP verified successfully",
        "email": email,
        "verified": True,
        # "token": "jwt_token_here"  # Add JWT token if needed
    }




# Optional: Endpoint to resend OTP (reuse the existing send-otp-gmail)
@router.post("/resend-otp")
async def resend_otp(data: OTPRequest):
    """Resend OTP - same as send-otp-gmail but with different naming"""
    return await send_otp_gmail(data)




# Test endpoint to verify all email providers
@router.post("/test-email-providers")
async def test_email_providers():
    """Test all email providers without sending emails (for debugging)"""
    try:
        results = email_service.test_all_providers()
        
        # Count successful providers
        successful_providers = sum(1 for result in results.values() if result.get("success", False))
        total_providers = len(results)
        
        return {
            "status": "success" if successful_providers > 0 else "error",
            "message": f"{successful_providers}/{total_providers} email providers available",
            "providers": results,
            "console_otp_enabled": os.getenv("ENABLE_CONSOLE_OTP", "True").lower() == "true"
        }
        
    except Exception as e:
        return {
            "status": "error",
            "message": f"Email provider test failed: {str(e)}",
            "error_type": type(e).__name__
        }

# Optional: Endpoint to check OTP status (for debugging)
@router.get("/otp-status/{email}")
async def check_otp_status(email: str):
    """Check if OTP exists and when it expires (for debugging only)"""
    if email not in otp_store:
        return {"exists": False, "message": "No OTP found"}
   
    stored_data = otp_store[email]
    expires_at = stored_data["expires"]
    current_time = time.time()
    time_remaining = max(0, expires_at - current_time)
   
    return {
        "exists": True,
        "expires_in_seconds": round(time_remaining),
        "expired": time_remaining <= 0
    }
