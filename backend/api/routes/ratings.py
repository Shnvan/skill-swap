from fastapi import APIRouter, HTTPException, Depends, Query
from typing import List, Optional, Dict, Any
from uuid import uuid4
from datetime import datetime
import logging
import base64
import json
from decimal import Decimal
from boto3.dynamodb.conditions import Attr, Key
from botocore.exceptions import ClientError


from api.db import rating_table, user_table, task_table
from api.routes.auth import get_current_user_id
from api.models import RatingCreate, RatingOut


# Configure logging
logger = logging.getLogger(__name__)


router = APIRouter(prefix="/ratings", tags=["Ratings"])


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


async def validate_user_exists(user_id: str, context: str = "perform this action") -> bool:
    """
    Validate that a user exists and is active
   
    Args:
        user_id: The user ID to validate
        context: Context for the error message
   
    Returns:
        bool: True if user exists and is active
       
    Raises:
        HTTPException: If user doesn't exist or is inactive
    """
    if not user_id or not user_id.strip():
        raise HTTPException(
            status_code=400,
            detail="User ID cannot be empty or contain only whitespace."
        )
   
    try:
        response = user_table.get_item(Key={"id": user_id.strip()})
       
        if "Item" not in response:
            logger.warning(f"User validation failed: User {user_id} not found")
            raise HTTPException(
                status_code=404,
                detail=f"User with ID '{user_id}' does not exist in the system."
            )
       
        user_data = response["Item"]
       
        if not user_data.get("is_active", False):
            logger.warning(f"User validation failed: User {user_id} is inactive")
            raise HTTPException(
                status_code=403,
                detail=f"User account is deactivated. Please reactivate your account to {context}."
            )
           
        return True
       
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error validating user {user_id}: {str(e)}")
        raise HTTPException(
            status_code=500,
            detail="Unable to verify user account. Please try again later."
        )


def get_full_task_history(task_id: str) -> List[Dict]:
    """Get all non-deleted status entries for a task - SYNCED WITH task.py"""
    if not task_id or not task_id.strip():
        return []
       
    try:
        response = task_table.query(
            KeyConditionExpression=Key('task_id').eq(task_id.strip()),
            FilterExpression=Attr('deleted').not_exists(),
            ScanIndexForward=True  # Get chronological order
        )
       
        return response.get('Items', [])
       
    except ClientError as e:
        error_code = e.response['Error']['Code']
        logger.error(f"DynamoDB error getting task history for {task_id}: {error_code}")
        return []
    except Exception as e:
        logger.error(f"Unexpected error getting task history for {task_id}: {str(e)}")
        return []


def build_complete_task_data(task_history: List[Dict]) -> Dict:
    """
    Return the most recent snapshot of the task from its history - SYNCED WITH task.py
    """
    if not task_history:
        return {}


    # Sort by timestamp descending and return the most recent entry
    latest = sorted(task_history, key=lambda x: x.get("updated_at", x.get("timestamp", "")), reverse=True)[0]
   
    # Ensure optional fields are at least present
    latest.setdefault("accepted_by", None)
    latest.setdefault("accepted_at", None)
    latest.setdefault("completed_by", None)
    latest.setdefault("completed_at", None)


    return latest


def get_latest_task_status(task_id: str) -> Optional[Dict]:
    """Get the most recent non-deleted status of a task - SYNCED WITH task.py"""
    task_id = task_id.strip() #UPDATE UPDATE UPDATE2


    try:
        response = task_table.query(
            KeyConditionExpression=Key('task_id').eq(task_id.strip()),
            FilterExpression=Attr('deleted').not_exists()
        )
        items = response.get('Items', [])


        if not items:
            return None


        # Sort by updated_at descending to get the latest status
        items.sort(key=lambda x: x.get("updated_at", ""), reverse=True)
        return items[0]


    except ClientError as e:
        logger.error(f"DynamoDB error getting latest status for task {task_id}: {e.response['Error']['Code']}")
        return None
    except Exception as e:
        logger.error(f"Unexpected error getting latest status for task {task_id}: {str(e)}")
        return None


