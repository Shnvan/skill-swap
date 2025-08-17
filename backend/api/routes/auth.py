# api/routes/auth.py
from fastapi import APIRouter, HTTPException, Depends, Header
from fastapi.responses import JSONResponse
from typing import Optional, Dict
import uuid
import json
import logging
from datetime import datetime, timedelta
from pydantic import BaseModel, EmailStr
from boto3.dynamodb.conditions import Attr

from db import user_table

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/auth", tags=["Authentication"])

# ================================
# MODELS
# ================================

class LoginRequest(BaseModel):
    email: EmailStr

class LoginResponse(BaseModel):
    message: str
    user_id: str
    user_info: Dict
    session_token: str

class SessionResponse(BaseModel):
    user_id: str
    email: str
    full_name: str
    is_active: bool

# ================================
# SESSION MANAGEMENT (Memory + DynamoDB Backup)
# ================================

# In-memory sessions for performance, DynamoDB for persistence
active_sessions = {}

def create_session(user_id: str, user_data: Dict) -> str:
    """Create a new session token"""
    session_token = str(uuid.uuid4())
    session_data = {
        "user_id": user_id,
        "user_data": user_data,
        "created_at": datetime.now().isoformat(),
        "expires_at": (datetime.now() + timedelta(hours=24)).isoformat()
    }
    
    # Store in memory for fast access
    active_sessions[session_token] = session_data
    
    # Store in DynamoDB for persistence across Lambda restarts
    try:
        from db import dynamodb
        session_table = dynamodb.Table("skillswap-sessions")
        session_table.put_item(
            Item={
                "session_token": session_token,
                "user_id": user_id,
                "user_data": json.dumps(user_data),
                "created_at": session_data["created_at"],
                "expires_at": session_data["expires_at"],
                "ttl": int((datetime.now() + timedelta(hours=24)).timestamp())
            }
        )
        logger.info(f"Session stored in DynamoDB for user {user_id}: {session_token}")
    except Exception as e:
        logger.warning(f"Failed to store session in DynamoDB: {e}")
    
    logger.info(f"Session created for user {user_id}: {session_token}")
    return session_token

def get_session(session_token: str) -> Optional[Dict]:
    """Get session data by token - check memory first, then DynamoDB"""
    # First check in-memory cache
    if session_token in active_sessions:
        return active_sessions[session_token]
    
    # If not in memory, check DynamoDB (Lambda restart recovery)
    try:
        from db import dynamodb
        session_table = dynamodb.Table("skillswap-sessions")
        response = session_table.get_item(Key={"session_token": session_token})
        
        if "Item" in response:
            item = response["Item"]
            # Check if session is expired
            expires_at = datetime.fromisoformat(item["expires_at"])
            if datetime.now() < expires_at:
                # Restore to memory cache
                session_data = {
                    "user_id": item["user_id"],
                    "user_data": json.loads(item["user_data"]),
                    "created_at": item["created_at"],
                    "expires_at": item["expires_at"]
                }
                active_sessions[session_token] = session_data
                logger.info(f"Session recovered from DynamoDB: {session_token}")
                return session_data
            else:
                # Session expired, clean up
                session_table.delete_item(Key={"session_token": session_token})
                logger.info(f"Expired session cleaned up: {session_token}")
        
    except Exception as e:
        logger.error(f"Failed to retrieve session from DynamoDB: {e}")
    
    return None

def delete_session(session_token: str) -> bool:
    """Delete a session from both memory and DynamoDB"""
    deleted = False
    
    # Remove from memory
    if session_token in active_sessions:
        del active_sessions[session_token]
        deleted = True
    
    # Remove from DynamoDB
    try:
        from db import dynamodb
        session_table = dynamodb.Table("skillswap-sessions")
        session_table.delete_item(Key={"session_token": session_token})
        logger.info(f"Session deleted from DynamoDB: {session_token}")
        deleted = True
    except Exception as e:
        logger.warning(f"Failed to delete session from DynamoDB: {e}")
    
    return deleted

# ================================
# HELPER FUNCTIONS
# ================================

def validate_pup_email(email: str) -> bool:
    """Validate PUP email format"""
    return email.lower().endswith("@iskolarngbayan.pup.edu.ph")

