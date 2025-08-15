from fastapi import APIRouter, HTTPException, Depends, Query
from typing import List, Optional, Dict, Any, Tuple
from uuid import uuid4
from datetime import datetime
import logging
import base64
import json
from decimal import Decimal
from collections import Counter
from boto3.dynamodb.conditions import Attr, Key
from botocore.exceptions import ClientError

from api.db import rating_table, user_table, task_table
from api.routes.auth import get_current_user_id
from api.models import RatingCreate, RatingOut

# Configure logging
logger = logging.getLogger(__name__)

router = APIRouter(prefix="/ratings", tags=["Ratings"])

# ================================
# BUSINESS LOGIC: MUTUAL RATING SYSTEM
# ================================

class MutualRatingSystem:
    """
    Business Logic for Mutual Rating System:
    
    1. Both the task poster and task doer MUST rate each other
    2. Ratings are locked until both users provide ratings
    3. Points are only awarded after BOTH ratings are completed
    4. Points awarded = rating value (1-5 stars = 1-5 points)
    5. Prevents gaming by requiring mutual completion
    """
    
    @staticmethod
    def get_rating_participants(task: Dict) -> Tuple[str, str]:
        """
        Get the two users who should rate each other for a completed task
        Returns: (poster_id, doer_id)
        """
        poster_id = task.get("posted_by")
        doer_id = task.get("accepted_by") or task.get("doer") or task.get("completed_by")
        
        if not poster_id or not doer_id:
            raise HTTPException(
                status_code=400,
                detail="Cannot determine rating participants. Task missing poster or doer information."
            )
        
        if poster_id == doer_id:
            raise HTTPException(
                status_code=400,
                detail="Cannot rate: poster and doer are the same person."
            )
            
        return poster_id, doer_id
    
    @staticmethod
    def check_mutual_rating_status(task_id: str, poster_id: str, doer_id: str) -> Dict[str, Any]:
        """
        Check the mutual rating status for a task
        Returns status of both required ratings
        """
        try:
            # Check if poster has rated doer
            poster_to_doer = rating_table.scan(
                FilterExpression=(
                    Attr("task_id").eq(task_id) &
                    Attr("from_user_id").eq(poster_id) &
                    Attr("to_user_id").eq(doer_id)
                ),
                Limit=1
            )
            
            # Check if doer has rated poster
            doer_to_poster = rating_table.scan(
                FilterExpression=(
                    Attr("task_id").eq(task_id) &
                    Attr("from_user_id").eq(doer_id) &
                    Attr("to_user_id").eq(poster_id)
                ),
                Limit=1
            )
            
            poster_rated = len(poster_to_doer.get("Items", [])) > 0
            doer_rated = len(doer_to_poster.get("Items", [])) > 0
            both_rated = poster_rated and doer_rated
            
            return {
                "poster_rated_doer": poster_rated,
                "doer_rated_poster": doer_rated,
                "both_completed": both_rated,
                "poster_rating": poster_to_doer.get("Items", [{}])[0] if poster_rated else None,
                "doer_rating": doer_to_poster.get("Items", [{}])[0] if doer_rated else None
            }
            
        except Exception as e:
            logger.error(f"Error checking mutual rating status: {str(e)}")
            return {
                "poster_rated_doer": False,
                "doer_rated_poster": False,
                "both_completed": False,
                "poster_rating": None,
                "doer_rating": None
            }
    
    @staticmethod
    def award_points_after_mutual_rating(poster_id: str, doer_id: str, poster_rating: Dict, doer_rating: Dict) -> Dict[str, int]:
        """
        Award points to both users after mutual rating is completed
        Points awarded = rating value (1-5 stars = 1-5 points)
        """
        try:
            poster_points_earned = doer_rating["rating"]  # Poster gets points from doer's rating
            doer_points_earned = poster_rating["rating"]   # Doer gets points from poster's rating
            
            # Update poster's points
            poster_user = user_table.get_item(Key={"id": poster_id}).get("Item")
            if poster_user:
                current_poster_points = Decimal(poster_user.get("points", 0))
                new_poster_points = current_poster_points + Decimal(poster_points_earned)
                
                user_table.update_item(
                    Key={"id": poster_id},
                    UpdateExpression="SET points = :new_points",
                    ExpressionAttributeValues={":new_points": new_poster_points}
                )
                logger.info(f"Awarded {poster_points_earned} points to poster {poster_id}. New balance: {new_poster_points}")
            
            # Update doer's points
            doer_user = user_table.get_item(Key={"id": doer_id}).get("Item")
            if doer_user:
                current_doer_points = Decimal(doer_user.get("points", 0))
                new_doer_points = current_doer_points + Decimal(doer_points_earned)
                
                user_table.update_item(
                    Key={"id": doer_id},
                    UpdateExpression="SET points = :new_points",
                    ExpressionAttributeValues={":new_points": new_doer_points}
                )
                logger.info(f"Awarded {doer_points_earned} points to doer {doer_id}. New balance: {new_doer_points}")
            
            return {
                "poster_points_awarded": poster_points_earned,
                "doer_points_awarded": doer_points_earned,
                "poster_new_balance": int(new_poster_points) if poster_user else 0,
                "doer_new_balance": int(new_doer_points) if doer_user else 0
            }
            
        except Exception as e:
            logger.error(f"Error awarding mutual rating points: {str(e)}")
            raise HTTPException(
                status_code=500,
                detail="Failed to award points after mutual rating completion."
            )

