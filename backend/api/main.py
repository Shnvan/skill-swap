# app/main.py
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from mangum import Mangum
import uvicorn

from .routes import auth, users, ratings, task, otp

app = FastAPI(
    title="SkillSwap API",
    version="1.0.0",
    description="PUP SkillSwap - Student Task Exchange Platform"
)

# --------------------
# MIDDLEWARES (CORS)
# --------------------
# SECURITY: Restrict CORS to specific origins for production safety
allowed_origins = [
    "http://localhost:3000",     # React dev server
    "http://localhost:5500",     # Live Server
    "http://127.0.0.1:5500",     # Live Server alt
    "http://localhost:8080",     # Alternative dev server
    "http://127.0.0.1:8080",     # Alternative dev server alt
    "https://pup-skillswap.vercel.app",  # Production domain (update as needed)
    # Add your S3 static website URL here after deployment
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,  # FIXED: No longer allowing all origins
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE"],  # FIXED: Restricted methods
    allow_headers=["Content-Type", "Authorization", "x-session-token", "x-user-id"],  # FIXED: Restricted headers
)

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
        "health": "/health"
    }

@app.get("/health")
async def health_check():
    return {
        "status": "healthy",
        "service": "SkillSwap API",
        "version": "1.0.0"
    }

# --------------------
# LAMBDA HANDLER
# --------------------
# This is the Lambda handler - essential for AWS Lambda deployment
handler = Mangum(app)

# For local development
if __name__ == "__main__":
    uvicorn.run("api.main:app", host="0.0.0.0", port=8000, reload=True)