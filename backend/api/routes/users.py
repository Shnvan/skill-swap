import base64
import json
import logging
import re
from fastapi import APIRouter, HTTPException, Depends, Query, Path, Header
from typing import List, Optional, Union, Dict, Any
from uuid import UUID
import token
import asyncio
from boto3.dynamodb.conditions import Attr
from botocore.exceptions import ClientError
import uuid

from api.db import user_table, task_table, rating_table, report_table
from api.models import UserCreate, UserUpdate, UserProfile, PublicUser
from api.routes.auth import get_current_user, get_current_user_id

# Configure logging
logger = logging.getLogger(__name__)

router = APIRouter(prefix="/users", tags=["Users"])

# ================================
# ENHANCED HELPER FUNCTIONS
# ================================

def encode_pagination_token(last_key: Dict) -> str:
    """Encode DynamoDB LastEvaluatedKey as base64 token"""
    try:
        return base64.urlsafe_b64encode(json.dumps(last_key).encode()).decode()
    except Exception as e:
        logger.error(f"Error encoding pagination token: {str(e)}")
        raise HTTPException(
            status_code=500, 
            detail="Failed to generate pagination token. Please try again."
        )

def decode_pagination_token(token: str) -> Dict:
    """Decode base64 pagination token to DynamoDB key"""
    try:
        return json.loads(base64.urlsafe_b64decode(token).decode())
    except Exception as e:
        logger.error(f"Error decoding pagination token: {str(e)}")
        raise HTTPException(
            status_code=400, 
            detail="Invalid pagination token format. Please use a valid token or start without pagination."
        )

def validate_email_format(email: str) -> bool:
    """Validate email format using regex"""
    email_pattern = r'^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$'
    return re.match(email_pattern, email) is not None

def validate_user_id_format(user_id: str) -> bool:
    """Validate user ID is a valid UUID format"""
    try:
        UUID(user_id)
        return True
    except ValueError:
        return False

async def validate_user_exists(user_id: str, context: str = "perform this action") -> Dict:
    """
    Validate that a user exists and return user data
    
    Args:
        user_id: The user ID to validate
        context: Context for the error message
    
    Returns:
        Dict: User data if exists
        
    Raises:
        HTTPException: If user doesn't exist
    """
    if not user_id or not user_id.strip():
        raise HTTPException(
            status_code=400, 
            detail="User ID cannot be empty or contain only whitespace."
        )
    
    if not validate_user_id_format(user_id.strip()):
        raise HTTPException(
            status_code=400,
            detail="Invalid user ID format. User ID must be a valid UUID."
        )
    
    try:
        response = user_table.get_item(Key={"id": user_id.strip()})
        
        if "Item" not in response:
            logger.warning(f"User validation failed: User {user_id} not found")
            raise HTTPException(
                status_code=404, 
                detail=f"User with ID '{user_id}' does not exist in the system."
            )
        
        item = response["Item"]
        return item
        
    except HTTPException:
        raise
    except ClientError as e:
        error_code = e.response['Error']['Code']
        logger.error(f"DynamoDB error validating user {user_id}: {error_code}")
        raise HTTPException(
            status_code=500, 
            detail="Database error occurred while validating user. Please try again."
        )
    except Exception as e:
        logger.error(f"Error validating user {user_id}: {str(e)}")
        raise HTTPException(
            status_code=500, 
            detail="Unable to verify user account. Please try again later."
        )

async def check_email_uniqueness(email: str, exclude_user_id: Optional[str] = None) -> None:
    """
    Check if email is already in use by another user
    
    Args:
        email: Email to check
        exclude_user_id: User ID to exclude from check (for updates)
        
    Raises:
        HTTPException: If email is already in use
    """
    try:
        # Search for users with this email
        filter_expr = Attr("email").eq(email.lower().strip())
        
        # If updating, exclude the current user
        if exclude_user_id:
            filter_expr = filter_expr & Attr("id").ne(exclude_user_id)
        
        response = user_table.scan(
            FilterExpression=filter_expr,
            Limit=1
        )
        
        if response.get("Items"):
            raise HTTPException(
                status_code=409,
                detail=f"Email '{email}' is already registered. Please use a different email address."
            )
            
    except HTTPException:
        raise
    except ClientError as e:
        error_code = e.response['Error']['Code']
        logger.error(f"DynamoDB error checking email uniqueness: {error_code}")
        raise HTTPException(
            status_code=500,
            detail="Database error occurred while checking email. Please try again."
        )
    except Exception as e:
        logger.error(f"Error checking email uniqueness: {str(e)}")
        raise HTTPException(
            status_code=500,
            detail="Unable to verify email uniqueness. Please try again later."
        )
#bagong dagdag to para mafetch yung email and name sa contact details
def get_user_sync(user_id: str) -> Optional[dict]:
    response = user_table.get_item(Key={"id": user_id})
    return response.get("Item")
# Mock function simulating DB fetch for user info
async def get_public_user_from_db(user_id: str) -> Optional[PublicUser]:
    loop = asyncio.get_running_loop()
    item = await loop.run_in_executor(None, get_user_sync, user_id)
    if not item:
        return None
    return PublicUser(
        id=item["id"],
        full_name=item.get("full_name", ""),
        email=item.get("email", ""),
        skill=item.get("skill"),
        bio=item.get("bio"),
        points=item.get("points", 15),
        
        # Include PUP-specific fields
        branch=item.get("branch"),
        program=item.get("program"),
        year_level=item.get("year_level"),
        skills_offered=item.get("skills_offered", []),
        skills_wanted=item.get("skills_wanted", [])
    )
#kasama to
@router.get("/public/{user_id}", response_model=PublicUser)
async def get_public_user(user_id: str):
    try:
        user = await get_public_user_from_db(user_id)
        if not user:
            raise HTTPException(status_code=404, detail="User not found")
        return user
    except Exception as e:
        import traceback
        print(f"Error fetching public user {user_id}: {e}")
        traceback.print_exc()
        raise HTTPException(status_code=500, detail="Internal Server Error")

