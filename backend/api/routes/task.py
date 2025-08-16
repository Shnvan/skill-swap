import uuid
from fastapi import APIRouter, HTTPException, Depends, Query
from datetime import datetime, timedelta
from typing import List, Optional, Dict, Any
from boto3.dynamodb.conditions import Attr, Key
from botocore.exceptions import ClientError
from collections import defaultdict, Counter
import time
import base64
import json
import logging
import re
from difflib import SequenceMatcher
import html

from api.db import task_table, user_table
from api.routes.auth import get_current_user_id
from api.models import (
    TaskCreate, TaskOut, TaskCreationResponse, PosterDetails, AccepterDetails,
    SearchRequest, SearchResponse, SearchMetadata, 
    SearchSuggestion, SearchFacet, SearchFilters
)

# Configure logging
logger = logging.getLogger(__name__)

router = APIRouter(prefix="/tasks", tags=["Tasks"])

# ================================
# SECURITY: Input Sanitization Functions
# ================================

def sanitize_text_input(text: str) -> str:
    """Sanitize text input to prevent XSS and injection attacks"""
    if not text:
        return ""
    
    # HTML escape to prevent XSS
    sanitized = html.escape(text.strip())
    
    # Remove potential script tags and dangerous patterns
    dangerous_patterns = [
        r'<script.*?>.*?</script>',
        r'javascript:',
        r'onclick=',
        r'onerror=',
        r'onload=',
        r'eval\(',
        r'alert\(',
    ]
    
    for pattern in dangerous_patterns:
        sanitized = re.sub(pattern, '', sanitized, flags=re.IGNORECASE)
    
    return sanitized

def validate_and_sanitize_task_input(task: TaskCreate) -> TaskCreate:
    """Validate and sanitize all task input fields"""
    # Sanitize text fields
    task.title = sanitize_text_input(task.title)
    task.description = sanitize_text_input(task.description)
    task.skill_offered = sanitize_text_input(task.skill_offered)
    task.skill_wanted = sanitize_text_input(task.skill_wanted)
    task.exchange_duration = sanitize_text_input(task.exchange_duration)
    
    if task.location:
        task.location = sanitize_text_input(task.location)
    if task.time:
        task.time = sanitize_text_input(task.time)
    
    # Sanitize tags
    task.tags = [sanitize_text_input(tag) for tag in task.tags if tag and tag.strip()]
    
    return task

# ================================
# SEARCH UTILITY CLASSES AND FUNCTIONS
# ================================

# Common stop words to filter out from search
STOP_WORDS = {
    'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'for', 'from', 'has', 'he', 'in', 
    'is', 'it', 'its', 'of', 'on', 'that', 'the', 'to', 'was', 'will', 'with', 'would',
    'i', 'me', 'my', 'we', 'our', 'you', 'your', 'they', 'them', 'their', 'this', 'that'
}

# Common search term synonyms for better matching
SEARCH_SYNONYMS = {
    'help': ['assist', 'support', 'aid'],
    'fix': ['repair', 'solve', 'resolve'],
    'clean': ['tidy', 'organize', 'neat'],
    'move': ['transport', 'relocate', 'shift'],
    'teach': ['tutor', 'instruct', 'educate'],
    'design': ['create', 'build', 'make'],
    'write': ['compose', 'draft', 'author'],
    'cook': ['prepare', 'make', 'chef'],
}

class SearchTextProcessor:
    """Handles text processing for search functionality"""
    
    @staticmethod
    def normalize_text(text: str) -> str:
        """Normalize text for consistent searching"""
        if not text:
            return ""
        
        # Convert to lowercase and remove extra whitespace
        normalized = re.sub(r'\s+', ' ', text.lower().strip())
        
        # Remove special characters but keep alphanumeric and spaces
        normalized = re.sub(r'[^\w\s]', ' ', normalized)
        
        # Remove extra spaces again
        normalized = re.sub(r'\s+', ' ', normalized).strip()
        
        return normalized
    
    @staticmethod
    def extract_keywords(text: str, min_length: int = 2) -> List[str]:
        """Extract meaningful keywords from text"""
        normalized = SearchTextProcessor.normalize_text(text)
        words = normalized.split()
        
        # Filter out stop words and short words
        keywords = [
            word for word in words 
            if len(word) >= min_length and word not in STOP_WORDS
        ]
        
        return list(set(keywords))  # Remove duplicates
    
    @staticmethod
    def expand_query_with_synonyms(query: str) -> List[str]:
        """Expand search query with synonyms"""
        keywords = SearchTextProcessor.extract_keywords(query)
        expanded_terms = set(keywords)
        
        for keyword in keywords:
            if keyword in SEARCH_SYNONYMS:
                expanded_terms.update(SEARCH_SYNONYMS[keyword])
        
        return list(expanded_terms)
    
    @staticmethod
    def calculate_text_similarity(text1: str, text2: str) -> float:
        """Calculate similarity between two texts (0.0 to 1.0)"""
        if not text1 or not text2:
            return 0.0
        
        norm1 = SearchTextProcessor.normalize_text(text1)
        norm2 = SearchTextProcessor.normalize_text(text2)
        
        return SequenceMatcher(None, norm1, norm2).ratio()