# Global instance
mutual_rating = MutualRatingSystem()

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
    """Validate that a user exists and is active"""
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

def get_latest_task_status(task_id: str) -> Optional[Dict]:
    """Get the most recent non-deleted status of a task - SYNCED WITH task.py"""
    if not task_id or not task_id.strip():
        return None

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

async def validate_task_for_rating(task_id: str, from_user_id: str, to_user_id: str) -> Dict:
    """
    UPDATED: Validate that a task exists, is completed, and users are involved in mutual rating
    """
    if not task_id or not task_id.strip():
        raise HTTPException(
            status_code=400,
            detail="Task ID cannot be empty."
        )
   
    try:
        task = get_latest_task_status(task_id.strip())
       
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
       
        # Get the rating participants
        poster_id, doer_id = mutual_rating.get_rating_participants(task)
        
        logger.info(f"Task {task_id} - Poster: {poster_id}, Doer: {doer_id}")
        logger.info(f"Rating request - From: {from_user_id}, To: {to_user_id}")
       
        # Validate that the rating user is one of the participants
        if from_user_id not in [poster_id, doer_id]:
            raise HTTPException(
                status_code=403,
                detail=f"You can only rate users you have worked with on completed tasks. You were not involved in this task. Task participants: {poster_id} (poster), {doer_id} (doer)"
            )
       
        # Validate the rated user is the other participant
        if to_user_id not in [poster_id, doer_id]:
            raise HTTPException(
                status_code=400,
                detail=f"You can only rate users who were involved in this task. User '{to_user_id}' was not involved in this task. Task participants: {poster_id} (poster), {doer_id} (doer)"
            )
        
        # Ensure they're rating each other (not themselves)
        if from_user_id == to_user_id:
            raise HTTPException(
                status_code=400,
                detail="You cannot rate yourself."
            )
        
        # Validate proper mutual rating direction
        valid_combinations = [
            (poster_id, doer_id),  # Poster rating doer
            (doer_id, poster_id)   # Doer rating poster
        ]
        
        if (from_user_id, to_user_id) not in valid_combinations:
            raise HTTPException(
                status_code=400,
                detail=f"Invalid rating direction. Poster ({poster_id}) and doer ({doer_id}) must rate each other."
            )
       
        logger.info(f"Task validation successful for mutual rating from {from_user_id} to {to_user_id} on task {task_id}")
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

# ================================
# TASK COMPLETION INTEGRATION HELPER
# ================================

def update_task_status_helper(task_id: str, old_status: str, new_status: str, additional_data: Dict = None) -> Dict:
    """
    Helper function to update task status - avoids circular import
    This is a simplified version that should be replaced with proper task service integration
    """
    try:
        current_time = datetime.utcnow().isoformat()
        
        # Get the current task
        task = get_latest_task_status(task_id)
        if not task:
            raise HTTPException(status_code=404, detail="Task not found")
        
        # Create new status entry
        new_item = task.copy()  # Copy all existing data
        new_item.update({
            "status": new_status,
            "updated_at": current_time,
            "version": task.get("version", 1) + 1
        })
        
        # Apply additional data if provided
        if additional_data:
            new_item.update({k: v for k, v in additional_data.items() if v is not None})
        
        # Put new item
        task_table.put_item(Item=new_item)
        logger.info(f"Updated task status: {task_id} -> {new_status}")
        
        return new_item
        
    except Exception as e:
        logger.error(f"Error updating task status: {str(e)}")
        raise HTTPException(
            status_code=500,
            detail="Error updating task status. Please try again."
        )