def validate_user_input(data: Union[UserCreate, UserUpdate], is_update: bool = False) -> None:
    """
    Comprehensive validation of user input data
    
    Args:
        data: User data to validate
        is_update: Whether this is an update operation
        
    Raises:
        HTTPException: If validation fails
    """
    # Full name validation (required for creation, optional for update)
    if hasattr(data, 'full_name') and data.full_name is not None:
        if not data.full_name.strip():
            raise HTTPException(
                status_code=400,
                detail="Full name cannot be empty or contain only whitespace."
            )
        
        if len(data.full_name.strip()) < 2:
            raise HTTPException(
                status_code=400,
                detail="Full name must be at least 2 characters long."
            )
        
        if len(data.full_name.strip()) > 100:
            raise HTTPException(
                status_code=400,
                detail="Full name must be less than 100 characters long."
            )
        
        # Check for valid characters (letters, spaces, hyphens, apostrophes)
        if not re.match(r"^[a-zA-Z\s\-'\.]+$", data.full_name.strip()):
            raise HTTPException(
                status_code=400,
                detail="Full name can only contain letters, spaces, hyphens, apostrophes, and periods."
            )
    
    # Email validation (required for creation)
    if hasattr(data, 'email') and data.email is not None:
        if not validate_email_format(data.email):
            raise HTTPException(
                status_code=400,
                detail="Invalid email format. Please provide a valid email address."
            )
    
    # Skill validation (optional)
    if hasattr(data, 'skill') and data.skill is not None:
        skill_stripped = data.skill.strip()
        if skill_stripped:  # Only validate if skill is provided
            if len(skill_stripped) < 2:
                raise HTTPException(
                    status_code=400,
                    detail="Skill must be at least 2 characters long if provided."
                )
            
            if len(skill_stripped) > 50:
                raise HTTPException(
                    status_code=400,
                    detail="Skill must be less than 50 characters long."
                )
    
    # Bio validation (optional)
    if hasattr(data, 'bio') and data.bio is not None:
        bio_stripped = data.bio.strip()
        if bio_stripped:  # Only validate if bio is provided
            if len(bio_stripped) > 250:
                raise HTTPException(
                    status_code=400,
                    detail=f"Bio must be less than 250 characters long. Current length: {len(bio_stripped)}"
                )
    
    # Profile image validation (optional)
    if hasattr(data, 'profile_image') and data.profile_image is not None:
        if data.profile_image.strip():  # Only validate if URL is provided
            # Basic URL validation
            url_pattern = r'^https?://.+\..+'
            if not re.match(url_pattern, data.profile_image.strip()):
                raise HTTPException(
                    status_code=400,
                    detail="Profile image must be a valid URL starting with http:// or https://"
                )
            



# Add this function after the existing validation functions in users.py

def validate_pup_specific_fields(data: UserCreate) -> None:
    """
    Validate PUP-specific fields (branch, program, year_level, skills)
    """
    # Validate branch
    valid_branches = [
        "A. Mabini (Main) Campus - Manila",
        "Alfonso - Cavite",
        "Bansud - Oriental Mindoro",
        "Biñan - Laguna",
        "Cabiao - Nueva Ecija",
        "Calauan - Laguna",
        "Lopez - Quezon",
        "M.H. Del Pilar Campus - Manila",
        "Maragondon - Cavite",
        "Mariveles - Bataan",
        "Mulanay - Quezon",
        "NDC Compound Campus - Manila",
        "Paranaque City Campus - Metro Manila",
        "Pulilan - Bulacan",
        "PUP OU (Open University) - Manila",
        "Quezon City Branch - Metro Manila",
        "Ragay - Camarines Sur",
        "San Juan City Branch - Metro Manila",
        "San Pedro - Laguna",
        "Sta. Rosa - Laguna",
        "Sto. Tomas - Batangas",
        "Taguig City Branch - Metro Manila",
        "Unisan - Quezon"
    ]
    
    if data.branch not in valid_branches:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid branch. Must be one of: {', '.join(valid_branches)}"
        )
    
    # Validate year level
    valid_years = ["1st Year", "2nd Year", "3rd Year", "4th Year", "5th Year", "Graduate"]
    
    if data.year_level not in valid_years:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid year level. Must be one of: {', '.join(valid_years)}"
        )
    
    # Validate program (basic validation)
    if not data.program or len(data.program.strip()) < 2:
        raise HTTPException(
            status_code=400,
            detail="Program must be at least 2 characters long"
        )
    
    if len(data.program.strip()) > 100:
        raise HTTPException(
            status_code=400,
            detail="Program must be less than 100 characters long"
        )
    
    # Validate skills_offered (required)
    if not data.skills_offered or len(data.skills_offered) == 0:
        raise HTTPException(
            status_code=400,
            detail="At least one skill you can offer is required"
        )
    
    if len(data.skills_offered) > 10:
        raise HTTPException(
            status_code=400,
            detail="Maximum 10 skills can be offered"
        )
    
    # Check for duplicate skills in offered
    if len(data.skills_offered) != len(set(skill.lower().strip() for skill in data.skills_offered)):
        raise HTTPException(
            status_code=400,
            detail="Duplicate skills not allowed in skills offered"
        )
    
    # Validate each skill
    for skill in data.skills_offered:
        if not skill.strip() or len(skill.strip()) < 2:
            raise HTTPException(
                status_code=400,
                detail="Each skill must be at least 2 characters long"
            )
        if len(skill.strip()) > 50:
            raise HTTPException(
                status_code=400,
                detail="Each skill must be less than 50 characters long"
            )
    
    # Validate skills_wanted (optional)
    if data.skills_wanted:
        if len(data.skills_wanted) > 10:
            raise HTTPException(
                status_code=400,
                detail="Maximum 10 skills wanted allowed"
            )
        
        # Check for duplicate skills in wanted
        if len(data.skills_wanted) != len(set(skill.lower().strip() for skill in data.skills_wanted)):
            raise HTTPException(
                status_code=400,
                detail="Duplicate skills not allowed in skills wanted"
            )
        
        # Validate each wanted skill
        for skill in data.skills_wanted:
            if skill.strip() and len(skill.strip()) < 2:
                raise HTTPException(
                    status_code=400,
                    detail="Each wanted skill must be at least 2 characters long"
                )
            if len(skill.strip()) > 50:
                raise HTTPException(
                    status_code=400,
                    detail="Each wanted skill must be less than 50 characters long"
                )

def validate_social_links(social_links: List[Dict[str, str]]) -> None:
    """
    Validate social links array
    """
    if len(social_links) > 10:
        raise HTTPException(
            status_code=400,
            detail="Maximum 10 social links allowed"
        )
    
    for i, link in enumerate(social_links):
        if not isinstance(link, dict):
            raise HTTPException(
                status_code=400,
                detail=f"Social link {i+1} must be an object with 'platform' and 'url' fields"
            )
        
        if 'platform' not in link or 'url' not in link:
            raise HTTPException(
                status_code=400,
                detail=f"Social link {i+1} must have both 'platform' and 'url' fields"
            )
        
        platform = link['platform'].strip()
        url = link['url'].strip()
        
        if not platform or len(platform) < 2:
            raise HTTPException(
                status_code=400,
                detail=f"Social link {i+1}: Platform name must be at least 2 characters long"
            )
        
        if len(platform) > 50:
            raise HTTPException(
                status_code=400,
                detail=f"Social link {i+1}: Platform name must be less than 50 characters long"
            )
        
        if not url:
            raise HTTPException(
                status_code=400,
                detail=f"Social link {i+1}: URL cannot be empty"
            )
        
        # Basic URL validation
        url_pattern = r'^https?://.+\..+'
        if not re.match(url_pattern, url):
            raise HTTPException(
                status_code=400,
                detail=f"Social link {i+1}: URL must be a valid URL starting with http:// or https://"
            )

