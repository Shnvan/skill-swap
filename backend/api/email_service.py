# email_service.py - Email service abstraction with multiple providers
import os
import smtplib
import ssl
import logging
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart
from typing import Optional, Dict, Any
from abc import ABC, abstractmethod

logger = logging.getLogger(__name__)

class EmailProvider(ABC):
    """Abstract base class for email providers"""
    
    @abstractmethod
    async def send_email(self, to_email: str, subject: str, body: str) -> Dict[str, Any]:
        pass
    
    @abstractmethod
    def test_connection(self) -> Dict[str, Any]:
        pass

class GmailSMTPProvider(EmailProvider):
    """Gmail SMTP email provider"""
    
    def __init__(self):
        self.sender_email = os.getenv("GMAIL_EMAIL", "noreplypupskillswap@gmail.com")
        self.sender_password = os.getenv("GMAIL_APP_PASSWORD", "bxpa lysn fbrn vhbi")
        self.smtp_server = "smtp.gmail.com"
        self.smtp_port = 587
    
    async def send_email(self, to_email: str, subject: str, body: str) -> Dict[str, Any]:
        """Send email via Gmail SMTP"""
        try:
            if not self.sender_email or not self.sender_password:
                return {
                    "success": False,
                    "error": "Gmail credentials not configured",
                    "provider": "gmail_smtp"
                }
            
            msg = MIMEMultipart()
            msg['From'] = self.sender_email
            msg['To'] = to_email
            msg['Subject'] = subject
            msg.attach(MIMEText(body, 'plain'))

            context = ssl.create_default_context()
            context.check_hostname = False
            context.verify_mode = ssl.CERT_NONE
            
            with smtplib.SMTP(self.smtp_server, self.smtp_port) as server:
                server.starttls(context=context)
                server.login(self.sender_email, self.sender_password)
                server.sendmail(self.sender_email, to_email, msg.as_string())
            
            logger.info(f"✅ Gmail SMTP: Email sent successfully to {to_email}")
            return {
                "success": True,
                "provider": "gmail_smtp",
                "message": "Email sent successfully via Gmail SMTP"
            }
            
        except Exception as e:
            logger.error(f"[ERROR] Gmail SMTP failed: {str(e)}")
            return {
                "success": False,
                "error": str(e),
                "provider": "gmail_smtp"
            }
    
    def test_connection(self) -> Dict[str, Any]:
        """Test Gmail SMTP connection"""
        try:
            if not self.sender_email or not self.sender_password:
                return {
                    "success": False,
                    "error": "Gmail credentials not configured",
                    "provider": "gmail_smtp"
                }
            
            context = ssl.create_default_context()
            context.check_hostname = False
            context.verify_mode = ssl.CERT_NONE
            
            with smtplib.SMTP(self.smtp_server, self.smtp_port) as server:
                server.starttls(context=context)
                server.login(self.sender_email, self.sender_password)
            
            return {
                "success": True,
                "provider": "gmail_smtp",
                "message": "Gmail SMTP connection successful"
            }
            
        except Exception as e:
            return {
                "success": False,
                "error": str(e),
                "provider": "gmail_smtp"
            }