# ================================
# ENHANCED API ENDPOINTS
# ================================

@router.post("/", response_model=Dict[str, Any])
async def create_rating(
    payload: RatingCreate,
    user_id: str = Depends(get_current_user_id)
):
    """
    Create a new rating with mutual rating system
    
    Business Rules:
    - Both poster and doer must rate each other
    - Points are only awarded after BOTH ratings are completed
    - Points awarded = rating value (1-5 stars = 1-5 points)
    """
    
    # Validate users exist
    await validate_user_exists(user_id, "rate someone")
    await validate_user_exists(payload.to_user_id, "be rated")

    if user_id == payload.to_user_id:
        raise HTTPException(status_code=400, detail="You cannot rate yourself.")

    # Validate task and get participants
    task = await validate_task_for_rating(payload.task_id, user_id, payload.to_user_id)
    poster_id, doer_id = mutual_rating.get_rating_participants(task)

    # Check if rating already exists
    existing = rating_table.scan(
        FilterExpression=(
            Attr("from_user_id").eq(user_id) &
            Attr("to_user_id").eq(payload.to_user_id) &
            Attr("task_id").eq(payload.task_id)
        )
    )
    if existing.get("Items"):
        raise HTTPException(status_code=400, detail="You have already rated this user for this task.")

    # Create the rating
    rating_item = {
        "rating_id": str(uuid4()),
        "from_user_id": user_id,
        "to_user_id": payload.to_user_id,
        "task_id": payload.task_id,
        "rating": payload.rating,
        "comment": payload.comment,
        "timestamp": datetime.utcnow().isoformat(),
        "points_awarded": 0,  # Points awarded after mutual completion
        "mutual_rating_completed": False
    }

    try:
        rating_table.put_item(Item=rating_item)
        logger.info(f"Rating created: {user_id} -> {payload.to_user_id} for task {payload.task_id}")

        # Check if this completes mutual rating
        rating_status = mutual_rating.check_mutual_rating_status(
            payload.task_id, poster_id, doer_id
        )

        response_data = {
            **rating_item,
            "mutual_status": rating_status,
            "message": "Rating submitted successfully"
        }

        # If both users have now rated each other, award points
        if rating_status["both_completed"]:
            # Get both ratings
            poster_rating = rating_status["poster_rating"]
            doer_rating = rating_status["doer_rating"]
            
            # Award points to both users
            points_result = mutual_rating.award_points_after_mutual_rating(
                poster_id, doer_id, poster_rating, doer_rating
            )
            
            # Update both rating records to mark mutual completion
            for rating_id in [poster_rating["rating_id"], doer_rating["rating_id"]]:
                rating_table.update_item(
                    Key={"rating_id": rating_id},
                    UpdateExpression="SET mutual_rating_completed = :true, points_awarded = :points",
                    ExpressionAttributeValues={
                        ":true": True,
                        ":points": poster_rating["rating"] if rating_id == poster_rating["rating_id"] else doer_rating["rating"]
                    }
                )
            
            response_data.update({
                "mutual_rating_completed": True,
                "points_awarded": points_result,
                "message": "🎉 Mutual rating completed! Points have been awarded to both users."
            })
            
            logger.info(f"Mutual rating completed for task {payload.task_id}. Points awarded: {points_result}")
        else:
            waiting_for = "doer" if not rating_status["doer_rated_poster"] and user_id == poster_id else "poster"
            response_data["message"] = f"Rating submitted! Waiting for the {waiting_for} to rate you back before points are awarded."

        return response_data

    except Exception as e:
        logger.error(f"Error creating rating: {str(e)}")
        raise HTTPException(status_code=500, detail="Database error while creating rating.")