async def validate_task_completed(task_id: str, from_user_id: str, to_user_id: str) -> Dict:
    """
    UPDATED: Validate that a task exists, is completed, and the users are involved
    Now uses the same logic as task.py for getting latest task status
    """
    if not task_id or not task_id.strip():
        raise HTTPException(
            status_code=400,
            detail="Task ID cannot be empty."
        )
   
    try:
        # UPDATED: Use the same logic as task.py to get latest task status
        task = get_latest_task_status(task_id.strip())
       
        if not task:
            # Try getting complete task history as fallback
            task_history = get_full_task_history(task_id.strip())
            if task_history:
                task = build_complete_task_data(task_history)
           
            if not task:
                raise HTTPException(
                    status_code=404,
                    detail=f"Task with ID '{task_id}' does not exist or has been deleted."
                )
       
        # Check if task is completed
        if task.get("status") != "completed":
            current_status = task.get("status", "unknown")
            raise HTTPException(
                status_code=400,
                detail=f"You can only rate completed tasks. This task is currently '{current_status}'. Please wait until the task is completed before rating."
            )
       
        # Validate user involvement in the task
        posted_by = task.get("posted_by")
        completed_by = task.get("completed_by")
        accepted_by = task.get("accepted_by")
       
        logger.info(f"Task validation - Task ID: {task_id}, Posted by: {posted_by}, Accepted by: {accepted_by}, Completed by: {completed_by}")
        logger.info(f"Rating validation - From: {from_user_id}, To: {to_user_id}")
       
        # Get all users involved in the task
        involved_users = set(filter(None, [posted_by, completed_by, accepted_by]))
       
        # Check if the rating user was involved in the task
        if from_user_id not in involved_users:
            raise HTTPException(
                status_code=403,
                detail=f"You can only rate users you have worked with on completed tasks. You were not involved in this task. Task participants: {', '.join(involved_users) if involved_users else 'None found'}"
            )
       
        # Validate the rated user was involved
        if to_user_id not in involved_users:
            raise HTTPException(
                status_code=400,
                detail=f"You can only rate users who were involved in this task. User '{to_user_id}' was not involved in this task. Task participants: {', '.join(involved_users) if involved_users else 'None found'}"
            )
       
        # Prevent self-rating (additional check)
        if from_user_id == to_user_id:
            raise HTTPException(
                status_code=400,
                detail="You cannot rate yourself."
            )
       
        logger.info(f"Task validation successful for rating from {from_user_id} to {to_user_id} on task {task_id}")
        return task
       
    except HTTPException:
        raise
    except ClientError as e:
        error_code = e.response['Error']['Code']
        logger.error(f"DynamoDB error validating task {task_id}: {error_code}")
        raise HTTPException(
            status_code=500,
            detail="Database error occurred while validating task. Please try again."
        )
    except Exception as e:
        logger.error(f"Unexpected error validating task {task_id}: {str(e)}")
        raise HTTPException(
            status_code=500,
            detail="An unexpected error occurred while validating the task. Please try again later."
        )


async def check_existing_rating(from_user_id: str, to_user_id: str, task_id: str) -> bool:
    """
    Check if a rating already exists for this combination
   
    Args:
        from_user_id: The user giving the rating
        to_user_id: The user receiving the rating  
        task_id: The task identifier
       
    Returns:
        bool: True if rating already exists
    """
    try:
        response = rating_table.scan(
            FilterExpression=(
                Attr("from_user_id").eq(from_user_id) &
                Attr("to_user_id").eq(to_user_id) &
                Attr("task_id").eq(task_id)
            ),
            Limit=1
        )
       
        existing_count = len(response.get("Items", []))
        if existing_count > 0:
            logger.info(f"Found existing rating from {from_user_id} to {to_user_id} for task {task_id}")
       
        return existing_count > 0
       
    except Exception as e:
        logger.error(f"Error checking existing rating: {str(e)}")
        return False


def validate_rating_input(payload: RatingCreate) -> None:
    """
    Comprehensive validation of rating input data
   
    Args:
        payload: The rating data to validate
       
    Raises:
        HTTPException: If validation fails
    """
    # Rating value validation
    if not isinstance(payload.rating, int) or payload.rating < 1 or payload.rating > 5:
        raise HTTPException(
            status_code=400,
            detail="Rating must be an integer between 1 and 5."
        )
   
    # Comment validation
    if payload.comment is not None:
        if not isinstance(payload.comment, str):
            raise HTTPException(
                status_code=400,
                detail="Comment must be a string."
            )
       
        comment_stripped = payload.comment.strip()
        if len(comment_stripped) > 500:
            raise HTTPException(
                status_code=400,
                detail=f"Comment is too long. Maximum 500 characters allowed. Current length: {len(comment_stripped)}"
            )
       
        if len(comment_stripped) > 0 and len(comment_stripped) < 3:
            raise HTTPException(
                status_code=400,
                detail="Comment must be at least 3 characters long if provided."
            )
   
    # User ID validation
    if not payload.to_user_id or not payload.to_user_id.strip():
        raise HTTPException(
            status_code=400,
            detail="Target user ID (to_user_id) cannot be empty."
        )
   
    if not payload.task_id or not payload.task_id.strip():
        raise HTTPException(
            status_code=400,
            detail="Task ID cannot be empty."
        )
   