async def find_user_by_email(email: str) -> Optional[Dict]:
    """Find user by email in database with debugging"""
    try:
        email_to_search = email.lower().strip()
        logger.info(f"Searching for email: '{email_to_search}'")
        
        # First, let's see what's actually in the database
        response = user_table.scan(
            FilterExpression=Attr("is_active").eq(True),
            Limit=50  # Get first 50 active users to debug
        )
        
        all_users = response.get("Items", [])
        logger.info(f"Found {len(all_users)} active users in database")
        
        # Log all emails for debugging
        for user in all_users:
            user_email = user.get("email", "NO_EMAIL")
            logger.info(f"DB Email: '{user_email}' | Searching for: '{email_to_search}' | Match: {user_email.lower() == email_to_search}")
        
        # Now search with exact filter
        response = user_table.scan(
            FilterExpression=Attr("email").eq(email_to_search) & Attr("is_active").eq(True),
            Limit=1
        )
        
        items = response.get("Items", [])
        if items:
            logger.info(f"Found user with exact match: {items[0].get('email')}")
            return items[0]
        
        # Try case-insensitive manual search
        for user in all_users:
            if user.get("email", "").lower() == email_to_search:
                logger.info(f"Found user with manual case-insensitive search: {user.get('email')}")
                return user
        
        logger.warning(f"No user found with email: {email_to_search}")
        return None
        
    except Exception as e:
        logger.error(f"Error finding user by email {email}: {str(e)}")
        return None



# ================================
# DEPENDENCY FUNCTIONS
# ================================

async def get_current_user_from_session(
    authorization: Optional[str] = Header(None),
    x_session_token: Optional[str] = Header(None)
) -> Dict[str, str]:
    """Get current user from session token"""
    
    # Try to get token from Authorization header (Bearer token)
    session_token = None
    if authorization and authorization.startswith("Bearer "):
        session_token = authorization.split(" ")[1]
    elif x_session_token:
        session_token = x_session_token
    
    if not session_token:
        raise HTTPException(
            status_code=401, 
            detail="Authentication required. Please log in."
        )
    
    session_data = get_session(session_token)
    if not session_data:
        raise HTTPException(
            status_code=401, 
            detail="Invalid or expired session. Please log in again."
        )
    
    return session_data["user_data"]

async def get_current_user_id_from_session(
    authorization: Optional[str] = Header(None),
    x_session_token: Optional[str] = Header(None)
) -> str:
    """Get current user ID from session"""
    user_data = await get_current_user_from_session(authorization, x_session_token)
    return user_data["id"]

# ================================
# FALLBACK FOR EXISTING CODE
# ================================

async def get_current_user(
    authorization: Optional[str] = Header(None),
    x_session_token: Optional[str] = Header(None),
    x_user_id: Optional[str] = Header(None)
) -> Dict[str, str]:
    """
    Get current user - supports both new session-based auth and old header-based auth
    This ensures backward compatibility with existing code
    """
    
    # Try new session-based authentication first
    try:
        return await get_current_user_from_session(authorization, x_session_token)
    except HTTPException:
        pass
    
    # Fallback to old header-based authentication for development
    if x_user_id:
        logger.warning(f"Using fallback authentication for user: {x_user_id}")
        try:
            response = user_table.get_item(Key={"id": x_user_id})
            if "Item" in response:
                return response["Item"]
        except Exception as e:
            logger.error(f"Error in fallback auth: {str(e)}")
    
    raise HTTPException(
        status_code=401, 
        detail="Authentication required. Please log in."
    )

async def get_current_user_id(
    authorization: Optional[str] = Header(None),
    x_session_token: Optional[str] = Header(None),
    x_user_id: Optional[str] = Header(None)
) -> str:
    """Get current user ID - supports both authentication methods"""
    user_data = await get_current_user(authorization, x_session_token, x_user_id)
    return user_data["id"]

# ================================
# AUTHENTICATION ENDPOINTS
# ================================

# REPLACE the login function in auth.py with this fixed version