@router.get("/mutual-status/{task_id}", response_model=Dict[str, Any])
async def get_mutual_rating_status(
    task_id: str,
    user_id: str = Depends(get_current_user_id)
):
    """
    Get the mutual rating status for a specific task
    Shows what ratings are pending/completed
    """
    await validate_user_exists(user_id, "check rating status")
    
    try:
        task = get_latest_task_status(task_id.strip())
        
        if not task:
            raise HTTPException(status_code=404, detail="Task not found.")
        
        if task.get("status") != "completed":
            raise HTTPException(
                status_code=400,
                detail="Can only check rating status for completed tasks."
            )
        
        poster_id, doer_id = mutual_rating.get_rating_participants(task)
        
        # Ensure user is involved in the task
        if user_id not in [poster_id, doer_id]:
            raise HTTPException(
                status_code=403,
                detail="You can only check rating status for tasks you were involved in."
            )
        
        rating_status = mutual_rating.check_mutual_rating_status(task_id, poster_id, doer_id)
        
        # Add user-friendly information
        user_role = "poster" if user_id == poster_id else "doer"
        other_user_id = doer_id if user_id == poster_id else poster_id
        other_role = "doer" if user_id == poster_id else "poster"
        
        # Get other user's name
        other_user = user_table.get_item(Key={"id": other_user_id}).get("Item", {})
        other_user_name = other_user.get("full_name", "Unknown User")
        
        user_has_rated = (user_id == poster_id and rating_status["poster_rated_doer"]) or \
                        (user_id == doer_id and rating_status["doer_rated_poster"])
        other_has_rated = (user_id == poster_id and rating_status["doer_rated_poster"]) or \
                         (user_id == doer_id and rating_status["poster_rated_doer"])
        
        return {
            "task_id": task_id,
            "task_title": task.get("title", ""),
            "your_role": user_role,
            "other_user": {
                "id": other_user_id,
                "name": other_user_name,
                "role": other_role
            },
            "rating_status": {
                "you_rated_them": user_has_rated,
                "they_rated_you": other_has_rated,
                "mutual_completed": rating_status["both_completed"]
            },
            "your_rating": rating_status["poster_rating"] if user_id == poster_id else rating_status["doer_rating"],
            "their_rating": rating_status["doer_rating"] if user_id == poster_id else rating_status["poster_rating"],
            "next_action": "Wait for them to rate you" if user_has_rated and not other_has_rated 
                          else "Rate them to complete mutual rating" if not user_has_rated 
                          else "Mutual rating completed! 🎉" if rating_status["both_completed"]
                          else "Unknown status"
        }
        
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error getting mutual rating status: {str(e)}")
        raise HTTPException(
            status_code=500,
            detail="Error retrieving rating status. Please try again."
        )

@router.get("/pending", response_model=Dict[str, Any])
async def get_pending_ratings(
    user_id: str = Depends(get_current_user_id),
    limit: int = Query(10, ge=1, le=100, description="Number of pending ratings to return")
):
    """
    Get tasks that require rating from the current user
    Shows tasks where mutual rating is incomplete
    """
    await validate_user_exists(user_id, "view pending ratings")
    
    try:
        # Get all completed tasks where user was involved
        filter_expr = (
            Attr("status").eq("completed") &
            (Attr("posted_by").eq(user_id) | Attr("accepted_by").eq(user_id) | Attr("doer").eq(user_id)) &
            Attr("deleted").not_exists()
        )
        
        response = task_table.scan(FilterExpression=filter_expr, Limit=limit * 2)  # Get more to filter
        completed_tasks = response.get("Items", [])
        
        pending_ratings = []
        
        for task in completed_tasks:
            try:
                poster_id, doer_id = mutual_rating.get_rating_participants(task)
                
                # Skip if user is not a participant
                if user_id not in [poster_id, doer_id]:
                    continue
                
                rating_status = mutual_rating.check_mutual_rating_status(
                    task["task_id"], poster_id, doer_id
                )
                
                # Check if user still needs to rate
                user_needs_to_rate = False
                if user_id == poster_id and not rating_status["poster_rated_doer"]:
                    user_needs_to_rate = True
                elif user_id == doer_id and not rating_status["doer_rated_poster"]:
                    user_needs_to_rate = True
                
                if user_needs_to_rate:
                    other_user_id = doer_id if user_id == poster_id else poster_id
                    other_user = user_table.get_item(Key={"id": other_user_id}).get("Item", {})
                    
                    pending_ratings.append({
                        "task_id": task["task_id"],
                        "task_title": task.get("title", ""),
                        "completed_at": task.get("completed_at"),
                        "other_user": {
                            "id": other_user_id,
                            "name": other_user.get("full_name", "Unknown User"),
                            "role": "doer" if user_id == poster_id else "poster"
                        },
                        "your_role": "poster" if user_id == poster_id else "doer",
                        "they_rated_you": rating_status["doer_rated_poster"] if user_id == poster_id else rating_status["poster_rated_doer"]
                    })
                    
            except Exception as e:
                logger.warning(f"Error processing task {task.get('task_id')} for pending ratings: {str(e)}")
                continue
        
        # Sort by completion date (most recent first)
        pending_ratings.sort(
            key=lambda x: x.get("completed_at", ""), 
            reverse=True
        )
        
        # Limit results
        pending_ratings = pending_ratings[:limit]
        
        return {
            "pending_ratings": pending_ratings,
            "count": len(pending_ratings),
            "message": f"You have {len(pending_ratings)} pending ratings" if pending_ratings else "No pending ratings! You're all caught up."
        }
        
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error getting pending ratings: {str(e)}")
        raise HTTPException(
            status_code=500,
            detail="Error retrieving pending ratings. Please try again."
        )