async def check_existing_rating(from_user_id: str, to_user_id: str, task_id: str) -> bool:
    """
    Check if a rating already exists for this combination
   
    Args:
        from_user_id: The user giving the rating
        to_user_id: The user receiving the rating  
        task_id: The task identifier
       
    Returns:
        bool: True if rating already exists
    """
    try:
        response = rating_table.scan(
            FilterExpression=(
                Attr("from_user_id").eq(from_user_id) &
                Attr("to_user_id").eq(to_user_id) &
                Attr("task_id").eq(task_id)
            ),
            Limit=1
        )
       
        return len(response.get("Items", [])) > 0
       
    except Exception as e:
        logger.error(f"Error checking existing rating: {str(e)}")
        return False


# ================================
# ENHANCED API ENDPOINTS
# ================================
###UPDATE UPDATE UPDATE2
#CREATE RATING
@router.post("/", response_model=RatingOut)
async def create_rating(
    payload: RatingCreate,
    user_id: str = Depends(get_current_user_id)
):
    """
    Create a new rating with comprehensive validation
    
    Business Rules:
    - Only rate users you've worked with on completed tasks
    - Cannot rate yourself
    - Cannot rate the same user twice for the same task
    """
    await validate_user_exists(user_id, "rate someone")
    await validate_user_exists(payload.to_user_id, "be rated")

    if user_id == payload.to_user_id:
        raise HTTPException(status_code=400, detail="You cannot rate yourself.")

    # ✅ Retrieve the task using query (not get_item)
    response = task_table.query(
        KeyConditionExpression=Key("task_id").eq(payload.task_id)
    )
    items = response.get("Items", [])
    if not items:
        raise HTTPException(status_code=404, detail="Task not found.")

    task = items[0]

    # ✅ Validation: Ensure the user rating is the poster
    if task.get("posted_by") != user_id:
        raise HTTPException(status_code=403, detail="You can only rate tasks you've posted.")

    # ✅ Validation: Ensure task has been accepted (not pending)
    if task.get("status") != "accepted":
        raise HTTPException(
            status_code=400,
            detail=f"You can only rate completed tasks. This task is currently '{task.get('status')}'. Please wait until the task is completed before rating."
        )

    # ✅ Check if rating already exists for same task and to_user_id
    existing = rating_table.scan(
        FilterExpression=(
            Attr("from_user_id").eq(user_id) &
            Attr("to_user_id").eq(payload.to_user_id) &
            Attr("task_id").eq(payload.task_id)
        )
    )
    if existing.get("Items"):
        raise HTTPException(status_code=400, detail="You have already rated this user for this task.")

    # ✅ Create the rating
    rating_item = {
        "rating_id": str(uuid4()),
        "from_user_id": user_id,
        "to_user_id": payload.to_user_id,
        "task_id": payload.task_id,
        "rating": payload.rating,
        "comment": payload.comment,
        "timestamp": datetime.utcnow().isoformat()
    }

    try:
        rating_table.put_item(Item=rating_item)

        # 🎯 Add points to rated user UPDATE UPDATE UPDATE2
        rated_user = user_table.get_item(Key={"id": payload.to_user_id}).get("Item")
        if rated_user: #UPDATE UPDATE UPDATE2
            current_points = Decimal(rated_user.get("points", 0))
            new_points = current_points + Decimal(payload.rating)

            user_table.update_item(
                Key={"id": payload.to_user_id},
                UpdateExpression="SET points = :new_points",
                ExpressionAttributeValues={":new_points": Decimal(new_points)}
            )
            logger.info(f"Awarded {payload.rating} points to user {payload.to_user_id}. New balance: {new_points}")
        else:
            logger.warning(f"Rated user not found for ID: {payload.to_user_id}")

    except Exception as e:
        print("Error saving rating:", e)
        raise HTTPException(status_code=500, detail="Database error while creating rating.")

    # ✅ Mark the task as completed
    try:
         # Update task status locally
   # Set final completed status + required fields UPDATE UPDATE UPDATE2
        task["status"] = "completed"
        task["completed_by"] = user_id                 # Poster (rating the task)
        task["completed_at"] = datetime.utcnow().isoformat()

        # Optional safety: ensure doer field is set
        task["doer"] = task.get("accepted_by")

        # Save updated completed task
        task_table.put_item(Item=task)

        # Delete old "accepted" version (same task_id but status='accepted')
        task_table.delete_item(Key={"task_id": payload.task_id, "status": "accepted"})
    except Exception as e:
        print("Error updating task status:", e)
        # Optional: rollback rating creation if needed
        raise HTTPException(status_code=500, detail="Task status update failed after rating.")

    return {
    **rating_item,
    "new_points": new_points  # 👈 Inject updated points UPDATE UPDATE UPDATE
    }