# ================================
# STATISTICS CALCULATION FUNCTIONS
# ================================

async def calculate_user_statistics(user_id: str) -> Dict[str, Any]:
    """
    Calculate comprehensive statistics for a user
    
    Returns:
        Dict containing user statistics including tasks, ratings, and performance metrics
    """
    try:
        stats = {
            "tasks": {
                "posted": {"total": 0, "open": 0, "accepted": 0, "completed": 0},
                "accepted": {"total": 0, "in_progress": 0, "completed": 0},
                "completion_rate": 0.0
            },
            "ratings": {
                "received": {"total": 0, "average": 0.0, "distribution": {1: 0, 2: 0, 3: 0, 4: 0, 5: 0}},
                "given": {"total": 0, "average": 0.0}
            },
            "reports": {
                "sent": 0,
                "received": 0
            },
            "performance": {
                "reliability_score": 0.0,
                "activity_level": "Unknown"
            }
        }
        
        # Get task statistics
        await _calculate_task_stats(user_id, stats)
        
        # Get rating statistics
        await _calculate_rating_stats(user_id, stats)
        
        # Get report statistics
        await _calculate_report_stats(user_id, stats)
        
        # Calculate performance metrics
        _calculate_performance_metrics(stats)
        
        logger.info(f"Statistics calculated for user {user_id}")
        return stats
        
    except Exception as e:
        logger.error(f"Error calculating statistics for user {user_id}: {str(e)}")
        raise HTTPException(
            status_code=500,
            detail="Unable to calculate user statistics. Please try again later."
        )

async def _calculate_task_stats(user_id: str, stats: Dict[str, Any]) -> None:
    """Calculate task-related statistics"""
    try:
        # Tasks posted by user
        posted_response = task_table.scan(
            FilterExpression=(
                Attr('posted_by').eq(user_id) & 
                Attr('deleted').not_exists()
            )
        )
        
        posted_tasks = posted_response.get('Items', [])
        stats["tasks"]["posted"]["total"] = len(posted_tasks)
        
        # Count by status
        for task in posted_tasks:
            status = task.get('status', 'unknown')
            if status in stats["tasks"]["posted"]:
                stats["tasks"]["posted"][status] += 1
        
        # Tasks accepted by user
        accepted_response = task_table.scan(
            FilterExpression=(
                Attr('accepted_by').eq(user_id) & 
                Attr('deleted').not_exists()
            )
        )
        
        accepted_tasks = accepted_response.get('Items', [])
        stats["tasks"]["accepted"]["total"] = len(accepted_tasks)
        
        # Count accepted task statuses
        for task in accepted_tasks:
            status = task.get('status', 'unknown')
            if status == 'accepted':
                stats["tasks"]["accepted"]["in_progress"] += 1
            elif status == 'completed':
                stats["tasks"]["accepted"]["completed"] += 1
        
        # Calculate completion rate
        total_accepted = stats["tasks"]["accepted"]["total"]
        completed_accepted = stats["tasks"]["accepted"]["completed"]
        
        if total_accepted > 0:
            stats["tasks"]["completion_rate"] = round((completed_accepted / total_accepted) * 100, 1)
        
    except Exception as e:
        logger.error(f"Error calculating task stats: {str(e)}")
        # Continue with partial stats

async def _calculate_rating_stats(user_id: str, stats: Dict[str, Any]) -> None:
    """Calculate rating-related statistics"""
    try:
        # Ratings received by user
        received_response = rating_table.scan(
            FilterExpression=(
                Attr('to_user_id').eq(user_id) &
                (Attr('is_flagged').not_exists() | Attr('is_flagged').eq(False))
            )
        )
        
        received_ratings = received_response.get('Items', [])
        stats["ratings"]["received"]["total"] = len(received_ratings)
        
        if received_ratings:
            # Calculate average and distribution
            rating_values = [int(rating['rating']) for rating in received_ratings]
            stats["ratings"]["received"]["average"] = round(sum(rating_values) / len(rating_values), 2)
            
            # Count distribution
            for rating_value in rating_values:
                if 1 <= rating_value <= 5:
                    stats["ratings"]["received"]["distribution"][rating_value] += 1
        
        # Ratings given by user
        given_response = rating_table.scan(
            FilterExpression=Attr('from_user_id').eq(user_id)
        )
        
        given_ratings = given_response.get('Items', [])
        stats["ratings"]["given"]["total"] = len(given_ratings)
        
        if given_ratings:
            given_values = [int(rating['rating']) for rating in given_ratings]
            stats["ratings"]["given"]["average"] = round(sum(given_values) / len(given_values), 2)
        
    except Exception as e:
        logger.error(f"Error calculating rating stats: {str(e)}")
        # Continue with partial stats

async def _calculate_report_stats(user_id: str, stats: Dict[str, Any]) -> None:
    """Calculate report-related statistics"""
    try:
        # Reports sent by user
        sent_response = report_table.scan(
            FilterExpression=Attr('from_user_id').eq(user_id)
        )
        stats["reports"]["sent"] = len(sent_response.get('Items', []))
        
        # Reports received against user
        received_response = report_table.scan(
            FilterExpression=Attr('to_user_id').eq(user_id)
        )
        stats["reports"]["received"] = len(received_response.get('Items', []))
        
    except Exception as e:
        logger.error(f"Error calculating report stats: {str(e)}")
        # Continue with partial stats

