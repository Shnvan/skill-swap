# app/main.py
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
import uvicorn

from api.routes import auth, users, ratings, reports, task

app = FastAPI(
    title="SkillSwap API",
    version="1.0.0",
    description="PUP SkillSwap - Student Task Exchange Platform"
)

# --------------------
# MIDDLEWARES (CORS)
# --------------------
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # In production, specify exact origins
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# --------------------
# INCLUDE ROUTERS
# --------------------
app.include_router(auth.router)  # Authentication routes
app.include_router(users.router)
app.include_router(ratings.router)
app.include_router(reports.router)
app.include_router(task.router)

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

if __name__ == "__main__":
    uvicorn.run("api.main:app", host="0.0.0.0", port=8000, reload=True)