# GET RATING FOR USER
@router.get("/user/{user_id}", response_model=Dict[str, Any])
async def get_ratings_for_user(
    user_id: str,
    current_user_id: str = Depends(get_current_user_id),
    limit: int = Query(10, ge=1, le=100, description="Number of ratings to return (1-100)"),
    page_token: Optional[str] = Query(None, description="Token for pagination"),
    include_flagged: bool = Query(False, description="Include flagged ratings (admin only)")
):
    """
    Get all ratings for a specific user with enhanced filtering and pagination
    """
   
    # Input validation
    if not user_id or not user_id.strip():
        raise HTTPException(
            status_code=400,
            detail="User ID cannot be empty."
        )
   
    # Validate current user exists
    await validate_user_exists(current_user_id, "view ratings")
   
    # Validate target user exists
    await validate_user_exists(user_id, "have ratings")
   
    try:
        # Build filter expression
        filter_expr = Attr("to_user_id").eq(user_id.strip())
       
        # Exclude flagged ratings unless specifically requested
        if not include_flagged:
            filter_expr = filter_expr & (
                Attr("is_flagged").not_exists() |
                Attr("is_flagged").eq(False)
            )
       
        scan_params = {
            "FilterExpression": filter_expr,
            "Limit": limit
        }
       
        if page_token:
            scan_params["ExclusiveStartKey"] = decode_pagination_token(page_token)
       
        response = rating_table.scan(**scan_params)
        items = response.get("Items", [])
       
        # Calculate rating statistics
        if items:
            ratings_only = [item["rating"] for item in items]
            avg_rating = sum(ratings_only) / len(ratings_only)
            rating_distribution = {i: ratings_only.count(i) for i in range(1, 6)}
        else:
            avg_rating = 0.0
            rating_distribution = {i: 0 for i in range(1, 6)}
       
        # Generate next page token
        next_token = None
        if "LastEvaluatedKey" in response:
            next_token = encode_pagination_token(response["LastEvaluatedKey"])
       
        # Transform items to match RatingOut model
        ratings_out = []
        for item in items:
            ratings_out.append(RatingOut(
                rating_id=item["rating_id"],
                from_user_id=item["from_user_id"],
                to_user_id=item["to_user_id"],
                task_id=item["task_id"],
                rating=item["rating"],
                comment=item.get("comment"),
                timestamp=item["timestamp"],
                is_flagged=item.get("is_flagged", False),
                flag_reason=item.get("flag_reason"),
                flagged_by=item.get("flagged_by"),
                flagged_at=item.get("flagged_at")
            ))
       
        logger.info(f"Retrieved {len(items)} ratings for user {user_id}")
       
        return {
            "ratings": ratings_out,
            "count": len(items),
            "statistics": {
                "total_ratings": len(items),
                "average_rating": round(avg_rating, 2),
                "rating_distribution": rating_distribution
            },
            "next_page_token": next_token,
            "has_more": next_token is not None,
            "message": f"Found {len(items)} ratings" if items else "No ratings found for this user"
        }
       
    except HTTPException:
        raise
    except ClientError as e:
        error_code = e.response['Error']['Code']
        logger.error(f"DynamoDB error fetching ratings for user {user_id}: {error_code}")
        raise HTTPException(
            status_code=500,
            detail="Database error occurred while retrieving ratings. Please try again."
        )
    except Exception as e:
        logger.error(f"Unexpected error fetching ratings for user {user_id}: {str(e)}")
        raise HTTPException(
            status_code=500,
            detail="An unexpected error occurred while retrieving ratings. Please try again later."
        )