def _calculate_performance_metrics(stats: Dict[str, Any]) -> None:
    """Calculate derived performance metrics"""
    try:
        # Reliability score based on completion rate, average rating, and reports
        completion_rate = stats["tasks"]["completion_rate"]
        avg_rating = stats["ratings"]["received"]["average"]
        reports_received = stats["reports"]["received"]
        total_tasks = stats["tasks"]["accepted"]["total"]
        
        # Base score from completion rate and ratings
        reliability_score = 0.0
        
        if avg_rating > 0:
            # Rating contributes 60% (scale 1-5 to 0-100)
            rating_score = ((avg_rating - 1) / 4) * 60
            reliability_score += rating_score
        
        if total_tasks > 0:
            # Completion rate contributes 30%
            completion_score = (completion_rate / 100) * 30
            reliability_score += completion_score
            
            # Report penalty (max 10% deduction)
            report_penalty = min(reports_received * 2, 10)
            reliability_score -= report_penalty
        
        stats["performance"]["reliability_score"] = round(max(0, reliability_score), 1)
        
        # Activity level based on total tasks
        total_activity = stats["tasks"]["posted"]["total"] + stats["tasks"]["accepted"]["total"]
        
        if total_activity == 0:
            activity_level = "New User"
        elif total_activity <= 5:
            activity_level = "Beginner"
        elif total_activity <= 15:
            activity_level = "Active"
        elif total_activity <= 30:
            activity_level = "Experienced"
        else:
            activity_level = "Expert"
        
        stats["performance"]["activity_level"] = activity_level
        
    except Exception as e:
        logger.error(f"Error calculating performance metrics: {str(e)}")


# ================================
# API ENDPOINTS
# ================================

@router.get("/", response_model=Dict[str, Any])
def list_users(
    query: Optional[str] = Query(None, description="Search by name or skill"),
    limit: int = Query(10, ge=1, le=100, description="Number of users to return (1-100)"),
    page_token: Optional[str] = Query(None, description="Token for pagination"),
    user_id: str = Depends(get_current_user_id)
):
    """
    List all active users with optional search and enhanced pagination
    """
    try:
        # Start with active users filter
        filter_expr = Attr("is_active").eq(True)

        if query and query.strip():
            query_lower = query.strip().lower()
            # Match query with full_name or skill (case-insensitive)
            filter_expr = filter_expr & (
                Attr("full_name_lc").contains(query_lower) |
                Attr("skill_lc").contains(query_lower)
            )

        # Prepare scan arguments
        scan_args = {
            "FilterExpression": filter_expr,
            "Limit": limit,
        }

        # Handle pagination
        if page_token:
            scan_args["ExclusiveStartKey"] = decode_pagination_token(page_token)

        # Perform the scan query
        response = user_table.scan(**scan_args)
        items = response.get("Items", [])

        # Generate next page token
        next_token = None
        if "LastEvaluatedKey" in response:
            next_token = encode_pagination_token(response["LastEvaluatedKey"])

        # Transform to PublicUser format
        public_users = []
        for item in items:
            public_users.append(PublicUser(
                id=item["id"],
                full_name=item["full_name"],
                email=item.get("email"),
                skill=item.get("skill"),
                bio=item.get("bio"),
                points=item.get("points", 15),
                
                # Include PUP-specific fields for better user discovery
                branch=item.get("branch"),
                program=item.get("program"),
                year_level=item.get("year_level"),
                skills_offered=item.get("skills_offered", []),
                skills_wanted=item.get("skills_wanted", [])
            ))

        search_msg = f" matching '{query}'" if query else ""
        logger.info(f"Listed {len(items)} users{search_msg} for user {user_id}")

        return {
            "users": public_users,
            "count": len(items),
            "next_page_token": next_token,
            "has_more": next_token is not None,
            "message": f"Found {len(items)} users{search_msg}" if items else f"No users found{search_msg}"
        }

    except HTTPException:
        raise
    except ClientError as e:
        error_code = e.response['Error']['Code']
        logger.error(f"DynamoDB error listing users: {error_code}")
        raise HTTPException(
            status_code=500, 
            detail="Database error occurred while retrieving users. Please try again."
        )
    except Exception as e:
        logger.error(f"Error listing users: {str(e)}")
        raise HTTPException(
            status_code=500, 
            detail="An unexpected error occurred while retrieving users. Please try again later."
        )

@router.get("/search", response_model=Dict[str, Any])
def search_users(
    query: str = Query(..., min_length=2, description="Search query (minimum 2 characters)"),
    limit: int = Query(10, ge=1, le=100, description="Number of users to return (1-100)"),
    page_token: Optional[str] = Query(None, description="Token for pagination"),
    user_id: str = Depends(get_current_user_id)
):
    """
    Search users by name or skill with enhanced validation
    """
    try:
        query_lower = query.strip().lower()
        
        if len(query_lower) < 2:
            raise HTTPException(
                status_code=400,
                detail="Search query must be at least 2 characters long."
            )

        filter_expr = (
            Attr("is_active").eq(True) &
            (Attr("full_name_lc").contains(query_lower) | Attr("skill_lc").contains(query_lower))
        )

        scan_args = {
            "FilterExpression": filter_expr,
            "Limit": limit,
        }

        if page_token:
            scan_args["ExclusiveStartKey"] = decode_pagination_token(page_token)

        response = user_table.scan(**scan_args)
        items = response.get("Items", [])

        # Generate next page token
        next_token = None
        if "LastEvaluatedKey" in response:
            next_token = encode_pagination_token(response["LastEvaluatedKey"])

        # Transform to PublicUser format
        public_users = []
        for item in items:
            public_users.append(PublicUser(
                id=item["id"],
                full_name=item["full_name"],
                email=item.get("email"),
                skill=item.get("skill"),
                bio=item.get("bio"),
                points=item.get("points", 15),
                
                # Include PUP-specific fields for better user discovery
                branch=item.get("branch"),
                program=item.get("program"),
                year_level=item.get("year_level"),
                skills_offered=item.get("skills_offered", []),
                skills_wanted=item.get("skills_wanted", [])
            ))

        logger.info(f"Search for '{query}' returned {len(items)} users for user {user_id}")

        return {
            "users": public_users,
            "count": len(items),
            "query": query,
            "next_page_token": next_token,
            "has_more": next_token is not None,
            "message": f"Found {len(items)} users matching '{query}'" if items else f"No users found matching '{query}'"
        }

    except HTTPException:
        raise
    except ClientError as e:
        error_code = e.response['Error']['Code']
        logger.error(f"DynamoDB error searching users: {error_code}")
        raise HTTPException(
            status_code=500, 
            detail="Database error occurred while searching users. Please try again."
        )
    except Exception as e:
        logger.error(f"Error searching users: {str(e)}")
        raise HTTPException(
            status_code=500, 
            detail="An unexpected error occurred while searching users. Please try again later."
        )

# REPLACE the get_own_profile function in users.py with this fixed version

