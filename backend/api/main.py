# app/main.py
import os
import logging
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from mangum import Mangum
import uvicorn

# Set up logging for startup debugging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

logger.info("Starting SkillSwap API initialization...")
logger.info(f"Python working directory: {os.getcwd()}")
logger.info(f"Python path: {os.environ.get('PYTHONPATH', 'Not set')}")
logger.info(f"AWS Lambda function: {os.environ.get('AWS_LAMBDA_FUNCTION_NAME', 'Not running in Lambda')}")

try:
    from routes import auth, users, ratings, task, otp
    logger.info("Successfully imported all route modules")
except ImportError as e:
    logger.error(f"Failed to import routes: {e}")
    raise

app = FastAPI(
    title="SkillSwap API",
    version="1.0.0",
    description="PUP SkillSwap - Student Task Exchange Platform"
)

# --------------------
# MIDDLEWARES (CORS)
# --------------------
# PRODUCTION: Secure CORS with specific allowed origins
allowed_origins = [
    "http://sph-skill-swap-bucket.s3-website-ap-northeast-1.amazonaws.com",  # S3 static website
    "https://pup-skillswap.vercel.app",  # Production domain (if used)
    "http://localhost:3000",     # React dev server (for local development)
    "http://localhost:5500",     # Live Server (for local development)
    "http://127.0.0.1:5500",     # Live Server alt (for local development)
    "http://localhost:8080",     # Alternative dev server (for local development)
    "http://127.0.0.1:8080",     # Alternative dev server alt (for local development)
]

# --------------------
# CORS PREFLIGHT HANDLERS (MUST BE BEFORE ROUTER INCLUDES)
# --------------------
from fastapi import Response, Request
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware

class CORSHeadersMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        response = await call_next(request)
        
        # Add CORS headers to all responses
        response.headers["Access-Control-Allow-Origin"] = "http://sph-skill-swap-bucket.s3-website-ap-northeast-1.amazonaws.com"
        response.headers["Access-Control-Allow-Credentials"] = "true"
        response.headers["Access-Control-Allow-Methods"] = "GET, POST, PUT, DELETE, OPTIONS"
        response.headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization, x-session-token, x-user-id, Accept, Origin, X-Requested-With"
        
        return response

# Add the custom CORS middleware
app.add_middleware(CORSHeadersMiddleware)

@app.options("/{full_path:path}")
async def options_handler(full_path: str):
    """Handle all OPTIONS requests for CORS preflight"""
    logger.info(f"OPTIONS request for path: {full_path}")
    headers = {
        "Access-Control-Allow-Origin": "http://sph-skill-swap-bucket.s3-website-ap-northeast-1.amazonaws.com",
        "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type, Authorization, x-session-token, x-user-id, Accept, Origin, X-Requested-With",
        "Access-Control-Allow-Credentials": "true", 
        "Access-Control-Max-Age": "86400"
    }
    logger.info(f"Returning OPTIONS response with headers: {headers}")
    return Response(content="", media_type="text/plain", status_code=200, headers=headers)

# --------------------
# INCLUDE ROUTERS
# --------------------
app.include_router(auth.router)  # Authentication routes
app.include_router(users.router)
app.include_router(ratings.router)
app.include_router(task.router)
app.include_router(otp.router)  # OTP verification routes

# --------------------
# ROOT + HEALTH
# --------------------
@app.get("/")
async def root():
    return {
        "message": "Welcome to the SkillSwap API!",
        "version": "1.0.0",
        "description": "PUP Student Task Exchange Platform",
        "docs": "/docs",
        "health": "/health",
        "environment": "lambda" if os.getenv("AWS_LAMBDA_FUNCTION_NAME") else "local"
    }

@app.get("/health")
async def health_check():
    import sys
    from db import dynamodb, user_table
    
    # Basic health check that doesn't fail on DB issues
    health_status = {
        "status": "healthy",
        "service": "SkillSwap API",
        "version": "1.0.0",
        "python_version": sys.version,
        "environment": "lambda" if os.getenv("AWS_LAMBDA_FUNCTION_NAME") else "local",
        "aws_region": os.getenv("AWS_REGION", "not-set")
    }
    
    # Optional DB check
    try:
        if dynamodb and user_table:
            # Simple table existence check
            user_table.load()
            health_status["database"] = "connected"
        else:
            health_status["database"] = "not-initialized"
    except Exception as e:
        health_status["database"] = f"error: {str(e)}"
    
    return health_status

# --------------------
# LAMBDA HANDLER
# --------------------
# This is the Lambda handler - essential for AWS Lambda deployment
handler = Mangum(app)

# For local development
if __name__ == "__main__":
    uvicorn.run("api.main:app", host="0.0.0.0", port=8000, reload=True)