# GET MY GIVEN RATINGS
@router.get("/my/given", response_model=Dict[str, Any])
async def get_my_given_ratings(
    user_id: str = Depends(get_current_user_id),
    limit: int = Query(10, ge=1, le=100, description="Number of ratings to return (1-100)"),
    page_token: Optional[str] = Query(None, description="Token for pagination")
):
    """
    Get ratings given by the current user with pagination
    """
   
    # Validate user exists
    await validate_user_exists(user_id, "view your given ratings")
   
    try:
        filter_expr = Attr("from_user_id").eq(user_id)
       
        scan_params = {
            "FilterExpression": filter_expr,
            "Limit": limit
        }
       
        if page_token:
            scan_params["ExclusiveStartKey"] = decode_pagination_token(page_token)
       
        response = rating_table.scan(**scan_params)
        items = response.get("Items", [])
       
        # Generate next page token
        next_token = None
        if "LastEvaluatedKey" in response:
            next_token = encode_pagination_token(response["LastEvaluatedKey"])
       
        # Transform items to match RatingOut model
        ratings_out = []
        for item in items:
            ratings_out.append(RatingOut(
                rating_id=item["rating_id"],
                from_user_id=item["from_user_id"],
                to_user_id=item["to_user_id"],
                task_id=item["task_id"],
                rating=item["rating"],
                comment=item.get("comment"),
                timestamp=item["timestamp"],
                is_flagged=item.get("is_flagged", False),
                flag_reason=item.get("flag_reason"),
                flagged_by=item.get("flagged_by"),
                flagged_at=item.get("flagged_at")
            ))
       
        logger.info(f"Retrieved {len(items)} given ratings for user {user_id}")
       
        return {
            "ratings": ratings_out,
            "count": len(items),
            "next_page_token": next_token,
            "has_more": next_token is not None,
            "message": f"Found {len(items)} ratings you have given" if items else "You haven't given any ratings yet"
        }
       
    except HTTPException:
        raise
    except ClientError as e:
        error_code = e.response['Error']['Code']
        logger.error(f"DynamoDB error fetching given ratings for user {user_id}: {error_code}")
        raise HTTPException(
            status_code=500,
            detail="Database error occurred while retrieving your given ratings. Please try again."
        )
    except Exception as e:
        logger.error(f"Unexpected error fetching given ratings for user {user_id}: {str(e)}")
        raise HTTPException(
            status_code=500,
            detail="An unexpected error occurred while retrieving your ratings. Please try again later."
        )

#GET MY RECEIVED RATINGS
@router.get("/my/received", response_model=Dict[str, Any])
async def get_my_received_ratings(
    user_id: str = Depends(get_current_user_id),
    limit: int = Query(10, ge=1, le=100, description="Number of ratings to return (1-100)"),
    page_token: Optional[str] = Query(None, description="Token for pagination")
):
    """
    Get ratings received by the current user with statistics
    """
   
    # Validate user exists
    await validate_user_exists(user_id, "view your received ratings")
   
    # Reuse the existing endpoint logic
    return await get_ratings_for_user(
        user_id=user_id,
        current_user_id=user_id,
        limit=limit,
        page_token=page_token,
        include_flagged=False
    )

#FLAG RATING
@router.post("/{rating_id}/flag", response_model=Dict[str, str])
async def flag_rating(
    rating_id: str,
    flag_reason: str = Query(..., min_length=10, max_length=500, description="Reason for flagging this rating"),
    user_id: str = Depends(get_current_user_id)
):
    """
    Flag a rating as inappropriate with comprehensive validation
    """
   
    # Input validation
    if not rating_id or not rating_id.strip():
        raise HTTPException(
            status_code=400,
            detail="Rating ID cannot be empty."
        )
   
    if not flag_reason or len(flag_reason.strip()) < 10:
        raise HTTPException(
            status_code=400,
            detail="Flag reason must be at least 10 characters long and explain why you're flagging this rating."
        )
   
    # Validate user exists
    await validate_user_exists(user_id, "flag ratings")
   
    try:
        # Get the rating
        response = rating_table.get_item(Key={"rating_id": rating_id.strip()})
       
        if "Item" not in response:
            raise HTTPException(
                status_code=404,
                detail=f"Rating with ID '{rating_id}' does not exist."
            )
       
        rating = response["Item"]
       
        # Check if already flagged
        if rating.get("is_flagged", False):
            raise HTTPException(
                status_code=409,
                detail="This rating has already been flagged and is under review."
            )
       
        # Prevent users from flagging their own ratings
        if rating.get("from_user_id") == user_id:
            raise HTTPException(
                status_code=403,
                detail="You cannot flag your own ratings. If you want to modify your rating, please contact support."
            )
       
        # Update the rating with flag information
        current_time = datetime.utcnow().isoformat()
       
        rating_table.update_item(
            Key={"rating_id": rating_id.strip()},
            UpdateExpression="SET is_flagged = :true, flag_reason = :reason, flagged_by = :user, flagged_at = :time",
            ExpressionAttributeValues={
                ":true": True,
                ":reason": flag_reason.strip(),
                ":user": user_id,
                ":time": current_time
            }
        )
       
        logger.info(f"Rating {rating_id} flagged by user {user_id} for reason: {flag_reason[:50]}...")
       
        return {
            "message": "Rating has been flagged successfully and will be reviewed by our moderation team.",
            "rating_id": rating_id,
            "flagged_at": current_time
        }
       
    except HTTPException:
        raise
    except ClientError as e:
        error_code = e.response['Error']['Code']
        logger.error(f"DynamoDB error flagging rating {rating_id}: {error_code}")
        raise HTTPException(
            status_code=500,
            detail="Database error occurred while flagging rating. Please try again."
        )
    except Exception as e:
        logger.error(f"Unexpected error flagging rating {rating_id}: {str(e)}")
        raise HTTPException(
            status_code=500,
            detail="An unexpected error occurred while flagging the rating. Please try again later."
        )