@router.get("/me", response_model=UserProfile)
async def get_own_profile(user_id: str = Depends(get_current_user_id)):
    """
    Get current user's profile with enhanced error handling and PUP field support
    """
    try:
        user_data = await validate_user_exists(user_id, "access your profile")
        
        logger.info(f"Profile retrieved for user {user_id}")
        
        # FIXED: Properly handle PUP fields with safe defaults
        profile = UserProfile(
            id=user_data["id"],
            full_name=user_data["full_name"],
            email=user_data["email"],
            skill=user_data.get("skill"),
            bio=user_data.get("bio"),
            is_active=user_data.get("is_active", True),
            profile_image=user_data.get("profile_image"),
            points=user_data.get("points", 15),
            # In the UserProfile construction, add:
            social_links=user_data.get("social_links", []),
            
            # FIXED: Properly extract PUP fields with safe fallbacks
            branch=user_data.get("branch"),  # Will be None if not present
            program=user_data.get("program"),  # Will be None if not present
            year_level=user_data.get("year_level"),  # Will be None if not present
            skills_offered=user_data.get("skills_offered", []),  # Empty list if not present
            skills_wanted=user_data.get("skills_wanted", []),  # Empty list if not present
            location=user_data.get("location"),
            phone=user_data.get("phone"),
            onboarding_completed=user_data.get("onboarding_completed", False)
        )
        
        return profile

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error getting profile for user {user_id}: {str(e)}")
        raise HTTPException(
            status_code=500, 
            detail="An unexpected error occurred while retrieving your profile. Please try again later."
        )

@router.get("/me/stats", response_model=Dict[str, Any])
async def get_my_statistics(user_id: str = Depends(get_current_user_id)):
    """
    Get comprehensive statistics for the current user
    
    Returns detailed statistics including:
    - Task statistics (posted, accepted, completed)
    - Rating statistics (received, given, averages)
    - Report statistics (sent, received)
    - Performance metrics (reliability score, activity level)
    """
    try:
        # Validate user exists and is active
        user_data = await validate_user_exists(user_id, "access your statistics")
        
        if not user_data.get("is_active", False):
            raise HTTPException(
                status_code=403,
                detail="Account is deactivated. Please reactivate your account to view statistics."
            )
        
        # Calculate comprehensive statistics
        stats = await calculate_user_statistics(user_id)
        
        # Add user profile information
        user_info = {
            "user_id": user_id,
            "full_name": user_data.get("full_name", ""),
            "skill": user_data.get("skill", ""),
            "email": user_data.get("email", ""),
            "is_active": user_data.get("is_active", False)
        }
        
        logger.info(f"Statistics retrieved successfully for user {user_id}")
        
        return {
            "user_info": user_info,
            "statistics": stats,
            "generated_at": "just now",
            "message": "User statistics calculated successfully"
        }
        
    except HTTPException:
        raise
    except ClientError as e:
        error_code = e.response['Error']['Code']
        logger.error(f"DynamoDB error fetching user statistics: {error_code}")
        raise HTTPException(
            status_code=500,
            detail="Database error occurred while retrieving statistics. Please try again."
        )
    except Exception as e:
        logger.error(f"Unexpected error getting user statistics: {str(e)}")
        raise HTTPException(
            status_code=500,
            detail="An unexpected error occurred while calculating statistics. Please try again later."
        )

# ALSO UPDATE the update_profile function to handle new fields:

@router.put("/me", response_model=UserProfile)
async def update_profile(
    update_data: UserUpdate,
    user_id: str = Depends(get_current_user_id)
):
    """
    Update current user's profile with comprehensive validation including PUP fields
    """
    try:
        # Validate user exists
        current_user = await validate_user_exists(user_id, "update your profile")
        
        # Validate input data
        validate_user_input(update_data, is_update=True)
        
        # Check if there's actually something to update
        has_updates = any([
            update_data.full_name is not None,
            update_data.skill is not None,
            update_data.bio is not None,
            update_data.profile_image is not None,
            update_data.branch is not None,
            update_data.program is not None,
            update_data.year_level is not None,
            update_data.skills_offered is not None,
            update_data.skills_wanted is not None
        ])
        
        if not has_updates:
            raise HTTPException(
                status_code=400,
                detail="No updates provided. Please specify at least one field to update."
            )
        
        # Prepare update expression and values
        update_expression = "SET "
        expression_values = {}
        expression_names = {}
        update_parts = []
        
        if update_data.full_name is not None:
            full_name_clean = update_data.full_name.strip()
            update_parts.append("#full_name = :full_name, full_name_lc = :full_name_lc")
            expression_names["#full_name"] = "full_name"
            expression_values[":full_name"] = full_name_clean
            expression_values[":full_name_lc"] = full_name_clean.lower()
        
        if update_data.skill is not None:
            skill_clean = update_data.skill.strip() if update_data.skill else ""
            update_parts.append("skill = :skill, skill_lc = :skill_lc")
            expression_values[":skill"] = skill_clean
            expression_values[":skill_lc"] = skill_clean.lower()

        # Handle social links update
        if update_data.social_links is not None:
            if update_data.social_links:  # If not empty
                validate_social_links(update_data.social_links)
            update_parts.append("social_links = :social_links")
            expression_values[":social_links"] = update_data.social_links
        
        if update_data.bio is not None:
            bio_clean = update_data.bio.strip() if update_data.bio else ""
            update_parts.append("bio = :bio")
            expression_values[":bio"] = bio_clean
        
        if update_data.profile_image is not None:
            image_clean = update_data.profile_image.strip() if update_data.profile_image else None
            update_parts.append("profile_image = :profile_image")
            expression_values[":profile_image"] = image_clean
        
        # NEW: Handle PUP field updates
        if update_data.branch is not None:
            update_parts.append("branch = :branch")
            expression_values[":branch"] = update_data.branch
        
        if update_data.program is not None:
            program_clean = update_data.program.strip()
            update_parts.append("program = :program, program_lc = :program_lc")
            expression_values[":program"] = program_clean
            expression_values[":program_lc"] = program_clean.lower()
        
        if update_data.year_level is not None:
            update_parts.append("year_level = :year_level")
            expression_values[":year_level"] = update_data.year_level
        
        # Handle skills update
        if update_data.skills_offered is not None:
            skills_offered_clean = [skill.strip() for skill in update_data.skills_offered] if update_data.skills_offered else []
            update_parts.append("skills_offered = :skills_offered")
            expression_values[":skills_offered"] = skills_offered_clean
        
        if update_data.skills_wanted is not None:
            skills_wanted_clean = [skill.strip() for skill in update_data.skills_wanted] if update_data.skills_wanted else []
            update_parts.append("skills_wanted = :skills_wanted")
            expression_values[":skills_wanted"] = skills_wanted_clean
        
        # Handle location and phone updates
        if update_data.location is not None:
            location_clean = update_data.location.strip() if update_data.location else ""
            update_parts.append("location = :location")
            expression_values[":location"] = location_clean
        
        if update_data.phone is not None:
            phone_clean = update_data.phone.strip() if update_data.phone else ""
            update_parts.append("phone = :phone")
            expression_values[":phone"] = phone_clean
        
        update_expression += ", ".join(update_parts)
        
        # Perform the update
        update_params = {
            "Key": {"id": user_id},
            "UpdateExpression": update_expression,
            "ExpressionAttributeValues": expression_values,
            "ReturnValues": "ALL_NEW"
        }
        
        if expression_names:
            update_params["ExpressionAttributeNames"] = expression_names
        
        response = user_table.update_item(**update_params)
        updated_user = response["Attributes"]
        
        logger.info(f"Profile updated successfully for user {user_id}")
        
        return UserProfile(
            id=updated_user["id"],
            full_name=updated_user["full_name"],
            email=updated_user["email"],
            skill=updated_user.get("skill"),
            bio=updated_user.get("bio"),
            is_active=updated_user.get("is_active", True),
            profile_image=updated_user.get("profile_image"),
            points=updated_user.get("points", 15),
            # In the UserProfile return statement, add this line:
            social_links=updated_user.get("social_links", []),
            
            # NEW: Include PUP fields
            branch=updated_user.get("branch"),
            program=updated_user.get("program"),
            year_level=updated_user.get("year_level"),
            skills_offered=updated_user.get("skills_offered", []),
            skills_wanted=updated_user.get("skills_wanted", []),
            location=updated_user.get("location"),
            phone=updated_user.get("phone"),
            onboarding_completed=updated_user.get("onboarding_completed", False)
        )

    except HTTPException:
        raise
    except ClientError as e:
        error_code = e.response['Error']['Code']
        logger.error(f"DynamoDB error updating profile for user {user_id}: {error_code}")
        raise HTTPException(
            status_code=500, 
            detail="Database error occurred while updating your profile. Please try again."
        )
    except Exception as e:
        logger.error(f"Unexpected error updating profile for user {user_id}: {str(e)}")
        raise HTTPException(
            status_code=500, 
            detail="An unexpected error occurred while updating your profile. Please try again later."
        )