class TaskSearchEngine:
    """Core search engine for tasks"""
    
    def __init__(self):
        self.search_analytics = []
    
    def calculate_relevance_score(
        self, 
        task: Dict[str, Any], 
        query_terms: List[str], 
        original_query: str
    ) -> float:
        """Calculate relevance score for a task against search terms"""
        if not query_terms:
            return 1.0  # No query means all tasks are equally relevant
        
        score = 0.0
        
        # Title matching (highest weight)
        title_text = SearchTextProcessor.normalize_text(task.get('title', ''))
        title_keywords = SearchTextProcessor.extract_keywords(title_text)
        
        for term in query_terms:
            # Exact match in title
            if term in title_text:
                score += 10.0
            # Keyword match in title
            elif any(term in keyword for keyword in title_keywords):
                score += 7.0
            # Fuzzy match in title
            elif any(SearchTextProcessor.calculate_text_similarity(term, keyword) > 0.8 for keyword in title_keywords):
                score += 5.0
        
        # Description matching (medium weight)
        description_text = SearchTextProcessor.normalize_text(task.get('description', ''))
        description_keywords = SearchTextProcessor.extract_keywords(description_text)
        
        for term in query_terms:
            # Exact match in description
            if term in description_text:
                score += 3.0
            # Keyword match in description
            elif any(term in keyword for keyword in description_keywords):
                score += 2.0
        
        # Tags matching (high weight for exact matches)
        tags = [SearchTextProcessor.normalize_text(tag) for tag in task.get('tags', [])]
        
        for term in query_terms:
            for tag in tags:
                if term == tag:
                    score += 8.0  # Exact tag match
                elif term in tag:
                    score += 5.0  # Partial tag match
                elif SearchTextProcessor.calculate_text_similarity(term, tag) > 0.8:
                    score += 3.0  # Fuzzy tag match
        
        # Location matching (if query contains location terms)
        if task.get('location'):
            location_text = SearchTextProcessor.normalize_text(task['location'])
            for term in query_terms:
                if term in location_text:
                    score += 2.0
        
        # Boost score for newer tasks (recency factor)
        try:
            task_date = datetime.fromisoformat(task.get('timestamp', ''))
            days_old = (datetime.utcnow() - task_date).days
            recency_boost = max(0, 1.0 - (days_old / 30))  # Boost decreases over 30 days
            score += recency_boost
        except:
            pass  # If timestamp parsing fails, skip recency boost
        
        return score
    
    def apply_filters(self, tasks: List[Dict], filters: Dict[str, Any]) -> List[Dict]:
        """Apply search filters to task list"""
        filtered_tasks = tasks
        
        # Filter by tags
        if filters.get('tags'):
            filter_tags = [SearchTextProcessor.normalize_text(tag) for tag in filters['tags']]
            filtered_tasks = [
                task for task in filtered_tasks
                if any(
                    any(filter_tag in SearchTextProcessor.normalize_text(task_tag) for task_tag in task.get('tags', []))
                    for filter_tag in filter_tags
                )
            ]
        
        # Filter by location
        if filters.get('location'):
            location_filter = SearchTextProcessor.normalize_text(filters['location'])
            filtered_tasks = [
                task for task in filtered_tasks
                if task.get('location') and location_filter in SearchTextProcessor.normalize_text(task['location'])
            ]
        
        # Filter by date range
        if filters.get('date_from') or filters.get('date_to'):
            date_filtered = []
            for task in filtered_tasks:
                try:
                    task_date = datetime.fromisoformat(task.get('timestamp', ''))
                    
                    if filters.get('date_from'):
                        from_date = datetime.fromisoformat(filters['date_from'])
                        if task_date < from_date:
                            continue
                    
                    if filters.get('date_to'):
                        to_date = datetime.fromisoformat(filters['date_to'])
                        if task_date > to_date:
                            continue
                    
                    date_filtered.append(task)
                except:
                    # If date parsing fails, include the task
                    date_filtered.append(task)
            
            filtered_tasks = date_filtered
        
        # Filter by has_time
        if filters.get('has_time') is not None:
            if filters['has_time']:
                filtered_tasks = [task for task in filtered_tasks if task.get('time')]
            else:
                filtered_tasks = [task for task in filtered_tasks if not task.get('time')]
        
        return filtered_tasks
    
    def sort_results(self, tasks: List[Dict], sort_by: str) -> List[Dict]:
        """Sort search results based on specified criteria"""
        if sort_by == "relevance":
            # Results should already be sorted by relevance score
            return tasks
        elif sort_by == "date_desc":
            return sorted(tasks, key=lambda x: x.get('timestamp', ''), reverse=True)
        elif sort_by == "date_asc":
            return sorted(tasks, key=lambda x: x.get('timestamp', ''))
        elif sort_by == "title_asc":
            return sorted(tasks, key=lambda x: x.get('title', '').lower())
        elif sort_by == "title_desc":
            return sorted(tasks, key=lambda x: x.get('title', '').lower(), reverse=True)
        else:
            return tasks
    
    def generate_search_suggestions(
        self, 
        query: str, 
        result_count: int, 
        all_tasks: List[Dict]
    ) -> List[Dict[str, str]]:
        """Generate search suggestions for zero or low results"""
        suggestions = []
        
        if result_count == 0:
            # Extract popular tags from all tasks
            tag_counter = Counter()
            for task in all_tasks:
                for tag in task.get('tags', []):
                    tag_counter[SearchTextProcessor.normalize_text(tag)] += 1
            
            # Suggest popular tags
            popular_tags = [tag for tag, count in tag_counter.most_common(5)]
            for tag in popular_tags[:3]:
                suggestions.append({
                    "type": "popular",
                    "suggestion": tag,
                    "reason": f"Popular tag in {tag_counter[tag]} tasks"
                })
            
            # Suggest broader terms if query is very specific
            if len(query.split()) > 2:
                broader_query = ' '.join(query.split()[:2])
                suggestions.append({
                    "type": "alternative",
                    "suggestion": broader_query,
                    "reason": "Try a broader search"
                })
            
            # Suggest synonyms
            query_keywords = SearchTextProcessor.extract_keywords(query)
            for keyword in query_keywords[:2]:
                if keyword in SEARCH_SYNONYMS:
                    for synonym in SEARCH_SYNONYMS[keyword][:1]:
                        suggestions.append({
                            "type": "alternative",
                            "suggestion": query.replace(keyword, synonym),
                            "reason": f"Alternative term for '{keyword}'"
                        })
        
        return suggestions
    
    def extract_facets(self, tasks: List[Dict]) -> List[Dict[str, Any]]:
        """Extract facets for filtering UI"""
        facets = []
        
        # Tags facet
        tag_counter = Counter()
        for task in tasks:
            for tag in task.get('tags', []):
                tag_counter[tag] += 1
        
        if tag_counter:
            facets.append({
                "name": "tags",
                "values": [
                    {"value": tag, "count": count, "label": tag.title()}
                    for tag, count in tag_counter.most_common(10)
                ]
            })
        
        # Location facet
        location_counter = Counter()
        for task in tasks:
            if task.get('location'):
                location_counter[task['location']] += 1
        
        if location_counter:
            facets.append({
                "name": "location",
                "values": [
                    {"value": loc, "count": count, "label": loc}
                    for loc, count in location_counter.most_common(10)
                ]
            })
        
        # Has time facet
        has_time_count = sum(1 for task in tasks if task.get('time'))
        no_time_count = len(tasks) - has_time_count
        
        if has_time_count > 0 or no_time_count > 0:
            facets.append({
                "name": "has_time",
                "values": [
                    {"value": True, "count": has_time_count, "label": "Has specific time"},
                    {"value": False, "count": no_time_count, "label": "No specific time"}
                ]
            })
        
        return facets
    
    def log_search_analytics(
        self, 
        user_id: Optional[str], 
        query: Optional[str], 
        filters: Dict[str, Any], 
        result_count: int, 
        search_time_ms: int
    ) -> str:
        """Log search analytics for monitoring and optimization"""
        search_id = str(uuid.uuid4())
        
        analytics_entry = {
            "search_id": search_id,
            "user_id": user_id,
            "query": query,
            "filters_applied": filters,
            "results_count": result_count,
            "search_time_ms": search_time_ms,
            "timestamp": datetime.utcnow().isoformat(),
            "zero_results": result_count == 0
        }
        
        self.search_analytics.append(analytics_entry)
        
        # Log zero results for monitoring
        if result_count == 0:
            logger.warning(f"Zero results search: query='{query}', filters={filters}, user={user_id}")
        
        return search_id

# Global search engine instance
search_engine = TaskSearchEngine()

def extract_date_from_query(query: str) -> Optional[Dict[str, str]]:
    """Extract date information from natural language query"""
    if not query:
        return None
    
    normalized_query = query.lower()
    today = datetime.utcnow()
    
    # Check for relative dates
    if 'today' in normalized_query:
        return {"date_from": today.isoformat()}
    elif 'yesterday' in normalized_query:
        yesterday = today - timedelta(days=1)
        return {"date_from": yesterday.isoformat(), "date_to": yesterday.isoformat()}
    elif 'this week' in normalized_query:
        week_start = today - timedelta(days=today.weekday())
        return {"date_from": week_start.isoformat()}
    elif 'last week' in normalized_query:
        week_start = today - timedelta(days=today.weekday() + 7)
        week_end = week_start + timedelta(days=6)
        return {"date_from": week_start.isoformat(), "date_to": week_end.isoformat()}
    
    return None

# ================================
# OPTIMIZED HELPER FUNCTIONS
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
    """Enhanced user validation with specific error messages"""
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
                detail=f"User with ID '{user_id}' does not exist in the system. Please check the user ID or create an account first."
            )
        
        user_data = response["Item"]
        
        # Check if user is active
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

def get_task_by_composite_key(task_id: str, status: str) -> Optional[Dict]:
    """Get task using composite key (task_id + status) with enhanced error handling"""
    if not task_id or not task_id.strip():
        return None
        
    if not status or status not in ["open", "accepted", "pending_completion", "completed"]:
        return None
        
    try:
        response = task_table.get_item(
            Key={
                "task_id": task_id.strip(),
                "status": status
            }
        )
        
        item = response.get("Item")
        if item and not item.get("deleted", False):
            return item
        return None
        
    except ClientError as e:
        error_code = e.response['Error']['Code']
        logger.error(f"DynamoDB error getting task {task_id} with status {status}: {error_code}")
        return None
    except Exception as e:
        logger.error(f"Unexpected error getting task {task_id} with status {status}: {str(e)}")
        return None

def get_latest_task_status(task_id: str) -> Optional[Dict]:
    """Get the most recent non-deleted status of a task"""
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