# GET ALL RATINGS WITH ADVANCED FILTERING
@router.get("/", response_model=Dict[str, Any])
async def get_all_ratings(
    user_id: str = Depends(get_current_user_id),
    limit: int = Query(10, ge=1, le=100, description="Number of ratings to return (1-100)"),
    page_token: Optional[str] = Query(None, description="Token for pagination"),
    search: Optional[str] = Query(None, min_length=1, max_length=100, description="Search by user name or task title"),
    rating_filter: Optional[int] = Query(None, ge=1, le=5, description="Filter by rating value (1-5)"),
    sort_by: Optional[str] = Query("newest", regex="^(newest|oldest|highest|lowest)$", description="Sort order"),
    date_from: Optional[str] = Query(None, description="Filter ratings from date (ISO format)"),
    date_to: Optional[str] = Query(None, description="Filter ratings to date (ISO format)")
):
    """
    Get all ratings with advanced filtering, searching, and sorting capabilities
    Required for the ratings dashboard functionality
    """
    
    # Validate user exists
    await validate_user_exists(user_id, "view ratings")
    
    try:
        # Build base filter expression
        filter_expr = Attr("to_user_id").exists()  # Get all ratings
        
        # Apply rating filter
        if rating_filter is not None:
            filter_expr = filter_expr & Attr("rating").eq(rating_filter)
        
        # Apply date filters
        if date_from:
            filter_expr = filter_expr & Attr("timestamp").gte(date_from)
        if date_to:
            filter_expr = filter_expr & Attr("timestamp").lte(date_to)
        
        # Exclude flagged ratings
        filter_expr = filter_expr & (
            Attr("is_flagged").not_exists() |
            Attr("is_flagged").eq(False)
        )
        
        scan_params = {
            "FilterExpression": filter_expr,
            "Limit": limit * 3  # Get more items for search filtering
        }
        
        if page_token:
            scan_params["ExclusiveStartKey"] = decode_pagination_token(page_token)
        
        response = rating_table.scan(**scan_params)
        items = response.get("Items", [])
        
        # Apply search filter if provided
        if search and items:
            search_lower = search.lower()
            filtered_items = []
            
            for item in items:
                # Get user info for search
                try:
                    user_response = user_table.get_item(Key={"id": item["to_user_id"]})
                    user_data = user_response.get("Item", {})
                    user_name = user_data.get("full_name", "").lower()
                    
                    # Get task info for search
                    task_response = task_table.query(
                        KeyConditionExpression=Key("task_id").eq(item["task_id"]),
                        Limit=1
                    )
                    task_items = task_response.get("Items", [])
                    task_title = task_items[0].get("title", "").lower() if task_items else ""
                    
                    # Check if search term matches user name or task title
                    if (search_lower in user_name or 
                        search_lower in task_title or 
                        search_lower in item.get("comment", "").lower()):
                        filtered_items.append(item)
                        
                except Exception as e:
                    logger.warning(f"Error during search filtering for rating {item.get('rating_id')}: {str(e)}")
                    # Include item if we can't filter it
                    filtered_items.append(item)
            
            items = filtered_items
        
        # Apply sorting
        if items:
            if sort_by == "newest":
                items.sort(key=lambda x: x.get("timestamp", ""), reverse=True)
            elif sort_by == "oldest":
                items.sort(key=lambda x: x.get("timestamp", ""))
            elif sort_by == "highest":
                items.sort(key=lambda x: x.get("rating", 0), reverse=True)
            elif sort_by == "lowest":
                items.sort(key=lambda x: x.get("rating", 0))
        
        # Limit final results
        items = items[:limit]
        
        # Generate next page token
        next_token = None
        if "LastEvaluatedKey" in response and len(items) == limit:
            next_token = encode_pagination_token(response["LastEvaluatedKey"])
        
        # Transform items to match RatingOut model and enrich with user/task data
        enriched_ratings = []
        for item in items:
            try:
                # Get user info
                user_response = user_table.get_item(Key={"id": item["to_user_id"]})
                user_data = user_response.get("Item", {})
                
                # Get task info
                task_response = task_table.query(
                    KeyConditionExpression=Key("task_id").eq(item["task_id"]),
                    Limit=1
                )
                task_items = task_response.get("Items", [])
                task_data = task_items[0] if task_items else {}
                
                rating_out = {
                    "rating_id": item["rating_id"],
                    "from_user_id": item["from_user_id"],
                    "to_user_id": item["to_user_id"],
                    "task_id": item["task_id"],
                    "rating": item["rating"],
                    "comment": item.get("comment"),
                    "timestamp": item["timestamp"],
                    "is_flagged": item.get("is_flagged", False),
                    # Enriched data
                    "to_user_name": user_data.get("full_name", "Unknown User"),
                    "task_title": task_data.get("title", "Unknown Task"),
                    "task_description": task_data.get("description", "")
                }
                enriched_ratings.append(rating_out)
                
            except Exception as e:
                logger.warning(f"Error enriching rating {item.get('rating_id')}: {str(e)}")
                # Include basic rating data even if enrichment fails
                enriched_ratings.append(RatingOut(
                    rating_id=item["rating_id"],
                    from_user_id=item["from_user_id"],
                    to_user_id=item["to_user_id"],
                    task_id=item["task_id"],
                    rating=item["rating"],
                    comment=item.get("comment"),
                    timestamp=item["timestamp"],
                    is_flagged=item.get("is_flagged", False)
                ))
        
        logger.info(f"Retrieved {len(enriched_ratings)} filtered ratings")
        
        return {
            "ratings": enriched_ratings,
            "count": len(enriched_ratings),
            "next_page_token": next_token,
            "has_more": next_token is not None,
            "filters_applied": {
                "search": search,
                "rating_filter": rating_filter,
                "sort_by": sort_by,
                "date_from": date_from,
                "date_to": date_to
            },
            "message": f"Found {len(enriched_ratings)} ratings" if enriched_ratings else "No ratings found matching your criteria"
        }
        
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Unexpected error getting all ratings: {str(e)}")
        raise HTTPException(
            status_code=500,
            detail="An unexpected error occurred while retrieving ratings. Please try again later."
        )