@router.get("/user/{user_id}", response_model=Dict[str, Any])
async def get_ratings_for_user(
    user_id: str,
    current_user_id: str = Depends(get_current_user_id),
    limit: int = Query(10, ge=1, le=100, description="Number of ratings to return (1-100)"),
    page_token: Optional[str] = Query(None, description="Token for pagination"),
    include_flagged: bool = Query(False, description="Include flagged ratings (admin only)")
):
    """Get all ratings for a specific user with enhanced filtering and pagination"""
   
    if not user_id or not user_id.strip():
        raise HTTPException(status_code=400, detail="User ID cannot be empty.")
   
    await validate_user_exists(current_user_id, "view ratings")
    await validate_user_exists(user_id, "have ratings")
   
    try:
        filter_expr = (
            Attr("to_user_id").eq(user_id.strip()) &
            Attr("mutual_rating_completed").eq(True)  # Only show completed mutual ratings
        )
       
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
       
        next_token = None
        if "LastEvaluatedKey" in response:
            next_token = encode_pagination_token(response["LastEvaluatedKey"])
       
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
                flagged_at=item.get("flagged_at"),
                points_awarded=item.get("points_awarded", 0),
                mutual_rating_completed=item.get("mutual_rating_completed", False)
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
            "message": f"Found {len(items)} completed mutual ratings" if items else "No completed ratings found for this user"
        }
       
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Unexpected error fetching ratings for user {user_id}: {str(e)}")
        raise HTTPException(
            status_code=500,
            detail="An unexpected error occurred while retrieving ratings. Please try again later."
        )

@router.get("/my/received", response_model=Dict[str, Any])
async def get_my_received_ratings(
    user_id: str = Depends(get_current_user_id),
    limit: int = Query(10, ge=1, le=100, description="Number of ratings to return (1-100)"),
    page_token: Optional[str] = Query(None, description="Token for pagination")
):
    """Get ratings received by the current user with statistics"""
   
    await validate_user_exists(user_id, "view your received ratings")
   
    # Reuse the existing endpoint logic
    return await get_ratings_for_user(
        user_id=user_id,
        current_user_id=user_id,
        limit=limit,
        page_token=page_token,
        include_flagged=False
    )

@router.get("/my/given", response_model=Dict[str, Any])
async def get_my_given_ratings(
    user_id: str = Depends(get_current_user_id),
    limit: int = Query(10, ge=1, le=100, description="Number of ratings to return (1-100)"),
    page_token: Optional[str] = Query(None, description="Token for pagination")
):
    """Get ratings given by the current user with pagination"""
   
    await validate_user_exists(user_id, "view your given ratings")
   
    try:
        filter_expr = (
            Attr("from_user_id").eq(user_id) &
            Attr("mutual_rating_completed").eq(True)  # Only completed mutual ratings
        )
       
        scan_params = {
            "FilterExpression": filter_expr,
            "Limit": limit
        }
       
        if page_token:
            scan_params["ExclusiveStartKey"] = decode_pagination_token(page_token)
       
        response = rating_table.scan(**scan_params)
        items = response.get("Items", [])
       
        next_token = None
        if "LastEvaluatedKey" in response:
            next_token = encode_pagination_token(response["LastEvaluatedKey"])
       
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
                flagged_at=item.get("flagged_at"),
                points_awarded=item.get("points_awarded", 0),
                mutual_rating_completed=item.get("mutual_rating_completed", False)
            ))
       
        logger.info(f"Retrieved {len(items)} given ratings for user {user_id}")
       
        return {
            "ratings": ratings_out,
            "count": len(items),
            "next_page_token": next_token,
            "has_more": next_token is not None,
            "message": f"Found {len(items)} ratings you have given" if items else "You haven't given any completed mutual ratings yet"
        }
       
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Unexpected error fetching given ratings for user {user_id}: {str(e)}")
        raise HTTPException(
            status_code=500,
            detail="An unexpected error occurred while retrieving your ratings. Please try again later."
        )