# Add this function after the existing validation functions in users.py

def validate_pup_specific_fields(data: UserCreate) -> None:
    """
    Validate PUP-specific fields (branch, program, year_level, skills)
    """
    # Validate branch
    valid_branches = [
        "A. Mabini (Main) Campus - Manila",
        "Alfonso - Cavite",
        "Bansud - Oriental Mindoro",
        "Biñan - Laguna",
        "Cabiao - Nueva Ecija",
        "Calauan - Laguna",
        "Lopez - Quezon",
        "M.H. Del Pilar Campus - Manila",
        "Maragondon - Cavite",
        "Mariveles - Bataan",
        "Mulanay - Quezon",
        "NDC Compound Campus - Manila",
        "Paranaque City Campus - Metro Manila",
        "Pulilan - Bulacan",
        "PUP OU (Open University) - Manila",
        "Quezon City Branch - Metro Manila",
        "Ragay - Camarines Sur",
        "San Juan City Branch - Metro Manila",
        "San Pedro - Laguna",
        "Sta. Rosa - Laguna",
        "Sto. Tomas - Batangas",
        "Taguig City Branch - Metro Manila",
        "Unisan - Quezon"
    ]
    
    if data.branch not in valid_branches:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid branch. Must be one of: {', '.join(valid_branches)}"
        )
    
    # Validate year level
    valid_years = ["1st Year", "2nd Year", "3rd Year", "4th Year", "5th Year", "Graduate"]
    
    if data.year_level not in valid_years:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid year level. Must be one of: {', '.join(valid_years)}"
        )
    
    # Validate program (basic validation)
    if not data.program or len(data.program.strip()) < 2:
        raise HTTPException(
            status_code=400,
            detail="Program must be at least 2 characters long"
        )
    
    if len(data.program.strip()) > 100:
        raise HTTPException(
            status_code=400,
            detail="Program must be less than 100 characters long"
        )
    
    # Validate skills_offered (required)
    if not data.skills_offered or len(data.skills_offered) == 0:
        raise HTTPException(
            status_code=400,
            detail="At least one skill you can offer is required"
        )
    
    if len(data.skills_offered) > 10:
        raise HTTPException(
            status_code=400,
            detail="Maximum 10 skills can be offered"
        )
    
    # Check for duplicate skills in offered
    if len(data.skills_offered) != len(set(skill.lower().strip() for skill in data.skills_offered)):
        raise HTTPException(
            status_code=400,
            detail="Duplicate skills not allowed in skills offered"
        )
    
    # Validate each skill
    for skill in data.skills_offered:
        if not skill.strip() or len(skill.strip()) < 2:
            raise HTTPException(
                status_code=400,
                detail="Each skill must be at least 2 characters long"
            )
        if len(skill.strip()) > 50:
            raise HTTPException(
                status_code=400,
                detail="Each skill must be less than 50 characters long"
            )
    
    # Validate skills_wanted (optional)
    if data.skills_wanted:
        if len(data.skills_wanted) > 10:
            raise HTTPException(
                status_code=400,
                detail="Maximum 10 skills wanted allowed"
            )
        
        # Check for duplicate skills in wanted
        if len(data.skills_wanted) != len(set(skill.lower().strip() for skill in data.skills_wanted)):
            raise HTTPException(
                status_code=400,
                detail="Duplicate skills not allowed in skills wanted"
            )
        
        # Validate each wanted skill
        for skill in data.skills_wanted:
            if skill.strip() and len(skill.strip()) < 2:
                raise HTTPException(
                    status_code=400,
                    detail="Each wanted skill must be at least 2 characters long"
                )
            if len(skill.strip()) > 50:
                raise HTTPException(
                    status_code=400,
                    detail="Each wanted skill must be less than 50 characters long"
                )


# REPLACE the existing create_user function with this updated version:

