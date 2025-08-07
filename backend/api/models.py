from pydantic import BaseModel, EmailStr, Field
from typing import Optional, List, Dict, Any
from typing_extensions import Annotated
from datetime import datetime

# ---------- User ----------
UserName = Annotated[str, Field(min_length=2, max_length=100)]
UserSkill = Annotated[str, Field(min_length=2, max_length=50)]
UserBio = Annotated[Optional[str], Field(max_length=250)]

class UserCreate(BaseModel):
    full_name: UserName
    email: EmailStr
    skill: Optional[UserSkill] = None
    bio: Optional[UserBio] = None
    points: int = 15  # Default points on account creation UPDATE UPDATE UPDATE2

class UserUpdate(BaseModel):
    full_name: Optional[UserName] = None
    skill: Optional[UserSkill] = None
    bio: Optional[UserBio] = None
    profile_image: Optional[str] = None

class UserProfile(UserCreate):
    id: str
    is_active: bool
    profile_image: Optional[str] = None 

class PublicUser(BaseModel):
    id: str
    full_name: str
    email: Optional[str]
    skill: Optional[str]
    bio: Optional[str]
    points: Optional[int] = None  # Optional for public use UPDATE UPDATE UPDATE2

# ---------- User Statistics ----------
class TaskStats(BaseModel):
    posted: Dict[str, int]
    accepted: Dict[str, int] 
    completion_rate: float

class RatingStats(BaseModel):
    received: Dict[str, Any]
    given: Dict[str, Any]

class ReportStats(BaseModel):
    sent: int
    received: int

class PerformanceStats(BaseModel):
    reliability_score: float
    activity_level: str

class UserStatistics(BaseModel):
    tasks: TaskStats
    ratings: RatingStats
    reports: ReportStats
    performance: PerformanceStats

class UserStatsResponse(BaseModel):
    user_info: Dict[str, Any]
    statistics: UserStatistics
    generated_at: str
    message: str

# ---------- Rating ----------
class RatingBase(BaseModel):
    to_user_id: str
    task_id: str
    rating: int = Field(..., ge=1, le=5)
    comment: Optional[str] = None

class RatingCreate(RatingBase):
    pass

class RatingOut(RatingBase):
    rating_id: str
    from_user_id: str
    timestamp: str
    is_flagged: Optional[bool] = False
    flag_reason: Optional[str] = None
    flagged_by: Optional[str] = None
    flagged_at: Optional[str] = None
    new_points: Optional[int] = None  # 👈 Add this UPDATE UPDATE UPDATE2

# ---------- Report ----------
class ReportCreate(BaseModel):
    task_id: str
    to_user_id: str
    reason: str

class ReportOut(BaseModel):
    report_id: str
    task_id: str
    from_user_id: str
    to_user_id: str
    reason: str
    created_at: str

# ---------- Task ----------
class Task(BaseModel):
    task_id: str
    title: str
    description: str
    posted_by: str
    tags: List[str]
    location: Optional[str]
    time: Optional[str]
    timestamp: str
    status: str
    accepted_by: Optional[str] = None
    accepted_at: Optional[str] = None
    completed_at: Optional[str] = None

class TaskCreate(BaseModel):
    title: str = Field(..., min_length=5, max_length=100, description="Short but descriptive title")
    description: str = Field(..., min_length=10, max_length=500, description="Explain the task clearly")
    tags: List[str] = Field(..., min_items=1, description="At least one relevant tag is required")
    location: Optional[str] = Field(None, min_length=2, max_length=100)
    time: Optional[str] = Field(None, description="Optional preferred time for the task")

class TaskAction(BaseModel):
    user_id: str

class TaskOut(BaseModel):
    task_id: str
    title: str
    description: str
    tags: List[str]
    location: Optional[str]
    time: Optional[str]
    timestamp: str
    status: str
    posted_by: Optional[str] = None
    accepted_by: Optional[str] = None
    accepted_at: Optional[str] = None
    completed_at: Optional[str] = None
    completed_by: Optional[str] = None

class TaskCreationResponse(BaseModel): #UPDATE UPDATE UPDATE2
    task: TaskOut
    new_points: int

# ---------- NEW: Search Models ----------
class SearchFilters(BaseModel):
    """Advanced filters for task search"""
    tags: Optional[List[str]] = Field(None, description="Filter by specific tags")
    location: Optional[str] = Field(None, min_length=2, description="Filter by location (partial match)")
    date_from: Optional[str] = Field(None, description="Filter tasks from this date (ISO format)")
    date_to: Optional[str] = Field(None, description="Filter tasks to this date (ISO format)")
    has_time: Optional[bool] = Field(None, description="Filter tasks that have specific time set")

class SearchSortBy(str):
    """Enum-like class for search sorting options"""
    RELEVANCE = "relevance"
    DATE_DESC = "date_desc"
    DATE_ASC = "date_asc"
    TITLE_ASC = "title_asc"
    TITLE_DESC = "title_desc"

class SearchRequest(BaseModel):
    """Comprehensive search request model"""
    query: Optional[str] = Field(None, min_length=1, max_length=200, description="Search query for title, description, or tags")
    filters: Optional[SearchFilters] = Field(None, description="Advanced filtering options")
    sort_by: Optional[str] = Field("relevance", description="Sort results by: relevance, date_desc, date_asc, title_asc, title_desc")
    limit: int = Field(10, ge=1, le=50, description="Number of results to return (1-50)")
    page_token: Optional[str] = Field(None, description="Pagination token for next page")
    include_suggestions: bool = Field(True, description="Include search suggestions for zero results")

class SearchSuggestion(BaseModel):
    """Search suggestion model"""
    type: str = Field(..., description="Type of suggestion: 'spelling', 'alternative', 'popular'")
    suggestion: str = Field(..., description="Suggested search term")
    reason: Optional[str] = Field(None, description="Why this suggestion was made")

class SearchFacet(BaseModel):
    """Search facet for filtering UI"""
    name: str = Field(..., description="Facet name (e.g., 'tags', 'location')")
    values: List[Dict[str, Any]] = Field(..., description="List of facet values with counts")

class SearchMetadata(BaseModel):
    """Search result metadata"""
    total_results: int = Field(..., description="Total number of matching results")
    search_time_ms: int = Field(..., description="Search execution time in milliseconds")
    query_processed: Optional[str] = Field(None, description="How the query was processed")
    applied_filters: Dict[str, Any] = Field(default_factory=dict, description="Filters that were applied")

class SearchResponse(BaseModel):
    """Comprehensive search response"""
    tasks: List[TaskOut] = Field(..., description="Matching tasks")
    metadata: SearchMetadata = Field(..., description="Search metadata")
    suggestions: Optional[List[SearchSuggestion]] = Field(None, description="Search suggestions for improvement")
    facets: Optional[List[SearchFacet]] = Field(None, description="Available facets for filtering")
    next_page_token: Optional[str] = Field(None, description="Token for next page of results")
    has_more: bool = Field(..., description="Whether more results are available")
    message: str = Field(..., description="Human-readable search result summary")

# ---------- NEW: Search Analytics Models ----------
class SearchAnalytics(BaseModel):
    """Model for tracking search analytics"""
    search_id: str
    user_id: Optional[str]
    query: Optional[str]
    filters_applied: Dict[str, Any]
    results_count: int
    search_time_ms: int
    timestamp: str
    clicked_results: List[str] = Field(default_factory=list)  # Task IDs that were clicked
    zero_results: bool = Field(False, description="Whether search returned zero results")

class PopularSearchTerm(BaseModel):
    """Model for popular search terms"""
    term: str
    frequency: int
    last_searched: str