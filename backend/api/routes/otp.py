from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, EmailStr
import smtplib
import ssl
import random
import time
import logging
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart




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
    """Main OTP sending endpoint for frontend integration"""
    return await send_otp_gmail(data)

# Alternative version using Gmail (if you want to switch)
@router.post("/send-otp-gmail")
async def send_otp_gmail(data: OTPRequest):
    """Alternative implementation using Gmail SMTP"""
    email = data.email




    if not email.endswith("@iskolarngbayan.pup.edu.ph"):
        raise HTTPException(status_code=400, detail="Invalid PUP email")




    otp = str(random.randint(100000, 999999))
    otp_store[email] = {"otp": otp, "expires": time.time() + 600}




    # IMPORTANT: Replace with your actual Gmail address!
    sender_email = "noreplypupskillswap@gmail.com"  # ← CHANGE THIS!
    sender_password = "bxpa lysn fbrn vhbi"        # Gmail App Password




    try:
        msg = MIMEMultipart()
        msg['From'] = sender_email
        msg['To'] = email
        msg['Subject'] = "SkillSwap OTP Code"
       
        body = f"Your One-Time Password (OTP) is: {otp}\n\nPlease enter this code to complete your verification. This OTP will expire in 10 minutes.\n\nIf you did not request this, please ignore this message."
        msg.attach(MIMEText(body, 'plain'))


        # Create SSL context with relaxed certificate verification
        context = ssl.create_default_context()
        context.check_hostname = False
        context.verify_mode = ssl.CERT_NONE
       
        with smtplib.SMTP("smtp.gmail.com", 587) as server:
            server.set_debuglevel(1)  # Enable debug output
            server.starttls(context=context)
            server.login(sender_email, sender_password)
            server.sendmail(sender_email, email, msg.as_string())




        return {"message": "OTP sent successfully"}
    except Exception as e:
        error_msg = str(e)
        logger.error(f"Gmail sending error: {error_msg}")
       
        # Provide detailed error information
        if "authentication failed" in error_msg.lower() or "username and password not accepted" in error_msg.lower():
            raise HTTPException(status_code=500, detail=f"Gmail authentication failed: {error_msg}")
        elif "connection" in error_msg.lower():
            raise HTTPException(status_code=500, detail=f"Could not connect to Gmail server: {error_msg}")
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