class AWSSESProvider(EmailProvider):
    """AWS SES email provider"""
    
    def __init__(self):
        self.aws_region = os.getenv("AWS_SES_REGION", "us-east-1")
        self.from_email = os.getenv("FROM_EMAIL", "noreply@skillswap.com")
        self.aws_access_key = os.getenv("AWS_ACCESS_KEY_ID")
        self.aws_secret_key = os.getenv("AWS_SECRET_ACCESS_KEY")
    
    async def send_email(self, to_email: str, subject: str, body: str) -> Dict[str, Any]:
        """Send email via AWS SES"""
        try:
            import boto3
            from botocore.exceptions import ClientError
            
            if not self.aws_access_key or not self.aws_secret_key:
                return {
                    "success": False,
                    "error": "AWS credentials not configured",
                    "provider": "aws_ses"
                }
            
            client = boto3.client(
                'ses',
                region_name=self.aws_region,
                aws_access_key_id=self.aws_access_key,
                aws_secret_access_key=self.aws_secret_key
            )
            
            response = client.send_email(
                Source=self.from_email,
                Destination={'ToAddresses': [to_email]},
                Message={
                    'Subject': {'Data': subject},
                    'Body': {'Text': {'Data': body}}
                }
            )
            
            logger.info(f"✅ AWS SES: Email sent successfully to {to_email}")
            return {
                "success": True,
                "provider": "aws_ses",
                "message": "Email sent successfully via AWS SES",
                "message_id": response['MessageId']
            }
            
        except ImportError:
            return {
                "success": False,
                "error": "boto3 not installed",
                "provider": "aws_ses"
            }
        except Exception as e:
            logger.error(f"[ERROR] AWS SES failed: {str(e)}")
            return {
                "success": False,
                "error": str(e),
                "provider": "aws_ses"
            }
    
    def test_connection(self) -> Dict[str, Any]:
        """Test AWS SES connection"""
        try:
            import boto3
            from botocore.exceptions import ClientError
            
            if not self.aws_access_key or not self.aws_secret_key:
                return {
                    "success": False,
                    "error": "AWS credentials not configured",
                    "provider": "aws_ses"
                }
            
            client = boto3.client(
                'ses',
                region_name=self.aws_region,
                aws_access_key_id=self.aws_access_key,
                aws_secret_access_key=self.aws_secret_key
            )
            
            # Test by getting send quota
            response = client.get_send_quota()
            
            return {
                "success": True,
                "provider": "aws_ses",
                "message": "AWS SES connection successful",
                "send_quota": response
            }
            
        except ImportError:
            return {
                "success": False,
                "error": "boto3 not installed",
                "provider": "aws_ses"
            }
        except Exception as e:
            return {
                "success": False,
                "error": str(e),
                "provider": "aws_ses"
            }

class EmailService:
    """Email service with multiple provider fallback"""
    
    def __init__(self):
        self.providers = [
            GmailSMTPProvider(),
            AWSSESProvider()
        ]
        self.enable_console_otp = os.getenv("ENABLE_CONSOLE_OTP", "True").lower() == "true"
    
    async def send_otp_email(self, to_email: str, otp: str) -> Dict[str, Any]:
        """Send OTP email with provider fallback"""
        
        # Development mode: Always show OTP in console
        if self.enable_console_otp:
            logger.info(f"[OTP] DEVELOPMENT OTP for {to_email}: {otp}")
            print(f"\n{'='*50}")
            print(f"[OTP] OTP CODE FOR {to_email}")
            print(f"Code: {otp}")
            print(f"{'='*50}\n")
        
        subject = "SkillSwap OTP Code"
        body = f"Your One-Time Password (OTP) is: {otp}\n\nPlease enter this code to complete your verification. This OTP will expire in 10 minutes.\n\nIf you did not request this, please ignore this message."
        
        errors = []
        
        # Try each provider until one succeeds
        for provider in self.providers:
            result = await provider.send_email(to_email, subject, body)
            
            if result["success"]:
                return {
                    "success": True,
                    "provider": result["provider"],
                    "message": result["message"],
                    "development_note": "Check console for OTP code" if self.enable_console_otp else None
                }
            else:
                errors.append(f"{result['provider']}: {result['error']}")
        
        # If all providers failed but console OTP is enabled, still succeed for development
        if self.enable_console_otp:
            return {
                "success": True,
                "provider": "console_only",
                "message": "OTP sent successfully (console only for development)",
                "development_note": "Check console for OTP code",
                "email_errors": errors
            }
        
        # All providers failed
        return {
            "success": False,
            "message": "All email providers failed",
            "errors": errors
        }
    
    def test_all_providers(self) -> Dict[str, Any]:
        """Test all email providers"""
        results = {}
        
        for provider in self.providers:
            provider_name = provider.__class__.__name__
            results[provider_name] = provider.test_connection()
        
        return results

# Global email service instance
email_service = EmailService()