@router.post("/{rating_id}/flag", response_model=Dict[str, str])
async def flag_rating(
    rating_id: str,
    flag_reason: str = Query(..., min_length=10, max_length=500, description="Reason for flagging this rating"),
    user_id: str = Depends(get_current_user_id)
):
    """Flag a rating as inappropriate with comprehensive validation"""
   
    if not rating_id or not rating_id.strip():
        raise HTTPException(status_code=400, detail="Rating ID cannot be empty.")
   
    if not flag_reason or len(flag_reason.strip()) < 10:
        raise HTTPException(
            status_code=400,
            detail="Flag reason must be at least 10 characters long and explain why you're flagging this rating."
        )
   
    await validate_user_exists(user_id, "flag ratings")
   
    try:
        response = rating_table.get_item(Key={"rating_id": rating_id.strip()})
       
        if "Item" not in response:
            raise HTTPException(status_code=404, detail=f"Rating with ID '{rating_id}' does not exist.")
       
        rating = response["Item"]
       
        if rating.get("is_flagged", False):
            raise HTTPException(
                status_code=409,
                detail="This rating has already been flagged and is under review."
            )
       
        if rating.get("from_user_id") == user_id:
            raise HTTPException(
                status_code=403,
                detail="You cannot flag your own ratings. If you want to modify your rating, please contact support."
            )
       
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
    except Exception as e:
        logger.error(f"Error flagging rating {rating_id}: {str(e)}")
        raise HTTPException(
            status_code=500,
            detail="An unexpected error occurred while flagging the rating. Please try again later."
        )

@router.get("/analytics/mutual", response_model=Dict[str, Any])
async def get_mutual_rating_analytics(
    user_id: str = Depends(get_current_user_id),
    days: int = Query(30, ge=1, le=90, description="Number of days to analyze")
):
    """
    Get analytics on mutual rating completion rates and user engagement
    """
    await validate_user_exists(user_id, "view rating analytics")
    
    try:
        # Get all ratings from the specified period
        cutoff_date = datetime.utcnow().timestamp() - (days * 24 * 60 * 60)
        cutoff_iso = datetime.fromtimestamp(cutoff_date).isoformat()
        
        response = rating_table.scan(
            FilterExpression=Attr("timestamp").gte(cutoff_iso)
        )
        all_ratings = response.get("Items", [])
        
        # Calculate mutual rating statistics
        completed_mutual = sum(1 for r in all_ratings if r.get("mutual_rating_completed", False))
        total_ratings = len(all_ratings)
        completion_rate = (completed_mutual / max(total_ratings, 1)) * 100
        
        # Calculate points distribution
        points_awarded = [r.get("points_awarded", 0) for r in all_ratings if r.get("points_awarded", 0) > 0]
        total_points_awarded = sum(points_awarded)
        avg_points_per_rating = sum(points_awarded) / max(len(points_awarded), 1)
        
        # Rating distribution
        rating_values = [r["rating"] for r in all_ratings if r.get("mutual_rating_completed")]
        rating_distribution = {i: rating_values.count(i) for i in range(1, 6)}
        
        # User engagement metrics
        unique_raters = len(set(r["from_user_id"] for r in all_ratings))
        unique_rated = len(set(r["to_user_id"] for r in all_ratings))
        
        return {
            "period_days": days,
            "total_ratings": total_ratings,
            "completed_mutual_ratings": completed_mutual,
            "mutual_completion_rate": round(completion_rate, 2),
            "points_statistics": {
                "total_points_awarded": total_points_awarded,
                "average_points_per_rating": round(avg_points_per_rating, 2),
                "points_distribution": dict(Counter(points_awarded))
            },
            "rating_distribution": rating_distribution,
            "engagement_metrics": {
                "unique_users_giving_ratings": unique_raters,
                "unique_users_receiving_ratings": unique_rated,
                "average_ratings_per_user": round(total_ratings / max(unique_raters, 1), 2)
            },
            "average_rating": round(sum(rating_values) / max(len(rating_values), 1), 2),
            "generated_at": datetime.utcnow().isoformat()
        }
        
    except Exception as e:
        logger.error(f"Error generating mutual rating analytics: {str(e)}")
        raise HTTPException(
            status_code=500,
            detail="Error generating analytics. Please try again."
        )