# EXPORT RATINGS
@router.get("/export", response_model=Dict[str, Any])
async def export_ratings(
    user_id: str = Depends(get_current_user_id),
    format: str = Query("csv", regex="^(csv|json)$", description="Export format (csv or json)"),
    filter_type: str = Query("received", regex="^(received|given|all)$", description="Which ratings to export")
):
    """
    Export ratings data in CSV or JSON format
    """
    
    # Validate user exists
    await validate_user_exists(user_id, "export rating data")
    
    try:
        # Build filter expression based on filter_type
        if filter_type == "received":
            filter_expr = Attr("to_user_id").eq(user_id)
        elif filter_type == "given":
            filter_expr = Attr("from_user_id").eq(user_id)
        else:  # all
            filter_expr = Attr("rating_id").exists()
        
        # Exclude flagged ratings
        filter_expr = filter_expr & (
            Attr("is_flagged").not_exists() |
            Attr("is_flagged").eq(False)
        )
        
        response = rating_table.scan(FilterExpression=filter_expr)
        items = response.get("Items", [])
        
        # Enrich with user and task data
        export_data = []
        for item in items:
            try:
                # Get user info
                to_user_response = user_table.get_item(Key={"id": item["to_user_id"]})
                to_user_data = to_user_response.get("Item", {})
                
                from_user_response = user_table.get_item(Key={"id": item["from_user_id"]})
                from_user_data = from_user_response.get("Item", {})
                
                # Get task info
                task_response = task_table.query(
                    KeyConditionExpression=Key("task_id").eq(item["task_id"]),
                    Limit=1
                )
                task_items = task_response.get("Items", [])
                task_data = task_items[0] if task_items else {}
                
                export_item = {
                    "rating_id": item["rating_id"],
                    "from_user_name": from_user_data.get("full_name", "Unknown"),
                    "to_user_name": to_user_data.get("full_name", "Unknown"),
                    "task_title": task_data.get("title", "Unknown Task"),
                    "rating": item["rating"],
                    "comment": item.get("comment", ""),
                    "timestamp": item["timestamp"],
                    "task_id": item["task_id"]
                }
                export_data.append(export_item)
                
            except Exception as e:
                logger.warning(f"Error enriching export data for rating {item.get('rating_id')}: {str(e)}")
                # Include basic data even if enrichment fails
                export_data.append({
                    "rating_id": item["rating_id"],
                    "from_user_id": item["from_user_id"],
                    "to_user_id": item["to_user_id"],
                    "task_id": item["task_id"],
                    "rating": item["rating"],
                    "comment": item.get("comment", ""),
                    "timestamp": item["timestamp"]
                })
        
        # Sort by timestamp (newest first)
        export_data.sort(key=lambda x: x.get("timestamp", ""), reverse=True)
        
        logger.info(f"Exported {len(export_data)} ratings for user {user_id} in {format} format")
        
        return {
            "data": export_data,
            "count": len(export_data),
            "format": format,
            "filter_type": filter_type,
            "exported_at": datetime.utcnow().isoformat(),
            "message": f"Successfully exported {len(export_data)} ratings in {format} format"
        }
        
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error exporting ratings: {str(e)}")
        raise HTTPException(
            status_code=500,
            detail="An unexpected error occurred while exporting ratings. Please try again later."
        )