@router.post("/", response_model=UserProfile)
async def create_user(user_data: UserCreate):
    """
    Create new user with comprehensive validation including PUP-specific fields
    """
    try:
        # Validate basic input data
        validate_user_input(user_data, is_update=False)
        
        # NEW: Validate PUP-specific fields
        validate_pup_specific_fields(user_data)
        
        # Check email uniqueness
        await check_email_uniqueness(user_data.email)
        
        # Generate user ID
        user_id = str(uuid.uuid4())
        
        # Prepare DynamoDB item with NEW fields
        item = {
            "id": user_id,
            "full_name": user_data.full_name.strip(),
            "email": user_data.email.lower().strip(),
            "skill": user_data.skill.strip() if user_data.skill else "",
            "bio": user_data.bio.strip() if user_data.bio else "",
            "full_name_lc": user_data.full_name.strip().lower(),
            "skill_lc": (user_data.skill.strip() if user_data.skill else "").lower(),
            "is_active": True,
            "profile_image": None,
            "points": 15,
             # In the item dictionary, add:
            "social_links": [],  # Initialize as empty array
            
            # NEW: PUP-specific fields
            "branch": user_data.branch,
            "program": user_data.program.strip(),
            "year_level": user_data.year_level,
            "program_lc": user_data.program.strip().lower(),  # For searching
            
            # Skills for exchange system (cleaned)
            "skills_offered": [skill.strip() for skill in user_data.skills_offered],
            "skills_wanted": [skill.strip() for skill in user_data.skills_wanted] if user_data.skills_wanted else []
        }
        
        # Save to DynamoDB
        try:
            user_table.put_item(Item=item)
            logger.info(f"DynamoDB put_item successful for user {user_id}")
            logger.info(f"User created successfully: {user_id} with email {user_data.email}, branch: {user_data.branch}, program: {user_data.program}")
        except Exception as e:
            logger.error(f"DynamoDB put_item failed for user {user_id}: {str(e)}")
            raise HTTPException(status_code=500, detail=f"Failed to save user to database: {str(e)}")
        
        return UserProfile(
            id=item["id"],
            full_name=item["full_name"],
            email=item["email"],
            skill=item["skill"] if item["skill"] else None,
            bio=item["bio"] if item["bio"] else None,
            is_active=item["is_active"],
            profile_image=item["profile_image"],
            points=item["points"],
            # In the UserProfile return statement, add:
            social_links=item["social_links"],
            
            # NEW: Include in response
            branch=item["branch"],
            program=item["program"],
            year_level=item["year_level"],
            skills_offered=item["skills_offered"],
            skills_wanted=item["skills_wanted"]
        )

    except HTTPException:
        raise
    except ClientError as e:
        error_code = e.response['Error']['Code']
        logger.error(f"DynamoDB error creating user: {error_code}")
        raise HTTPException(
            status_code=500, 
            detail="Database error occurred while creating user account. Please try again."
        )
    except Exception as e:
        logger.error(f"Unexpected error creating user: {str(e)}")
        raise HTTPException(
            status_code=500, 
            detail="An unexpected error occurred while creating your account. Please try again later."
        )

@router.get("/{user_id}", response_model=PublicUser)
async def get_user_by_id(
    user_id: str = Path(..., description="User ID to retrieve"),
    current_user_id: str = Depends(get_current_user_id)
):
    """
    Get public profile of a specific user
    """
    try:
        user_data = await validate_user_exists(user_id, "view user profile")
        
        # Check if user is active
        if not user_data.get("is_active", False):
            raise HTTPException(
                status_code=404,
                detail="User profile is not available."
            )
        
        logger.info(f"User {user_id} profile retrieved by user {current_user_id}")
        
        return PublicUser(
            id=user_data["id"],
            full_name=user_data["full_name"],
            email=user_data.get("email"),  # Include email for contact purposes
            skill=user_data.get("skill"),
            bio=user_data.get("bio"),
            points=user_data.get("points", 15),
            # In the PublicUser construction, add:
            social_links=user_data.get("social_links", []),
            
            # NEW: Include PUP-specific fields for better user matching
            branch=user_data.get("branch"),
            program=user_data.get("program"),
            year_level=user_data.get("year_level"),
            skills_offered=user_data.get("skills_offered", []),
            skills_wanted=user_data.get("skills_wanted", [])
        )

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error getting user {user_id}: {str(e)}")
        raise HTTPException(
            status_code=500, 
            detail="An unexpected error occurred while retrieving user profile. Please try again later."
        )

@router.post("/{user_id}/reactivate", response_model=Dict[str, str])
async def reactivate_user(
    user_id: str = Path(..., description="User ID to reactivate"),
    current_user_id: str = Depends(get_current_user_id)
):
    """
    Reactivate a deactivated user account
    Only the user themselves can reactivate their account
    """
    try:
        # Validate user exists
        user_data = await validate_user_exists(user_id, "reactivate account")
        
        # Check if current user is trying to reactivate their own account
        if current_user_id != user_id:
            raise HTTPException(
                status_code=403,
                detail="You can only reactivate your own account."
            )
        
        # Check if account is already active
        if user_data.get("is_active", False):
            raise HTTPException(
                status_code=409,
                detail="Your account is already active."
            )
        
        # Reactivate the account
        user_table.update_item(
            Key={"id": user_id},
            UpdateExpression="SET is_active = :val",
            ExpressionAttributeValues={":val": True}
        )
        
        logger.info(f"User {user_id} successfully reactivated their account")
        
        return {
            "message": "Your account has been successfully reactivated.",
            "user_id": user_id
        }
    
    except HTTPException:
        raise
    except ClientError as e:
        error_code = e.response['Error']['Code']
        logger.error(f"DynamoDB error reactivating user {user_id}: {error_code}")
        raise HTTPException(
            status_code=500, 
            detail="Database error occurred while reactivating account. Please try again."
        )
    except Exception as e:
        logger.error(f"Error reactivating user {user_id}: {str(e)}")
        raise HTTPException(
            status_code=500, 
            detail="An unexpected error occurred while reactivating your account. Please try again later."
        )

@router.delete("/me", response_model=Dict[str, str])
async def deactivate_user(user_id: str = Depends(get_current_user_id)):
    """
    Deactivate current user's account (soft delete)
    """
    try:
        # Validate user exists and is active
        user_data = await validate_user_exists(user_id, "deactivate your account")
        
        # Check if already deactivated
        if not user_data.get("is_active", False):
            raise HTTPException(
                status_code=409,
                detail="Your account is already deactivated."
            )
        
        # Deactivate the account
        user_table.update_item(
            Key={"id": user_id},
            UpdateExpression="SET is_active = :false",
            ExpressionAttributeValues={":false": False},
        )
        
        logger.info(f"User {user_id} successfully deactivated their account")
        
        return {
            "message": "Your account has been successfully deactivated. You can reactivate it anytime by logging in again.",
            "user_id": user_id
        }
    
    except HTTPException:
        raise
    except ClientError as e:
        error_code = e.response['Error']['Code']
        logger.error(f"DynamoDB error deactivating user {user_id}: {error_code}")
        raise HTTPException(
            status_code=500, 
            detail="Database error occurred while deactivating account. Please try again."
        )
    except Exception as e:
        logger.error(f"Error deactivating user {user_id}: {str(e)}")
        raise HTTPException(
            status_code=500,
            detail="An unexpected error occurred while deactivating your account. Please try again later."
        )