@router.get("/leaderboard", response_model=Dict[str, Any])
async def get_rating_leaderboard(
    user_id: str = Depends(get_current_user_id),
    limit: int = Query(20, ge=5, le=100, description="Number of users to return in leaderboard")
):
    """
    Get leaderboard of users with highest average ratings and points
    Only includes users with completed mutual ratings
    """
    await validate_user_exists(user_id, "view leaderboard")
    
    try:
        # Get all completed mutual ratings
        response = rating_table.scan(
            FilterExpression=Attr("mutual_rating_completed").eq(True)
        )
        completed_ratings = response.get("Items", [])
        
        # Calculate user statistics
        user_stats = {}
        
        for rating in completed_ratings:
            to_user = rating["to_user_id"]
            rating_value = rating["rating"]
            points = rating.get("points_awarded", rating_value)
            
            if to_user not in user_stats:
                user_stats[to_user] = {
                    "user_id": to_user,
                    "total_ratings": 0,
                    "total_points": 0,
                    "ratings_sum": 0,
                    "ratings": []
                }
            
            user_stats[to_user]["total_ratings"] += 1
            user_stats[to_user]["total_points"] += points
            user_stats[to_user]["ratings_sum"] += rating_value
            user_stats[to_user]["ratings"].append(rating_value)
        
        # Calculate averages and enrich with user data
        leaderboard = []
        
        for user_id_key, stats in user_stats.items():
            if stats["total_ratings"] < 3:  # Minimum 3 ratings to appear on leaderboard
                continue
                
            # Get user details
            user_response = user_table.get_item(Key={"id": user_id_key})
            user_data = user_response.get("Item", {})
            
            if not user_data:
                continue
                
            avg_rating = stats["ratings_sum"] / stats["total_ratings"]
            
            leaderboard_entry = {
                "user_id": user_id_key,
                "name": user_data.get("full_name", "Unknown User"),
                "avatar": user_data.get("avatar_url", ""),
                "total_ratings": stats["total_ratings"],
                "average_rating": round(avg_rating, 2),
                "total_points_from_ratings": stats["total_points"],
                "current_total_points": int(user_data.get("points", 0)),
                "rating_distribution": {i: stats["ratings"].count(i) for i in range(1, 6)},
                "consistency_score": round(1 - (len(set(stats["ratings"])) - 1) / 4, 2)  # Consistency metric
            }
            
            leaderboard.append(leaderboard_entry)
        
        # Sort by average rating, then by total ratings
        leaderboard.sort(key=lambda x: (x["average_rating"], x["total_ratings"]), reverse=True)
        leaderboard = leaderboard[:limit]
        
        # Add rank
        for i, entry in enumerate(leaderboard):
            entry["rank"] = i + 1
        
        # Find current user's position
        current_user_rank = None
        for entry in leaderboard:
            if entry["user_id"] == user_id:
                current_user_rank = entry["rank"]
                break
        
        return {
            "leaderboard": leaderboard,
            "your_rank": current_user_rank,
            "total_qualified_users": len(leaderboard),
            "minimum_ratings_required": 3,
            "last_updated": datetime.utcnow().isoformat(),
            "message": f"Top {len(leaderboard)} users with highest average ratings"
        }
        
    except Exception as e:
        logger.error(f"Error generating rating leaderboard: {str(e)}")
        raise HTTPException(
            status_code=500,
            detail="Error generating leaderboard. Please try again."
        )