def get_full_task_history(task_id: str) -> List[Dict]:
    """Get all non-deleted status entries for a task to build complete history"""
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
    Return the most recent snapshot of the task from its history
    """
    if not task_history:
        return {}

    # Sort by timestamp descending and return the most recent entry
    latest = sorted(task_history, key=lambda x: x["timestamp"], reverse=True)[0]
    
    # Ensure optional fields are at least present
    latest.setdefault("accepted_by", None)
    latest.setdefault("accepted_at", None)
    latest.setdefault("completed_by", None)
    latest.setdefault("completed_at", None)

    # Ensure all required fields are preserved even if not in latest
    for item in task_history:
        for field in ["posted_by", "doer", "accepted_by", "accepted_at", "completed_by", "completed_at"]:
            if field not in latest and field in item:
                latest[field] = item[field]

    return latest

def update_task_status(task_id: str, old_status: str, new_status: str, additional_data: Dict = None) -> Dict:
    """
    OPTIMIZED: Update task status while preserving all historical data
    """
    try:
        current_time = datetime.utcnow().isoformat()
        
        # Get complete task history to preserve all data
        task_history = get_full_task_history(task_id)
        
        if not task_history:
            raise HTTPException(
                status_code=404,
                detail="Task not found or has been deleted"
            )
        
        # Build complete task data from history
        complete_task_data = build_complete_task_data(task_history)
        
        # Create new status entry with all preserved data
        new_item = {
            "task_id": task_id,
            "status": new_status,
            "title": complete_task_data["title"],
            "description": complete_task_data["description"],
            "tags": complete_task_data["tags"],
            "location": complete_task_data.get("location"),
            "time": complete_task_data.get("time"),
            "timestamp": complete_task_data["timestamp"],  # Keep original timestamp
            "posted_by": complete_task_data["posted_by"],
            "accepted_by": complete_task_data.get("accepted_by"),
            "accepted_at": complete_task_data.get("accepted_at"),
            "completed_by": complete_task_data.get("completed_by"),
            "completed_at": complete_task_data.get("completed_at"),
            "updated_at": current_time,
            "version": complete_task_data.get("version", 1) + 1
        }
        
        # Apply additional data if provided
        if additional_data:
            new_item.update({k: v for k, v in additional_data.items() if v is not None})  # Only overwrite with meaningful values
        
        # THEN fill any missing fields UPDATE UPDATE UPDATE2
        for key in ["posted_by", "accepted_by", "accepted_at", "completed_by", "completed_at", "doer"]:
            if key not in new_item or new_item[key] is None:
                new_item[key] = complete_task_data.get(key)

        # Put new item
        task_table.put_item(Item=new_item)
        logger.info(f"Created new task status entry: {task_id} -> {new_status}")
        
        return new_item
        
    except HTTPException:
        raise
    except ClientError as e:
        error_code = e.response['Error']['Code']
        logger.error(f"DynamoDB error updating task status: {error_code}")
        raise HTTPException(
            status_code=500, 
            detail="Database error occurred while updating task. Please try again."
        )
    except Exception as e:
        logger.error(f"Unexpected error updating task status: {str(e)}")
        raise HTTPException(
            status_code=500, 
            detail="An unexpected error occurred while updating the task. Please try again later."
        )

def validate_task_title_uniqueness(title: str, exclude_task_id: Optional[str] = None) -> None:
    """Validate that a task title is unique among open tasks"""
    try:
        filter_expr = (
            Attr('title').eq(title.strip()) & 
            Attr('deleted').not_exists() &
            Attr('status').eq('open')
        )
        
        if exclude_task_id:
            filter_expr = filter_expr & Attr('task_id').ne(exclude_task_id)
        
        existing_tasks = task_table.scan(
            FilterExpression=filter_expr,
            Limit=1
        )
        
        if existing_tasks.get('Items'):
            raise HTTPException(
                status_code=409, 
                detail=f"A task with the title '{title}' already exists. Please choose a unique title."
            )
            
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error checking title uniqueness: {str(e)}")
        raise HTTPException(
            status_code=500,
            detail="Unable to verify task title uniqueness. Please try again."
        )

async def validate_user_has_minimum_points(user_id: str, min_points: int):
    user_data = user_table.get_item(Key={"id": user_id}).get("Item")
    if not user_data:
        raise HTTPException(status_code=404, detail="User not found.")
    
    current_points = user_data.get("points", 0)
    if current_points < min_points:
        raise HTTPException(
            status_code=403,
            detail=f"You need at least {min_points} points. You currently have {current_points}."
        )
    return current_points

async def enrich_tasks_with_poster_details(tasks: List[Dict]) -> List[Dict]:
    """Enrich tasks with poster and accepter details for better frontend display"""
    if not tasks:
        logger.info("No tasks to enrich")
        return []
    
    logger.info(f"Enriching {len(tasks)} tasks with user details")
    enriched_tasks = []
    
    # Get unique user IDs (posters and accepters)
    user_ids = set()
    for task in tasks:
        if task.get("posted_by"):
            user_ids.add(task["posted_by"])
        if task.get("accepted_by"):
            user_ids.add(task["accepted_by"])
    
    logger.info(f"Found {len(user_ids)} unique user IDs: {user_ids}")
    
    # Batch fetch user details
    user_details_cache = {}
    for user_id in user_ids:
        try:
            logger.info(f"Fetching user data for user_id: {user_id}")
            response = user_table.get_item(Key={"id": user_id})
            user_data = response.get("Item")
            if user_data:
                user_details_cache[user_id] = {
                    "user_id": user_id,
                    "full_name": user_data.get("full_name", "Unknown User"),
                    "email": user_data.get("email", "No email"),
                    "program": user_data.get("program", "Computer Science"),
                    "year": user_data.get("year_level", "3rd Year")
                }
                logger.info(f"Successfully cached user details for {user_id}: {user_details_cache[user_id]}")
            else:
                logger.warning(f"No user data found for user_id: {user_id}")
        except Exception as e:
            logger.error(f"Failed to fetch user details for user {user_id}: {str(e)}")
            user_details_cache[user_id] = {
                "user_id": user_id,
                "full_name": "Unknown User", 
                "email": "No email",
                "program": "Computer Science",
                "year": "3rd Year"
            }
    
    # Enrich tasks with user details
    for task in tasks:
        enriched_task = task.copy()
        
        # Add poster details
        poster_id = task.get("posted_by")
        if poster_id and poster_id in user_details_cache:
            enriched_task["poster_details"] = user_details_cache[poster_id]
            logger.info(f"Added poster details to task {task.get('task_id')}: {enriched_task['poster_details']}")
        
        # Add accepter details
        accepter_id = task.get("accepted_by")
        if accepter_id and accepter_id in user_details_cache:
            enriched_task["accepter_details"] = user_details_cache[accepter_id]
            logger.info(f"Added accepter details to task {task.get('task_id')}: {enriched_task['accepter_details']}")
        
        enriched_tasks.append(enriched_task)
    
    logger.info(f"Enrichment complete. Returning {len(enriched_tasks)} tasks")
    return enriched_tasks

# ================================
# NEW: SEARCH FUNCTIONALITY
# ================================

def get_all_open_tasks_for_search(user_id: str) -> List[Dict]:
    """Get all open tasks (excluding user's own) for search processing"""
    try:
        filter_expr = (
            Attr('status').eq('open') &
            Attr('posted_by').ne(user_id) &
            Attr('deleted').not_exists()
        )
        
        response = task_table.scan(FilterExpression=filter_expr)
        tasks = response.get("Items", [])
        
        # Handle pagination if there are many tasks
        while "LastEvaluatedKey" in response:
            response = task_table.scan(
                FilterExpression=filter_expr,
                ExclusiveStartKey=response["LastEvaluatedKey"]
            )
            tasks.extend(response.get("Items", []))
        
        # Group by task_id and get latest version of each task
        task_groups = defaultdict(list)
        for task in tasks:
            task_groups[task["task_id"]].append(task)
        
        # Get the most recent version of each task
        latest_tasks = []
        for task_id, versions in task_groups.items():
            latest = sorted(versions, key=lambda x: x.get("timestamp", ""), reverse=True)[0]
            # Ensure it's still open status
            if latest.get("status") == "open":
                latest_tasks.append(latest)
        
        return latest_tasks
        
    except Exception as e:
        logger.error(f"Error getting tasks for search: {str(e)}")
        return []

@router.post("/search", response_model=SearchResponse)
async def search_tasks(
    search_request: SearchRequest,
    user_id: str = Depends(get_current_user_id)
):
    """
    Advanced search functionality for open tasks with comprehensive features:
    - Full-text search across title, description, and tags
    - Advanced filtering by tags, location, date, and time
    - Relevance-based sorting with multiple sort options
    - Search suggestions for zero results
    - Faceted search for better UI/UX
    - Search analytics and performance monitoring
    """
    
    # Validate user exists
    await validate_user_exists(user_id, "search tasks")
    
    search_start_time = time.time()
    
    try:
        # Get all searchable tasks
        all_tasks = get_all_open_tasks_for_search(user_id)
        
        # Process search query
        query = search_request.query
        expanded_query_terms = []
        
        if query:
            # Normalize and expand query with synonyms
            expanded_query_terms = SearchTextProcessor.expand_query_with_synonyms(query.strip())
            
            # Extract potential date filters from natural language
            date_filters = extract_date_from_query(query)
            if date_filters and search_request.filters:
                # Merge with existing filters
                search_request.filters.date_from = search_request.filters.date_from or date_filters.get("date_from")
                search_request.filters.date_to = search_request.filters.date_to or date_filters.get("date_to")
            elif date_filters and not search_request.filters:
                # Create filters from date extraction
                search_request.filters = SearchFilters(**date_filters)
        
        # Apply filters first
        filtered_tasks = all_tasks
        applied_filters = {}
        
        if search_request.filters:
            filters_dict = search_request.filters.model_dump(exclude_none=True)
            if filters_dict:
                filtered_tasks = search_engine.apply_filters(filtered_tasks, filters_dict)
                applied_filters = filters_dict
        
        # Apply text search and calculate relevance scores
        if query and expanded_query_terms:
            scored_tasks = []
            for task in filtered_tasks:
                score = search_engine.calculate_relevance_score(task, expanded_query_terms, query)
                if score > 0:  # Only include tasks with some relevance
                    task_copy = task.copy()
                    task_copy['_relevance_score'] = score
                    scored_tasks.append(task_copy)
            
            # Sort by relevance score (highest first)
            filtered_tasks = sorted(scored_tasks, key=lambda x: x['_relevance_score'], reverse=True)
        
        # Apply sorting
        if search_request.sort_by != "relevance" or not query:
            filtered_tasks = search_engine.sort_results(filtered_tasks, search_request.sort_by)
        
        # Generate search metadata
        search_end_time = time.time()
        search_time_ms = int((search_end_time - search_start_time) * 1000)
        
        total_results = len(filtered_tasks)
        
        # Apply pagination
        limit = search_request.limit
        start_index = 0
        
        if search_request.page_token:
            try:
                pagination_data = decode_pagination_token(search_request.page_token)
                start_index = pagination_data.get("offset", 0)
            except:
                pass  # Invalid token, start from beginning
        
        end_index = start_index + limit
        paginated_tasks = filtered_tasks[start_index:end_index]
        
        # Generate next page token
        next_page_token = None
        has_more = end_index < total_results
        if has_more:
            next_page_token = encode_pagination_token({"offset": end_index})
        
        # Clean up tasks (remove internal fields) and enrich with poster details
        clean_tasks = []
        for task in paginated_tasks:
            clean_task = {k: v for k, v in task.items() if not k.startswith('_')}
            clean_tasks.append(clean_task)
        
        # Enrich with poster details
        enriched_clean_tasks = await enrich_tasks_with_poster_details(clean_tasks)
        
        # Generate search suggestions for zero or low results
        suggestions = []
        if search_request.include_suggestions and (total_results == 0 or (query and total_results < 3)):
            suggestions = search_engine.generate_search_suggestions(
                query or "", total_results, all_tasks
            )
        
        # Generate facets for filtering UI
        facets = []
        if len(filtered_tasks) > 0:
            facets = search_engine.extract_facets(filtered_tasks)
        
        # Log search analytics
        search_engine.log_search_analytics(
            user_id=user_id,
            query=query,
            filters=applied_filters,
            result_count=total_results,
            search_time_ms=search_time_ms
        )
        
        # Create response metadata
        metadata = SearchMetadata(
            total_results=total_results,
            search_time_ms=search_time_ms,
            query_processed=f"Expanded '{query}' to: {', '.join(expanded_query_terms)}" if query and expanded_query_terms else None,
            applied_filters=applied_filters
        )
        
        # Generate human-readable message
        if total_results == 0:
            message = f"No tasks found matching your search" + (f" for '{query}'" if query else "")
            if applied_filters:
                message += " with the applied filters"
        elif query:
            message = f"Found {total_results} tasks matching '{query}'"
        else:
            message = f"Found {total_results} available tasks"
        
        if len(paginated_tasks) < total_results:
            message += f" (showing {len(paginated_tasks)})"
        
        logger.info(f"Search completed: user={user_id}, query='{query}', results={total_results}, time={search_time_ms}ms")
        
        # Create TaskOut objects with proper user details handling
        task_out_list = []
        for task in enriched_clean_tasks:
            task_out_data = {k: v for k, v in task.items() if k not in ['poster_details', 'accepter_details']}
            
            # Handle poster details separately to ensure proper model instantiation
            if 'poster_details' in task and task['poster_details']:
                task_out_data['poster_details'] = PosterDetails(**task['poster_details'])
            
            # Handle accepter details separately to ensure proper model instantiation
            if 'accepter_details' in task and task['accepter_details']:
                task_out_data['accepter_details'] = AccepterDetails(**task['accepter_details'])
            
            task_out_list.append(TaskOut(**task_out_data))

        return SearchResponse(
            tasks=task_out_list,
            metadata=metadata,
            suggestions=[SearchSuggestion(**s) for s in suggestions] if suggestions else None,
            facets=[SearchFacet(**f) for f in facets] if facets else None,
            next_page_token=next_page_token,
            has_more=has_more,
            message=message
        )
        
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Unexpected error in task search: {str(e)}")
        raise HTTPException(
            status_code=500,
            detail="An error occurred while searching tasks. Please try again."
        )

@router.get("/search/suggestions", response_model=Dict[str, List[str]])
async def get_search_suggestions(
    query: str = Query("", description="Partial query for autocomplete"),
    user_id: str = Depends(get_current_user_id)
):
    """
    Get search suggestions for autocomplete functionality
    Returns popular tags and search terms based on current tasks
    """
    await validate_user_exists(user_id, "get search suggestions")
    
    try:
        # Get all available tasks for suggestion generation
        all_tasks = get_all_open_tasks_for_search(user_id)
        
        suggestions = {
            "tags": [],
            "locations": [],
            "terms": []
        }
        
        # Extract popular tags
        tag_counter = defaultdict(int)
        location_counter = defaultdict(int)
        term_counter = defaultdict(int)
        
        for task in all_tasks:
            # Count tags
            for tag in task.get('tags', []):
                normalized_tag = SearchTextProcessor.normalize_text(tag)
                if not query or query.lower() in normalized_tag:
                    tag_counter[tag] += 1
            
            # Count locations
            if task.get('location'):
                location = task['location']
                normalized_location = SearchTextProcessor.normalize_text(location)
                if not query or query.lower() in normalized_location:
                    location_counter[location] += 1
            
            # Extract terms from titles
            title_keywords = SearchTextProcessor.extract_keywords(task.get('title', ''))
            for keyword in title_keywords:
                if not query or query.lower() in keyword:
                    term_counter[keyword] += 1
        
        # Sort and limit suggestions
        suggestions["tags"] = [tag for tag, count in sorted(tag_counter.items(), key=lambda x: x[1], reverse=True)[:10]]
        suggestions["locations"] = [loc for loc, count in sorted(location_counter.items(), key=lambda x: x[1], reverse=True)[:10]]
        suggestions["terms"] = [term for term, count in sorted(term_counter.items(), key=lambda x: x[1], reverse=True)[:10]]
        
        return suggestions
        
    except Exception as e:
        logger.error(f"Error getting search suggestions: {str(e)}")
        raise HTTPException(
            status_code=500,
            detail="Unable to get search suggestions. Please try again."
        )

@router.get("/search/analytics", response_model=Dict[str, Any])
async def get_search_analytics(
    user_id: str = Depends(get_current_user_id),
    days: int = Query(7, ge=1, le=30, description="Number of days to include in analytics")
):
    """
    Get search analytics for monitoring and optimization
    (Admin/monitoring endpoint - in production, add proper authorization)
    """
    await validate_user_exists(user_id, "view search analytics")
    
    try:
        # Filter analytics by date range
        cutoff_date = datetime.utcnow() - timedelta(days=days)
        recent_analytics = []
        
        for entry in search_engine.search_analytics:
            try:
                entry_date = datetime.fromisoformat(entry["timestamp"])
                if entry_date >= cutoff_date:
                    recent_analytics.append(entry)
            except:
                continue
        
        # Calculate analytics
        total_searches = len(recent_analytics)
        zero_result_searches = sum(1 for entry in recent_analytics if entry["zero_results"])
        avg_search_time = sum(entry["search_time_ms"] for entry in recent_analytics) / max(total_searches, 1)
        
        # Popular queries
        query_counter = defaultdict(int)
        for entry in recent_analytics:
            if entry["query"]:
                query_counter[entry["query"]] += 1
        
        popular_queries = [
            {"query": query, "count": count}
            for query, count in sorted(query_counter.items(), key=lambda x: x[1], reverse=True)[:10]
        ]
        
        # Zero result queries for improvement
        zero_result_queries = [
            entry["query"] for entry in recent_analytics 
            if entry["zero_results"] and entry["query"]
        ]
        
        return {
            "period_days": days,
            "total_searches": total_searches,
            "zero_result_count": zero_result_searches,
            "zero_result_rate": zero_result_searches / max(total_searches, 1),
            "average_search_time_ms": int(avg_search_time),
            "popular_queries": popular_queries,
            "zero_result_queries": list(set(zero_result_queries))[:10],
            "generated_at": datetime.utcnow().isoformat()
        }
        
    except Exception as e:
        logger.error(f"Error getting search analytics: {str(e)}")
        raise HTTPException(
            status_code=500,
            detail="Unable to retrieve search analytics. Please try again."
        )

# ================================
# EXISTING API ENDPOINTS (UNCHANGED)
# ================================

@router.post("/", response_model=TaskCreationResponse)
async def create_task(task: TaskCreate, user_id: str = Depends(get_current_user_id)):
    """Create a new task with comprehensive validation and security measures"""

    # SECURITY: Sanitize all input to prevent XSS and injection attacks
    task = validate_and_sanitize_task_input(task)

    # Enhanced input validation
    if not task.title or not task.title.strip():
        raise HTTPException(
            status_code=400,
            detail="Task title cannot be empty or contain only whitespace."
        )
    
    if not task.description or not task.description.strip():
        raise HTTPException(
            status_code=400,
            detail="Task description cannot be empty or contain only whitespace."
        )

    # Description quality validation
    description_words = task.description.strip().split()
    if len(description_words) < 5:
        raise HTTPException(
            status_code=400, 
            detail=f"Task description must contain at least 5 words. Current description has {len(description_words)} words. Please provide a more detailed explanation of what needs to be done."
        )

    # Tags validation
    if not task.tags or len(task.tags) == 0:
        raise HTTPException(
            status_code=400,
            detail="At least one tag is required to help others find your task."
        )
    
    # Validate individual tags
    for i, tag in enumerate(task.tags):
        if not tag or not tag.strip():
            raise HTTPException(
                status_code=400,
                detail=f"Tag #{i+1} cannot be empty. Please provide meaningful tags."
            )
        if len(tag.strip()) < 2:
            raise HTTPException(
                status_code=400,
                detail=f"Tag '{tag}' is too short. Tags must be at least 2 characters long."
            )

    # Time format validation
    if task.time:
        try:
            datetime.fromisoformat(task.time)
        except ValueError:
            raise HTTPException(
                status_code=400, 
                detail="Invalid time format. Please provide a valid timestamp in ISO8601 format (e.g., '2024-01-15T14:30:00')."
            )

    # Location validation
    if task.location and len(task.location.strip()) < 2:
        raise HTTPException(
            status_code=400,
            detail="Location must be at least 2 characters long if provided."
        )

    # MANDATORY Skill Exchange validation - ALL TASKS ARE SKILL EXCHANGES
    if not task.skill_offered or not task.skill_offered.strip():
        raise HTTPException(
            status_code=400,
            detail="Skill offered is required. Every post must offer a skill in exchange."
        )
    if not task.skill_wanted or not task.skill_wanted.strip():
        raise HTTPException(
            status_code=400,
            detail="Skill wanted is required. Please specify what skill you need to learn."
        )
    if task.skill_offered.strip().lower() == task.skill_wanted.strip().lower():
        raise HTTPException(
            status_code=400,
            detail="You cannot offer and request the same skill. Please choose different skills for exchange."
        )
    if not task.exchange_duration or not task.exchange_duration.strip():
        raise HTTPException(
            status_code=400,
            detail="Exchange duration is required. Please specify how much time you can commit to teaching and learning."
        )

    try:
        
        # Check title uniqueness
        validate_task_title_uniqueness(task.title)

        # 🧠 Check user points UPDATE UPDATE UPDATE2
        # ✅ Validate user has enough points before posting
        current_points = await validate_user_has_minimum_points(user_id, 5)

        # 💸 Deduct 5 points
        new_points = current_points - 5
        user_table.update_item(
            Key={"id": user_id},
            UpdateExpression="SET points = :new_points",
            ExpressionAttributeValues={":new_points": new_points}
        )
        logger.info(f"Deducted 5 points from user {user_id}. New balance: {new_points}")

        # Create task
        task_id = str(uuid.uuid4())
        current_time = datetime.utcnow().isoformat()
        
        task_item = {
            "task_id": task_id,
            "status": "open",
            "title": task.title.strip(),
            "description": task.description.strip(),
            "tags": [tag.strip() for tag in task.tags],
            "location": task.location.strip() if task.location else None,
            "time": task.time,
            "timestamp": current_time,
            "posted_by": user_id,
            "accepted_by": None,
            "accepted_at": None,
            "completed_at": None,
            "completed_by": None,
            "updated_at": current_time,
            "version": 1,
            # MANDATORY Skill Exchange Fields - ALL TASKS ARE SKILL EXCHANGES
            "task_type": "skill_exchange",  # Always skill exchange
            "skill_offered": task.skill_offered.strip(),
            "skill_wanted": task.skill_wanted.strip(),
            "exchange_duration": task.exchange_duration.strip()
        }
        
        task_table.put_item(Item=task_item)
        logger.info(f"Task created successfully: {task_id} by user {user_id}")
        
        return {
        "task": TaskOut(**task_item),
        "new_points": new_points #UPDATE UPDATE UPDATE2
        }
        
    except HTTPException:
        raise
    except ClientError as e:
        error_code = e.response['Error']['Code']
        logger.error(f"DynamoDB error creating task: {error_code}")
        raise HTTPException(
            status_code=500, 
            detail="Database error occurred while creating task. Please try again."
        )
    except Exception as e:
        logger.error(f"Unexpected error creating task: {str(e)}")
        raise HTTPException(
            status_code=500, 
            detail="An unexpected error occurred while creating the task. Please try again later."
        )

@router.get("/open", response_model=Dict[str, Any])
async def list_open_tasks(
    user_id: str = Depends(get_current_user_id),
    limit: int = Query(10, ge=1, le=100, description="Number of tasks to return (1-100)"),
    page_token: Optional[str] = Query(None, description="Token for pagination")
):
    """List open tasks excluding user's own tasks with enhanced validation"""

    await validate_user_exists(user_id, "view tasks")

    try:
        # ✅ Only exclude user's tasks and deleted ones
        filter_expr = (
            Attr('posted_by').ne(user_id) &
            Attr('deleted').not_exists()
        )

        scan_params = {
            "FilterExpression": filter_expr,
            "Limit": limit
        }

        if page_token:
            scan_params["ExclusiveStartKey"] = decode_pagination_token(page_token)

        response = task_table.scan(**scan_params)
        tasks = response.get("Items", [])

        # ✅ Group by task_id, pick latest, then filter open
        task_versions = defaultdict(list)
        for task in tasks:
            task_versions[task["task_id"]].append(task)

        complete_tasks = []
        for versions in task_versions.values():
            latest = sorted(versions, key=lambda x: x["timestamp"], reverse=True)[0]
            if latest.get("status", "").lower() == "open":
                complete_tasks.append(latest)

        # ENHANCEMENT: Enrich tasks with poster details
        enriched_tasks = await enrich_tasks_with_poster_details(complete_tasks)

        next_token = None
        if "LastEvaluatedKey" in response:
            next_token = encode_pagination_token(response["LastEvaluatedKey"])

        logger.info(f"Listed {len(enriched_tasks)} open tasks for user {user_id}")

        # Create TaskOut objects with proper user details handling
        task_out_list = []
        for task in enriched_tasks:
            task_out_data = {k: v for k, v in task.items() if k not in ['poster_details', 'accepter_details']}
            
            # Handle poster details separately to ensure proper model instantiation
            if 'poster_details' in task and task['poster_details']:
                task_out_data['poster_details'] = PosterDetails(**task['poster_details'])
            
            # Handle accepter details separately to ensure proper model instantiation
            if 'accepter_details' in task and task['accepter_details']:
                task_out_data['accepter_details'] = AccepterDetails(**task['accepter_details'])
            
            task_out_list.append(TaskOut(**task_out_data))

        return {
            "tasks": task_out_list,
            "count": len(enriched_tasks),
            "next_page_token": next_token,
            "has_more": next_token is not None,
            "message": f"Found {len(enriched_tasks)} available tasks" if enriched_tasks else "No available tasks found"
        }

    except HTTPException:
        raise
    except ClientError as e:
        logger.error(f"DynamoDB error listing open tasks: {e.response['Error']['Code']}")
        raise HTTPException(
            status_code=500,
            detail="Database error occurred while retrieving tasks. Please try again."
        )
    except Exception as e:
        logger.error(f"Unexpected error: {str(e)}")
        raise HTTPException(
            status_code=500,
            detail="An unexpected error occurred while retrieving tasks. Please try again later."
        )

@router.get("/debug/count")
async def debug_task_count():
    """Debug endpoint to check total task count in database"""
    try:
        response = task_table.scan()
        all_tasks = response.get("Items", [])
        
        status_counts = {}
        for task in all_tasks:
            status = task.get("status", "unknown")
            status_counts[status] = status_counts.get(status, 0) + 1
        
        return {
            "total_tasks": len(all_tasks),
            "status_breakdown": status_counts,
            "sample_tasks": all_tasks[:2] if all_tasks else [],
            "timestamp": datetime.now().isoformat()
        }
    except Exception as e:
        return {
            "error": str(e),
            "error_type": type(e).__name__,
            "total_tasks": "error"
        }

@router.post("/debug/add-sample-tasks")
async def add_sample_tasks():
    """Add sample tasks for testing - no auth required"""
    try:
        sample_tasks = [
            {
                "task_id": f"sample-task-{uuid.uuid4()}",
                "title": "Learn Python Programming",
                "description": "I need help understanding Python basics, particularly loops and functions. Can teach HTML/CSS in return.",
                "posted_by": "test-user-001",
                "tags": ["python", "programming", "beginner"],
                "location": "PUP Manila",
                "time": "Weekends preferred",
                "timestamp": datetime.now().isoformat(),
                "status": "open",
                "task_type": "skill_exchange",
                "skill_offered": "HTML/CSS",
                "skill_wanted": "Python Programming",
                "exchange_duration": "2-3 hours per session"
            },
            {
                "task_id": f"sample-task-{uuid.uuid4()}",
                "title": "JavaScript Tutoring Exchange",
                "description": "Looking for someone to help with advanced JavaScript concepts. I can teach graphic design using Photoshop.",
                "posted_by": "test-user-002", 
                "tags": ["javascript", "web-development", "tutoring"],
                "location": "Online",
                "time": "Evenings after 6 PM",
                "timestamp": datetime.now().isoformat(),
                "status": "open",
                "task_type": "skill_exchange",
                "skill_offered": "Graphic Design",
                "skill_wanted": "JavaScript",
                "exchange_duration": "1 hour sessions"
            },
            {
                "task_id": f"sample-task-{uuid.uuid4()}",
                "title": "Math Tutoring for Programming",
                "description": "Need help with calculus and statistics for data science. Can teach database design and SQL in exchange.",
                "posted_by": "test-user-003",
                "tags": ["mathematics", "data-science", "tutoring"],
                "location": "PUP Quezon City",
                "time": "Flexible schedule",
                "timestamp": datetime.now().isoformat(),
                "status": "open",
                "task_type": "skill_exchange", 
                "skill_offered": "Database Design",
                "skill_wanted": "Mathematics",
                "exchange_duration": "2 hours per week"
            }
        ]
        
        # Add tasks to database
        for task in sample_tasks:
            task_table.put_item(Item=task)
        
        return {
            "status": "success",
            "message": f"Added {len(sample_tasks)} sample tasks",
            "tasks_added": len(sample_tasks)
        }
        
    except Exception as e:
        return {
            "error": str(e),
            "error_type": type(e).__name__,
            "status": "failed"
        }

@router.post("/{task_id}/accept", response_model=TaskOut)
async def accept_task(task_id: str, user_id: str = Depends(get_current_user_id)):
    """Accept an open task with comprehensive validation"""
    
    # Input validation
    if not task_id or not task_id.strip():
        raise HTTPException(
            status_code=400,
            detail="Task ID cannot be empty."
        )
    
    # Validate user exists and can accept tasks
    await validate_user_exists(user_id, "accept tasks")

    try:
        # Get current open task
        task = get_task_by_composite_key(task_id.strip(), "open")
        
        if not task:
            # Check if task exists in any status
            latest_task = get_latest_task_status(task_id.strip())
            if not latest_task:
                raise HTTPException(
                    status_code=404, 
                    detail=f"Task with ID '{task_id}' does not exist."
                )
            else:
                status = latest_task.get("status")
                if status == "accepted":
                    accepter = latest_task.get("accepted_by")
                    raise HTTPException(
                        status_code=409, 
                        detail=f"This task has already been accepted by another user{' (' + accepter + ')' if accepter else ''}."
                    )
                elif status == "completed":
                    raise HTTPException(
                        status_code=409, 
                        detail="This task has already been completed and cannot be accepted."
                    )
                else:
                    raise HTTPException(
                        status_code=404, 
                        detail="This task is no longer available for acceptance."
                    )
        
        # Validate business rules
        if task["posted_by"] == user_id:
            raise HTTPException(
                status_code=403, 
                detail="You cannot accept your own task. Please ask another user to help you with this task."
            )
        
        # Double-check if task is already accepted (race condition protection)
        accepted_task = get_task_by_composite_key(task_id.strip(), "accepted")
        if accepted_task:
            accepter = accepted_task.get("accepted_by")
            raise HTTPException(
                status_code=409, 
                detail=f"This task was just accepted by another user{' (' + accepter + ')' if accepter else ''}. Please try accepting a different task."
            )
        
        # Update task status to accepted
        current_time = datetime.utcnow().isoformat()
        acceptance_data = {
            "accepted_by": user_id,
            "accepted_at": current_time,
            "updated_at": current_time,  # Required for proper ordering
            "doer": user_id  # ✅ Add the doer field here
        }
        
        updated_task = update_task_status(task_id.strip(), "open", "accepted", acceptance_data)
        logger.info(f"Task {task_id} successfully accepted by user {user_id}")
        
        return TaskOut(**updated_task)
        
    except HTTPException:
        raise
    except ClientError as e:
        error_code = e.response['Error']['Code']
        logger.error(f"DynamoDB error accepting task {task_id}: {error_code}")
        raise HTTPException(
            status_code=500, 
            detail="Database error occurred while accepting task. Please try again."
        )
    except Exception as e:
        logger.error(f"Unexpected error accepting task {task_id}: {str(e)}")
        raise HTTPException(
            status_code=500, 
            detail="An unexpected error occurred while accepting the task. Please try again later."
        )

@router.get("/my/posted", response_model=Dict[str, Any])
async def get_my_posted_tasks(
    user_id: str = Depends(get_current_user_id),
    status: Optional[str] = Query(None, regex="^(open|accepted|completed)$", description="Filter by task status"),
    limit: int = Query(10, ge=1, le=100, description="Number of tasks to return (1-100)"),
    page_token: Optional[str] = Query(None, description="Token for pagination")
):
    """Get tasks posted by the current user with enhanced validation"""
    
    # Validate user exists
    await validate_user_exists(user_id, "view your posted tasks")
    
    try:
        # Build filter for user's posted tasks
        filter_conditions = [
            Attr('posted_by').eq(user_id),
            Attr('deleted').not_exists()
        ]
        
        if status:
            filter_conditions.append(Attr('status').eq(status))
        
        filter_expr = filter_conditions[0]
        for condition in filter_conditions[1:]:
            filter_expr = filter_expr & condition
        
        scan_params = {
            "FilterExpression": filter_expr,
            "Limit": limit
        }
        
        if page_token:
            scan_params["ExclusiveStartKey"] = decode_pagination_token(page_token)
        
        response = task_table.scan(**scan_params)
        tasks = response.get("Items", [])
        
        # Build complete task data for each task
        complete_tasks = []
        for task in tasks:
            task_history = get_full_task_history(task["task_id"])
            complete_task = build_complete_task_data(task_history) if task_history else task
            complete_tasks.append(complete_task)
        
        # Enrich with poster details
        enriched_tasks = await enrich_tasks_with_poster_details(complete_tasks)
        
        next_token = None
        if "LastEvaluatedKey" in response:
            next_token = encode_pagination_token(response["LastEvaluatedKey"])
        
        status_filter_msg = f" with status '{status}'" if status else ""
        logger.info(f"Retrieved {len(enriched_tasks)} posted tasks for user {user_id}{status_filter_msg}")
        
        # Create TaskOut objects with proper user details handling
        task_out_list = []
        for task in enriched_tasks:
            task_out_data = {k: v for k, v in task.items() if k not in ['poster_details', 'accepter_details']}
            
            # Handle poster details separately to ensure proper model instantiation
            if 'poster_details' in task and task['poster_details']:
                task_out_data['poster_details'] = PosterDetails(**task['poster_details'])
            
            # Handle accepter details separately to ensure proper model instantiation
            if 'accepter_details' in task and task['accepter_details']:
                task_out_data['accepter_details'] = AccepterDetails(**task['accepter_details'])
            
            task_out_list.append(TaskOut(**task_out_data))

        return {
            "tasks": task_out_list,
            "count": len(enriched_tasks),
            "next_page_token": next_token,
            "has_more": next_token is not None,
            "message": f"Found {len(enriched_tasks)} tasks you posted{status_filter_msg}" if enriched_tasks else f"No tasks found that you posted{status_filter_msg}"
        }
        
    except HTTPException:
        raise
    except ClientError as e:
        error_code = e.response['Error']['Code']
        logger.error(f"DynamoDB error getting user's posted tasks: {error_code}")
        raise HTTPException(
            status_code=500, 
            detail="Database error occurred while retrieving your posted tasks. Please try again."
        )
    except Exception as e:
        logger.error(f"Unexpected error getting user's posted tasks: {str(e)}")
        raise HTTPException(
            status_code=500, 
            detail="An unexpected error occurred while retrieving your tasks. Please try again later."
        )

@router.get("/my/accepted", response_model=Dict[str, Any])
async def get_my_accepted_tasks(
    user_id: str = Depends(get_current_user_id),
    status: Optional[str] = Query("accepted", regex="^(accepted|completed)$", description="Filter by task status"),
    limit: int = Query(10, ge=1, le=100, description="Number of tasks to return (1-100)"),
    page_token: Optional[str] = Query(None, description="Token for pagination")
):
    """Get tasks accepted by the current user with enhanced validation"""
    
    # Validate user exists
    await validate_user_exists(user_id, "view your accepted tasks")
    
    try:
        filter_expr = (
            Attr('accepted_by').eq(user_id) & 
            Attr('deleted').not_exists()
        )
        
        if status:
            filter_expr = filter_expr & Attr('status').eq(status)
        
        scan_params = {
            "FilterExpression": filter_expr,
            "Limit": limit
        }
        
        if page_token:
            scan_params["ExclusiveStartKey"] = decode_pagination_token(page_token)
        
        response = task_table.scan(**scan_params)
        tasks = response.get("Items", [])
        
        # Build complete task data for each task
        complete_tasks = []
        for task in tasks:
            task_history = get_full_task_history(task["task_id"])
            complete_task = build_complete_task_data(task_history) if task_history else task
            complete_tasks.append(complete_task)
        
        # Enrich with poster details
        enriched_tasks = await enrich_tasks_with_poster_details(complete_tasks)
        
        next_token = None
        if "LastEvaluatedKey" in response:
            next_token = encode_pagination_token(response["LastEvaluatedKey"])
        
        status_filter_msg = f" with status '{status}'" if status else ""
        logger.info(f"Retrieved {len(enriched_tasks)} accepted tasks for user {user_id}{status_filter_msg}")
        
        return {
            "tasks": [TaskOut(**task) for task in enriched_tasks],
            "count": len(enriched_tasks),
            "next_page_token": next_token,
            "has_more": next_token is not None,
            "message": f"Found {len(enriched_tasks)} tasks you accepted{status_filter_msg}" if enriched_tasks else f"No tasks found that you accepted{status_filter_msg}"
        }
        
    except HTTPException:
        raise
    except ClientError as e:
        error_code = e.response['Error']['Code']
        logger.error(f"DynamoDB error getting user's accepted tasks: {error_code}")
        raise HTTPException(
            status_code=500, 
            detail="Database error occurred while retrieving your accepted tasks. Please try again."
        )
    except Exception as e:
        logger.error(f"Unexpected error getting user's accepted tasks: {str(e)}")
        raise HTTPException(
            status_code=500, 
            detail="An unexpected error occurred while retrieving your accepted tasks. Please try again later."
        )

@router.get("/completed", response_model=Dict[str, Any])
async def list_completed_tasks(
    user_id: str = Depends(get_current_user_id),
    limit: int = Query(10, ge=1, le=100, description="Number of tasks to return (1-100)"),
    page_token: Optional[str] = Query(None, description="Token for pagination")
):
    """
    OPTIMIZED: List tasks completed by the current user with complete data preservation
    This now properly handles the data integrity issues
    """
    
    # Validate user exists
    await validate_user_exists(user_id, "view completed tasks")
    
    try:
        filter_expr = (
        Attr("status").eq("completed") & (
        Attr("completed_by").eq(user_id) |
        Attr("posted_by").eq(user_id) |
        Attr("accepted_by").eq(user_id) |
        Attr("doer").eq(user_id)
            )
        )

        scan_params = {
            "FilterExpression": filter_expr,
            "Limit": limit
        }

        if page_token:
            scan_params["ExclusiveStartKey"] = decode_pagination_token(page_token)

        response = task_table.scan(**scan_params)
        tasks = response.get("Items", [])

        # CRITICAL FIX: Build complete task data for each completed task
        # This ensures all fields (posted_by, accepted_by, etc.) are properly populated
        complete_tasks = []
        for task in tasks:
            task_history = get_full_task_history(task["task_id"])
            if task_history:
                complete_task = build_complete_task_data(task_history)
                # Double-check that this task was actually completed by the requesting user
                if complete_task.get("completed_by") == user_id:
                    complete_tasks.append(complete_task)
            else:
                # Fallback to the original task if history retrieval fails
                if task.get("completed_by") == user_id:
                    complete_tasks.append(task)

        # Generate next page token
        next_token = None
        if "LastEvaluatedKey" in response:
            next_token = encode_pagination_token(response["LastEvaluatedKey"])

        logger.info(f"Retrieved {len(complete_tasks)} completed tasks for user {user_id}")

        return {
            "tasks": [TaskOut(**task) for task in complete_tasks],
            "count": len(complete_tasks),
            "next_page_token": next_token,
            "has_more": next_token is not None,
            "message": f"Found {len(complete_tasks)} tasks you completed" if complete_tasks else "No completed tasks found"
        }

    except HTTPException:
        raise
    except ClientError as e:
        error_code = e.response['Error']['Code']
        logger.error(f"DynamoDB error fetching completed tasks: {error_code}")
        raise HTTPException(
            status_code=500, 
            detail="Database error occurred while retrieving completed tasks. Please try again."
        )
    except Exception as e:
        logger.error(f"Unexpected error fetching completed tasks: {str(e)}")
        raise HTTPException(
            status_code=500, 
            detail="An unexpected error occurred while retrieving completed tasks. Please try again later."
        )

@router.get("/completed_by_others", response_model=Dict[str, Any])
async def list_completed_tasks_by_the_user(
    user_id: str = Depends(get_current_user_id),
    limit: int = Query(10, ge=1, le=100, description="Number of tasks to return (1-100)"),
    page_token: Optional[str] = Query(None, description="Token for pagination")
):
    """
    OPTIMIZED: List tasks completed by the current user or tasks where the user is either the poster, 
    accepter, or the doer of the task (completed task).
    This now properly handles the data integrity issues.
    """
    
    # Validate user exists
    await validate_user_exists(user_id, "view completed tasks")
    
    try:
        filter_expr = (
            (Attr('status').eq("completed") & 
            (Attr('completed_by').eq(user_id) | 
            Attr('posted_by').eq(user_id) | 
            Attr('accepted_by').eq(user_id) | 
            Attr('doer').eq(user_id)) & 
            Attr('deleted').not_exists())
        )

        scan_params = {
            "FilterExpression": filter_expr,
            "Limit": limit
        }

        if page_token:
            scan_params["ExclusiveStartKey"] = decode_pagination_token(page_token)

        response = task_table.scan(**scan_params)
        tasks = response.get("Items", [])

        # CRITICAL FIX: Build complete task data for each completed task
        # This ensures all fields (posted_by, accepted_by, etc.) are properly populated
        complete_tasks = []
        for task in tasks:
            task_history = get_full_task_history(task["task_id"])
            if task_history:
                complete_task = build_complete_task_data(task_history)
                # Double-check that this task was actually completed by the requesting user or user-related
                if complete_task.get("completed_by") == user_id or \
                   complete_task.get("posted_by") == user_id or \
                   complete_task.get("accepted_by") == user_id or \
                   complete_task.get("doer") == user_id:
                    complete_tasks.append(complete_task)
            else:
                # Fallback to the original task if history retrieval fails
                if task.get("completed_by") == user_id or \
                   task.get("posted_by") == user_id or \
                   task.get("accepted_by") == user_id or \
                   task.get("doer") == user_id:
                    complete_tasks.append(task)

        # Generate next page token
        next_token = None
        if "LastEvaluatedKey" in response:
            next_token = encode_pagination_token(response["LastEvaluatedKey"])

        logger.info(f"Retrieved {len(complete_tasks)} completed tasks for user {user_id}")

        return {
            "tasks": [TaskOut(**task) for task in complete_tasks],
            "count": len(complete_tasks),
            "next_page_token": next_token,
            "has_more": next_token is not None,
            "message": f"Found {len(complete_tasks)} tasks related to you" if complete_tasks else "No completed tasks found"
        }

    except HTTPException:
        raise
    except ClientError as e:
        error_code = e.response['Error']['Code']
        logger.error(f"DynamoDB error fetching completed tasks: {error_code}")
        raise HTTPException(
            status_code=500, 
            detail="Database error occurred while retrieving completed tasks. Please try again."
        )
    except Exception as e:
        logger.error(f"Unexpected error fetching completed tasks: {str(e)}")
        raise HTTPException(
            status_code=500, 
            detail="An unexpected error occurred while retrieving completed tasks. Please try again later."
        )

@router.post("/complete/{task_id}", response_model=TaskOut)
async def complete_task(
    task_id: str,
    user_id: str = Depends(get_current_user_id)
):
    """
    Mark a task as completed, only if the user is the creator and task is not already completed
    """
    # Validate user exists
    await validate_user_exists(user_id, "complete task")
    
    try:
        # Get the latest task status
        task = get_latest_task_status(task_id.strip())
        
        if not task:
            raise HTTPException(
                status_code=404, 
                detail=f"Task with ID '{task_id}' does not exist or has been deleted."
            )
        
        # Build complete task data to ensure we have all information
        task_history = get_full_task_history(task_id.strip())
        complete_task_data = build_complete_task_data(task_history) if task_history else task
        
        # Validate ownership - only task creator can complete directly
        if complete_task_data.get("posted_by") != user_id:
            poster = complete_task_data.get("posted_by")
            raise HTTPException(
                status_code=403, 
                detail=f"You can only complete tasks you created. This task was created by {poster if poster else 'another user'}. Only task creators can directly complete their tasks."
            )
        
        # Business rule validations based on current status
        current_status = complete_task_data.get("status")
        
        if current_status == "completed":
            completed_by = complete_task_data.get("completed_by")
            completed_at = complete_task_data.get("completed_at")
            raise HTTPException(
                status_code=409, 
                detail=f"This task has already been completed{' by ' + completed_by if completed_by else ''}{' on ' + completed_at if completed_at else ''}."
            )
        
        # Allow completion from any non-completed status (open, accepted)
        if current_status not in ["open", "accepted"]:
            raise HTTPException(
                status_code=400,
                detail=f"Task cannot be completed from current status: {current_status}"
            )
        
        # Check if already completed (race condition protection)
        completed_task = get_task_by_composite_key(task_id.strip(), "completed")
        if completed_task:
            raise HTTPException(
                status_code=409, 
                detail="This task has just been completed by someone else."
            )
        
        # Determine who actually did the work for proper attribution
        current_time = datetime.utcnow().isoformat()
        
        # Ensure only the poster can complete, do not allow doer to do it
        if complete_task_data.get("posted_by") != user_id:
            raise HTTPException(
                status_code=403,
                detail="Only the task creator can mark the task as completed."
            )

        completion_data = {
            "completed_by": user_id,
            "completed_at": datetime.utcnow().isoformat(),
            "doer": user_id
        }
        
        # Update the task
        updated_task = update_task_status(task_id, "accepted", "completed", completion_data)
        
        # Log different completion scenarios
        if current_status == "open":
            logger.info(f"Task {task_id} directly completed by creator {user_id} (was open)")
        elif current_status == "accepted":
            accepter = complete_task_data.get("accepted_by")
            logger.info(f"Task {task_id} completed by creator {user_id} (credit to accepter {accepter})")
        
        return TaskOut(**updated_task)
        
    except HTTPException:
        raise
    except ClientError as e:
        error_code = e.response['Error']['Code']
        logger.error(f"DynamoDB error completing task {task_id}: {error_code}")
        raise HTTPException(
            status_code=500, 
            detail="Database error occurred while completing task. Please try again."
        )
    except Exception as e:
        logger.error(f"Unexpected error completing task {task_id}: {str(e)}")
        raise HTTPException(
            status_code=500, 
            detail="An unexpected error occurred while completing the task. Please try again later."
        )

@router.delete("/{task_id}", response_model=Dict[str, str])
async def delete_task(task_id: str, user_id: str = Depends(get_current_user_id)):
    """Soft delete a task with comprehensive validation"""
    
    # Input validation
    if not task_id or not task_id.strip():
        raise HTTPException(
            status_code=400,
            detail="Task ID cannot be empty."
        )
    
    # Validate user exists
    await validate_user_exists(user_id, "delete tasks")
    
    try:
        # Get the latest task status
        task_history = get_full_task_history(task_id.strip())
        
        if not task_history:
            raise HTTPException(
                status_code=404, 
                detail=f"Task with ID '{task_id}' does not exist or has already been deleted."
            )
        
        # Build complete task data
        complete_task_data = build_complete_task_data(task_history)
        
        # Validate ownership
        if complete_task_data["posted_by"] != user_id:
            poster = complete_task_data["posted_by"]
            raise HTTPException(
                status_code=403, 
                detail=f"You can only delete tasks you created. This task was created by {poster if poster else 'another user'}."
            )
        
        # Business rule validations
        status = complete_task_data["status"]
        if status == "completed":
            completer = complete_task_data.get("completed_by")
            completed_at = complete_task_data.get("completed_at")
            raise HTTPException(
                status_code=409, 
                detail=f"Cannot delete completed tasks. This task was completed by {completer if completer else 'someone'}{' on ' + completed_at if completed_at else ''}. Completed tasks are kept for record-keeping purposes."
            )
        
        if status == "accepted":
            accepter = complete_task_data.get("accepted_by")
            accepted_at = complete_task_data.get("accepted_at")
            raise HTTPException(
                status_code=409,
                detail=f"Cannot delete tasks that have been accepted. This task was accepted by {accepter if accepter else 'someone'}{' on ' + accepted_at if accepted_at else ''}. Please coordinate with the person who accepted it."
            )
        
        # Perform soft delete
        current_time = datetime.utcnow().isoformat()
        
        task_table.update_item(
            Key={
                "task_id": task_id.strip(),
                "status": status
            },
            UpdateExpression="SET deleted = :true, deleted_at = :time, deleted_by = :user",
            ExpressionAttributeValues={
                ":true": True,
                ":time": current_time,
                ":user": user_id
            }
        )
        
        logger.info(f"Task {task_id} successfully deleted by user {user_id}")
        
        return {
            "message": f"Task '{complete_task_data['title']}' has been successfully deleted.",
            "task_id": task_id,
            "deleted_at": current_time
        }
        
    except HTTPException:
        raise
    except ClientError as e:
        error_code = e.response['Error']['Code']
        logger.error(f"DynamoDB error deleting task {task_id}: {error_code}")
        raise HTTPException(
            status_code=500, 
            detail="Database error occurred while deleting task. Please try again."
        )
    except Exception as e:
        logger.error(f"Unexpected error deleting task {task_id}: {str(e)}")
        raise HTTPException(
            status_code=500, 
            detail="An unexpected error occurred while deleting the task. Please try again later."
        )

@router.get("/{task_id}", response_model=TaskOut)
async def get_task(task_id: str, user_id: str = Depends(get_current_user_id)):
    """Get the latest status of a specific task with complete data"""
    
    # Input validation
    if not task_id or not task_id.strip():
        raise HTTPException(
            status_code=400,
            detail="Task ID cannot be empty."
        )
    
    # Validate user exists
    await validate_user_exists(user_id, "view task details")
    
    try:
        task_history = get_full_task_history(task_id.strip())
        
        if not task_history:
            raise HTTPException(
                status_code=404, 
                detail=f"Task with ID '{task_id}' does not exist or has been deleted."
            )
        
        # Build complete task data from history
        complete_task_data = build_complete_task_data(task_history)
        
        logger.info(f"Task {task_id} retrieved by user {user_id}")
        return TaskOut(**complete_task_data)
        
    except HTTPException:
        raise
    except ClientError as e:
        error_code = e.response['Error']['Code']
        logger.error(f"DynamoDB error getting task {task_id}: {error_code}")
        raise HTTPException(
            status_code=500, 
            detail="Database error occurred while retrieving task. Please try again."
        )
    except Exception as e:
        logger.error(f"Unexpected error getting task {task_id}: {str(e)}")
        raise HTTPException(
            status_code=500, 
            detail="An unexpected error occurred while retrieving the task. Please try again later."
        )

# ================================
# NEW: SKILL EXCHANGE ENDPOINTS
# ================================

@router.get("/exchanges", response_model=Dict[str, Any])
async def get_skill_exchanges(
    user_id: str = Depends(get_current_user_id),
    limit: int = Query(10, ge=1, le=100, description="Number of exchanges to return (1-100)"),
    page_token: Optional[str] = Query(None, description="Token for pagination")
):
    """Get skill exchange tasks excluding user's own exchanges"""
    
    await validate_user_exists(user_id, "view skill exchanges")
    
    try:
        # Filter for skill exchange tasks only
        filter_expr = (
            Attr('posted_by').ne(user_id) &
            Attr('task_type').eq('skill_exchange') &
            Attr('deleted').not_exists()
        )

        scan_params = {
            "FilterExpression": filter_expr,
            "Limit": limit
        }

        if page_token:
            scan_params["ExclusiveStartKey"] = decode_pagination_token(page_token)

        response = task_table.scan(**scan_params)
        tasks = response.get("Items", [])

        # Group by task_id, pick latest, then filter open
        task_versions = defaultdict(list)
        for task in tasks:
            task_versions[task["task_id"]].append(task)

        complete_tasks = []
        for versions in task_versions.values():
            latest = sorted(versions, key=lambda x: x["timestamp"], reverse=True)[0]
            if latest.get("status", "").lower() == "open":
                complete_tasks.append(latest)

        next_token = None
        if "LastEvaluatedKey" in response:
            next_token = encode_pagination_token(response["LastEvaluatedKey"])

        logger.info(f"Listed {len(complete_tasks)} skill exchange tasks for user {user_id}")

        return {
            "exchanges": [TaskOut(**task) for task in complete_tasks],
            "count": len(complete_tasks),
            "next_page_token": next_token,
            "has_more": next_token is not None,
            "message": f"Found {len(complete_tasks)} skill exchanges available" if complete_tasks else "No skill exchanges found"
        }

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Unexpected error getting skill exchanges: {str(e)}")
        raise HTTPException(
            status_code=500,
            detail="An unexpected error occurred while retrieving skill exchanges. Please try again later."
        )

@router.get("/skill-matches", response_model=Dict[str, Any])
async def get_skill_matches(
    user_id: str = Depends(get_current_user_id),
    limit: int = Query(10, ge=1, le=50, description="Number of matches to return")
):
    """Get skill matching recommendations for the current user"""
    
    await validate_user_exists(user_id, "get skill matches")
    
    try:
        # Get current user's profile to see their skills
        user_response = user_table.get_item(Key={"id": user_id})
        current_user = user_response.get("Item", {})
        user_skills_offered = current_user.get("skills_offered", [])
        user_skills_wanted = current_user.get("skills_wanted", [])
        
        if not user_skills_offered and not user_skills_wanted:
            return {
                "matches": [],
                "count": 0,
                "message": "No skill matches found. Please update your profile with skills you offer and want to learn."
            }
        
        # Find skill exchange tasks that match user's profile
        filter_expr = (
            Attr('posted_by').ne(user_id) &
            Attr('task_type').eq('skill_exchange') &
            Attr('status').eq('open') &
            Attr('deleted').not_exists()
        )
        
        response = task_table.scan(FilterExpression=filter_expr)
        exchange_tasks = response.get("Items", [])
        
        matches = []
        for task in exchange_tasks:
            task_skill_offered = task.get("skill_offered", "").lower()
            task_skill_wanted = task.get("skill_wanted", "").lower()
            
            compatibility_score = 0.0
            match_reasons = []
            
            # Check if user can provide what the task needs
            for user_skill in user_skills_offered:
                if user_skill.lower() in task_skill_wanted or task_skill_wanted in user_skill.lower():
                    compatibility_score += 0.5
                    match_reasons.append(f"You offer {user_skill}, they need {task.get('skill_wanted')}")
            
            # Check if task can provide what user needs  
            for wanted_skill in user_skills_wanted:
                if wanted_skill.lower() in task_skill_offered or task_skill_offered in wanted_skill.lower():
                    compatibility_score += 0.5
                    match_reasons.append(f"They offer {task.get('skill_offered')}, you want {wanted_skill}")
            
            # Only include matches with some compatibility
            if compatibility_score > 0:
                # Get poster's name for the match
                poster_response = user_table.get_item(Key={"id": task["posted_by"]})
                poster_name = poster_response.get("Item", {}).get("full_name", "Unknown User")
                
                match_info = {
                    "task_id": task["task_id"],
                    "title": task.get("title", ""),
                    "poster_id": task["posted_by"],
                    "poster_name": poster_name,
                    "skill_offered": task.get("skill_offered"),
                    "skill_wanted": task.get("skill_wanted"),
                    "exchange_duration": task.get("exchange_duration"),
                    "compatibility_score": min(compatibility_score, 1.0),
                    "match_reasons": match_reasons,
                    "mutual_match": compatibility_score >= 1.0
                }
                matches.append(match_info)
        
        # Sort by compatibility score (highest first)
        matches.sort(key=lambda x: x["compatibility_score"], reverse=True)
        matches = matches[:limit]
        
        logger.info(f"Found {len(matches)} skill matches for user {user_id}")
        
        return {
            "matches": matches,
            "count": len(matches),
            "user_skills_offered": user_skills_offered,
            "user_skills_wanted": user_skills_wanted,
            "message": f"Found {len(matches)} skill matches based on your profile" if matches else "No skill matches found. Try updating your skills profile."
        }
        
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Unexpected error getting skill matches: {str(e)}")
        raise HTTPException(
            status_code=500,
            detail="An unexpected error occurred while finding skill matches. Please try again later."
        )