#RATINGS FOR TASK
@router.get("/task/{task_id}", response_model=Dict[str, Any])
async def get_ratings_for_task(
    task_id: str,
    user_id: str = Depends(get_current_user_id),
    limit: int = Query(10, ge=1, le=100, description="Number of ratings to return (1-100)"),
    page_token: Optional[str] = Query(None, description="Token for pagination")
):
    """
    Get all ratings for a specific task with user involvement validation
    """
   
    # Input validation
    if not task_id or not task_id.strip():
        raise HTTPException(
            status_code=400,
            detail="Task ID cannot be empty."
        )
   
    # Validate user exists
    await validate_user_exists(user_id, "view task ratings")
   
    try:
        # Get complete task data using the same logic as task.py
        task = get_latest_task_status(task_id.strip())
       
        if not task:
            raise HTTPException(
                status_code=404,
                detail=f"Task with ID '{task_id}' does not exist or has been deleted."
            )
       
        posted_by = task.get("posted_by")
        completed_by = task.get("completed_by")
        accepted_by = task.get("accepted_by")
       
        # Get all users involved in the task
        involved_users = set(filter(None, [posted_by, completed_by, accepted_by]))
       
        # Only users involved in the task can see its ratings
        if user_id not in involved_users:
            raise HTTPException(
                status_code=403,
                detail="You can only view ratings for tasks you were involved in."
            )
       
        # Get ratings for this task
        filter_expr = Attr("task_id").eq(task_id.strip())
       
        scan_params = {
            "FilterExpression": filter_expr,
            "Limit": limit
        }
       
        if page_token:
            scan_params["ExclusiveStartKey"] = decode_pagination_token(page_token)
       
        response = rating_table.scan(**scan_params)
        items = response.get("Items", [])
       
        # Generate next page token
        next_token = None
        if "LastEvaluatedKey" in response:
            next_token = encode_pagination_token(response["LastEvaluatedKey"])
       
        # Transform items to match RatingOut model
        ratings_out = []
        for item in items:
            ratings_out.append(RatingOut(
                rating_id=item["rating_id"],
                from_user_id=item["from_user_id"],
                to_user_id=item["to_user_id"],
                task_id=item["task_id"],
                rating=item["rating"],
                comment=item.get("comment"),
                timestamp=item["timestamp"],
                is_flagged=item.get("is_flagged", False)
            ))
       
        logger.info(f"Retrieved {len(items)} ratings for task {task_id}")
       
        return {
            "ratings": ratings_out,
            "count": len(items),
            "task_info": {
                "task_id": task_id,
                "title": task.get("title", ""),
                "status": task.get("status", ""),
                "posted_by": posted_by,
                "completed_by": completed_by,
                "accepted_by": accepted_by
            },
            "next_page_token": next_token,
            "has_more": next_token is not None,
            "message": f"Found {len(items)} ratings for this task" if items else "No ratings found for this task"
        }
       
    except HTTPException:
        raise
    except ClientError as e:
        error_code = e.response['Error']['Code']
        logger.error(f"DynamoDB error fetching ratings for task {task_id}: {error_code}")
        raise HTTPException(
            status_code=500,
            detail="Database error occurred while retrieving task ratings. Please try again."
        )
    except Exception as e:
        logger.error(f"Unexpected error fetching ratings for task {task_id}: {str(e)}")
        raise HTTPException(
            status_code=500,
            detail="An unexpected error occurred while retrieving task ratings. Please try again later."
        )