@router.get("/task/{task_id}", response_model=Dict[str, Any])
async def get_ratings_for_task(
    task_id: str,
    user_id: str = Depends(get_current_user_id),
    limit: int = Query(10, ge=1, le=100, description="Number of ratings to return (1-100)"),
    page_token: Optional[str] = Query(None, description="Token for pagination")
):
    """Get all ratings for a specific task with user involvement validation"""
   
    if not task_id or not task_id.strip():
        raise HTTPException(status_code=400, detail="Task ID cannot be empty.")
   
    await validate_user_exists(user_id, "view task ratings")
   
    try:
        task = get_latest_task_status(task_id.strip())
       
        if not task:
            raise HTTPException(
                status_code=404,
                detail=f"Task with ID '{task_id}' does not exist or has been deleted."
            )
       
        poster_id, doer_id = mutual_rating.get_rating_participants(task)
       
        # Only users involved in the task can see its ratings
        if user_id not in [poster_id, doer_id]:
            raise HTTPException(
                status_code=403,
                detail="You can only view ratings for tasks you were involved in."
            )
       
        # Get ratings for this task (only completed mutual ratings)
        filter_expr = (
            Attr("task_id").eq(task_id.strip()) &
            Attr("mutual_rating_completed").eq(True)
        )
       
        scan_params = {
            "FilterExpression": filter_expr,
            "Limit": limit
        }
       
        if page_token:
            scan_params["ExclusiveStartKey"] = decode_pagination_token(page_token)
       
        response = rating_table.scan(**scan_params)
        items = response.get("Items", [])
       
        next_token = None
        if "LastEvaluatedKey" in response:
            next_token = encode_pagination_token(response["LastEvaluatedKey"])
       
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
                points_awarded=item.get("points_awarded", 0),
                mutual_rating_completed=item.get("mutual_rating_completed", False)
            ))
       
        logger.info(f"Retrieved {len(items)} ratings for task {task_id}")
       
        return {
            "ratings": ratings_out,
            "count": len(items),
            "task_info": {
                "task_id": task_id,
                "title": task.get("title", ""),
                "status": task.get("status", ""),
                "posted_by": poster_id,
                "doer": doer_id
            },
            "next_page_token": next_token,
            "has_more": next_token is not None,
            "message": f"Found {len(items)} mutual ratings for this task" if items else "No completed mutual ratings found for this task"
        }
       
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Unexpected error fetching ratings for task {task_id}: {str(e)}")
        raise HTTPException(
            status_code=500,
            detail="An unexpected error occurred while retrieving task ratings. Please try again later."
        )

@router.post("/complete-task-with-rating/{task_id}", response_model=Dict[str, Any])
async def complete_task_with_rating(
    task_id: str,
    rating_data: RatingCreate,
    user_id: str = Depends(get_current_user_id)
):
    """
    Complete a task and immediately provide rating
    This endpoint bridges task completion with the rating system
    """
    await validate_user_exists(user_id, "complete task with rating")
    
    try:
        # First, get the task and validate it can be completed
        task = get_latest_task_status(task_id.strip())
        
        if not task:
            raise HTTPException(status_code=404, detail="Task not found.")
        
        # Validate user can complete this task (must be poster)
        if task.get("posted_by") != user_id:
            raise HTTPException(
                status_code=403,
                detail="Only the task creator can complete the task."
            )
        
        if task.get("status") != "accepted":
            raise HTTPException(
                status_code=400,
                detail=f"Task must be in 'accepted' status to be completed. Current status: {task.get('status')}"
            )
        
        # Get participants
        poster_id, doer_id = mutual_rating.get_rating_participants(task)
        
        # Validate rating target
        if rating_data.to_user_id != doer_id:
            raise HTTPException(
                status_code=400,
                detail=f"You can only rate the doer ({doer_id}) for this task."
            )
        
        # Complete the task using helper function
        completion_data = {
            "completed_by": user_id,
            "completed_at": datetime.utcnow().isoformat(),
            "doer": doer_id
        }
        
        # Complete the task
        updated_task = update_task_status_helper(task_id, "accepted", "completed", completion_data)
        
        # Create the rating
        rating_item = {
            "rating_id": str(uuid4()),
            "from_user_id": user_id,
            "to_user_id": rating_data.to_user_id,
            "task_id": task_id,
            "rating": rating_data.rating,
            "comment": rating_data.comment,
            "timestamp": datetime.utcnow().isoformat(),
            "points_awarded": 0,
            "mutual_rating_completed": False
        }
        
        rating_table.put_item(Item=rating_item)
        
        logger.info(f"Task {task_id} completed and rated by {user_id}")
        
        return {
            "task_completed": True,
            "rating_created": True,
            "task_details": updated_task,
            "rating_details": rating_item,
            "next_step": f"Waiting for {doer_id} to rate you back to complete mutual rating and award points.",
            "message": "✅ Task completed and rating submitted! Points will be awarded when the doer rates you back."
        }
        
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error completing task with rating: {str(e)}")
        raise HTTPException(
            status_code=500,
            detail="Error completing task with rating. Please try again."
        )