@router.post("/login", response_model=LoginResponse)
async def login_with_email(login_data: LoginRequest):
    """
    Simple email-based login (no password required for now)
    
    This endpoint:
    1. Validates the email format (must be PUP email)
    2. Checks if user exists in database
    3. Creates a session token with ALL user data including PUP fields
    4. Returns user info and session token
    """
    try:
        email = login_data.email.lower().strip()
        
        # Validate PUP email format
        if not validate_pup_email(email):
            raise HTTPException(
                status_code=400,
                detail="Invalid email format. Please use your PUP webmail (@iskolarngbayan.pup.edu.ph)"
            )
        
        # Find user in database
        user_data = await find_user_by_email(email)
        if not user_data:
            raise HTTPException(
                status_code=404,
                detail="Account not found. Please check your email or sign up for a new account."
            )
        
        # Check if user is active
        if not user_data.get("is_active", False):
            raise HTTPException(
                status_code=403,
                detail="Your account has been deactivated. Please contact support."
            )
        
        # FIXED: Create session with COMPLETE user data including PUP fields
        session_token = create_session(user_data["id"], user_data)
        
        logger.info(f"User {user_data['id']} logged in successfully with email {email}")
        
        # FIXED: Return complete user info including PUP fields
        return LoginResponse(
            message="Login successful! Welcome back.",
            user_id=user_data["id"],
            user_info={
                "id": user_data["id"],
                "full_name": user_data["full_name"],
                "email": user_data["email"],
                "skill": user_data.get("skill", ""),
                "bio": user_data.get("bio", ""),
                # INCLUDE PUP FIELDS in session
                "branch": user_data.get("branch"),
                "program": user_data.get("program"),
                "year_level": user_data.get("year_level"),
                "skills_offered": user_data.get("skills_offered", []),
                "skills_wanted": user_data.get("skills_wanted", [])
            },
            session_token=session_token
        )
        
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Unexpected error during login: {str(e)}")
        raise HTTPException(
            status_code=500,
            detail="An unexpected error occurred during login. Please try again."
        )

@router.post("/logout")
async def logout(
    authorization: Optional[str] = Header(None),
    x_session_token: Optional[str] = Header(None)
):
    """Logout and invalidate session"""
    try:
        # Get session token
        session_token = None
        if authorization and authorization.startswith("Bearer "):
            session_token = authorization.split(" ")[1]
        elif x_session_token:
            session_token = x_session_token
        
        if session_token:
            deleted = delete_session(session_token)
            if deleted:
                logger.info(f"Session {session_token} logged out successfully")
                return {"message": "Logged out successfully"}
        
        return {"message": "No active session found"}
        
    except Exception as e:
        logger.error(f"Error during logout: {str(e)}")
        return {"message": "Logout completed"}

@router.get("/me", response_model=SessionResponse)
async def get_current_session(current_user: Dict = Depends(get_current_user)):
    """Get current user session info"""
    return SessionResponse(
        user_id=current_user["id"],
        email=current_user["email"],
        full_name=current_user["full_name"],
        is_active=current_user.get("is_active", True)
    )

@router.get("/validate", status_code=200)
async def validate_session(
    authorization: Optional[str] = Header(None),
    x_session_token: Optional[str] = Header(None)
):
    """Validate current session - always returns HTTP 200 with JSON response"""
    logger.info(f"Session validation request - Auth header: {authorization is not None}, Session token: {x_session_token is not None}")
    logger.info(f"Active sessions: {len(active_sessions)}")
    
    try:
        current_user = await get_current_user(authorization, x_session_token, None)
        logger.info(f"Session validation successful for user: {current_user['id']}")
        response_data = {
            "valid": True,
            "user_id": current_user["id"],
            "message": "Session is valid",
            "user_data": {
                "id": current_user["id"],
                "email": current_user["email"],
                "full_name": current_user["full_name"]
            }
        }
        return JSONResponse(content=response_data, status_code=200)
    except HTTPException as e:
        # Always return HTTP 200 with proper JSON structure
        logger.warning(f"Session validation failed: {e.detail}")
        response_data = {
            "valid": False,
            "user_id": None,
            "message": "Session expired or invalid",
            "error": e.detail
        }
        return JSONResponse(content=response_data, status_code=200)