# Add this endpoint to users.py after the existing endpoints

@router.get("/by-email/{email}", response_model=Dict[str, str])
async def get_user_by_email(
    email: str = Path(..., description="Email address to lookup")
):
    """
    Get user ID by email address (for login flow)
    Note: This endpoint does not require authentication as it's used during login
    """
    try:
        if not validate_email_format(email):
            raise HTTPException(
                status_code=400,
                detail="Invalid email format. Please provide a valid email address."
            )
        
        # Search for user by email
        normalized_email = email.lower().strip()
        logger.info(f"Searching for user with email: '{normalized_email}'")
        
        response = user_table.scan(
            FilterExpression=Attr("email").eq(normalized_email) & Attr("is_active").eq(True),
            Limit=1
        )
        
        items = response.get("Items", [])
        logger.info(f"Email search results: found {len(items)} items")
        
        if not items:
            # Try without the is_active filter in case that's the issue
            fallback_response = user_table.scan(
                FilterExpression=Attr("email").eq(normalized_email),
                Limit=1
            )
            fallback_items = fallback_response.get("Items", [])
            logger.info(f"Fallback search (no is_active filter): found {len(fallback_items)} items")
            
            if fallback_items:
                user = fallback_items[0]
                logger.warning(f"Found user {user['id']} but is_active={user.get('is_active', 'NOT_SET')}")
                # Return the user even if not active, since this is for login
                return {
                    "id": user["id"],
                    "email": user["email"],
                    "status": "found_inactive" if not user.get("is_active", True) else "found"
                }
            
            raise HTTPException(
                status_code=404,
                detail=f"No user found with email '{email}'"
            )
        
        user = items[0]
        logger.info(f"User lookup by email successful: {email} -> {user['id']}")
        
        return {
            "id": user["id"],
            "email": user["email"],
            "full_name": user["full_name"]
        }
        
    except HTTPException:
        raise
    except ClientError as e:
        error_code = e.response['Error']['Code']
        logger.error(f"DynamoDB error looking up user by email: {error_code}")
        raise HTTPException(
            status_code=500, 
            detail="Database error occurred while looking up user. Please try again."
        )
    except Exception as e:
        logger.error(f"Error looking up user by email {email}: {str(e)}")
        raise HTTPException(
            status_code=500, 
            detail="An unexpected error occurred while looking up user. Please try again later."
        )
    


# ADD this debug endpoint to users.py to check raw database data

@router.get("/debug/raw/{user_id}")
async def debug_user_raw(
    user_id: str = Path(..., description="User ID to debug"),
    current_user_id: str = Depends(get_current_user_id)
):
    """
    DEBUG ENDPOINT: Get raw database data for a user
    Remove this in production!
    """
    try:
        response = user_table.get_item(Key={"id": user_id})
        raw_data = response.get("Item", {})
        
        # Log the raw data structure
        logger.info(f"DEBUG - Raw user data for {user_id}:")
        logger.info(f"All keys: {list(raw_data.keys())}")
        
        pup_fields = {
            'branch': raw_data.get('branch', 'NOT_FOUND'),
            'program': raw_data.get('program', 'NOT_FOUND'), 
            'year_level': raw_data.get('year_level', 'NOT_FOUND'),
            'skills_offered': raw_data.get('skills_offered', 'NOT_FOUND'),
            'skills_wanted': raw_data.get('skills_wanted', 'NOT_FOUND')
        }
        
        return {
            "user_id": user_id,
            "exists": "Item" in response,
            "all_fields": list(raw_data.keys()),
            "pup_fields": pup_fields,
            "raw_data": raw_data  # Full raw data
        }
        
    except Exception as e:
        logger.error(f"Debug error for user {user_id}: {str(e)}")
        return {
            "error": str(e),
            "user_id": user_id
        }
    
# ================================
# BRANCH MIGRATION FUNCTIONS
# ================================

# Branch Migration Mapping for Data Migration
BRANCH_MIGRATION_MAP = {
    "Manila": "A. Mabini (Main) Campus - Manila",
    "Taguig": "Taguig City Branch - Metro Manila",
    "Quezon City": "Quezon City Branch - Metro Manila", 
    "San Juan": "San Juan City Branch - Metro Manila",
    "Makati": "A. Mabini (Main) Campus - Manila",  # Map to main Manila campus
    "Parañaque": "Paranaque City Campus - Metro Manila",
    "Lopez": "Lopez - Quezon",
    "Mulanay": "Mulanay - Quezon",
    "Ragay": "Ragay - Camarines Sur",
    "Sariaya": "A. Mabini (Main) Campus - Manila",  # No direct equivalent, map to main
    "Sto. Tomas (Batangas)": "Sto. Tomas - Batangas",
    "Cabiao": "Cabiao - Nueva Ecija",
    "Pulilan": "Pulilan - Bulacan"
}

async def migrate_user_branch(user_id: str) -> bool:
    """
    Migrate a user's branch from old format to new format
    """
    try:
        # Get current user data
        response = user_table.get_item(Key={"id": user_id})
        
        if "Item" not in response:
            logger.warning(f"User {user_id} not found for migration")
            return False
        
        user_data = response["Item"]
        current_branch = user_data.get("branch")
        
        if not current_branch:
            logger.warning(f"User {user_id} has no branch set")
            return False
        
        # Check if branch needs migration
        if current_branch in BRANCH_MIGRATION_MAP:
            new_branch = BRANCH_MIGRATION_MAP[current_branch]
            
            # Update the user's branch
            user_table.update_item(
                Key={"id": user_id},
                UpdateExpression="SET branch = :new_branch",
                ExpressionAttributeValues={":new_branch": new_branch}
            )
            
            logger.info(f"Migrated user {user_id} branch: '{current_branch}' → '{new_branch}'")
            return True
        else:
            logger.info(f"User {user_id} branch '{current_branch}' already in new format")
            return False
            
    except Exception as e:
        logger.error(f"Error migrating user {user_id} branch: {str(e)}")
        return False

@router.post("/migrate-branch/{user_id}")
async def migrate_user_branch_endpoint(user_id: str):
    """
    Migration endpoint to update a user's branch to new format
    """
    try:
        success = await migrate_user_branch(user_id)
        if success:
            return {"message": f"Successfully migrated user {user_id} branch", "migrated": True}
        else:
            return {"message": f"No migration needed for user {user_id}", "migrated": False}
    except Exception as e:
        logger.error(f"Migration endpoint error for user {user_id}: {str(e)}")
        raise HTTPException(status_code=500, detail=f"Migration failed: {str(e)}")

#UPDATE UPDATE UPDATE2
#wala munan get my points
