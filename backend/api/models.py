# models.py - FIXED VERSION
from pydantic import BaseModel, EmailStr, Field
from typing import Optional, List, Dict, Any
from typing_extensions import Annotated
from datetime import datetime
from enum import Enum
from typing import Literal


# ---------- User ----------
UserName = Annotated[str, Field(min_length=2, max_length=100)]
UserSkill = Annotated[str, Field(min_length=2, max_length=50)]
UserBio = Annotated[Optional[str], Field(max_length=250)]

# ---------- NEW: PUP-specific fields ----------
BranchType = Literal[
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

YearLevel = Literal["1st Year", "2nd Year", "3rd Year", "4th Year", "5th Year", "Graduate"]

# Common PUP Programs (can be expanded)
ProgramType = Annotated[str, Field(min_length=2, max_length=100)]

# ---------- Skills for Exchange System ----------
SkillName = Annotated[str, Field(min_length=2, max_length=50)]


class UserCreate(BaseModel):
    full_name: UserName
    email: EmailStr
    skill: Optional[UserSkill] = None  # Keep for backward compatibility
    bio: Optional[UserBio] = None
    points: int = 15  # Default points on account creation
    
    # NEW REQUIRED FIELDS
    branch: BranchType
    program: ProgramType  
    year_level: YearLevel
    skills_offered: List[SkillName] = Field(..., min_items=1, max_items=10, description="Skills you can teach (1-10 required)")
    skills_wanted: Optional[List[SkillName]] = Field(None, max_items=10, description="Skills you want to learn (optional)")


# FIXED: Make PUP fields Optional with proper defaults for backward compatibility
class UserProfile(BaseModel):
    model_config = {"extra": "forbid"}
    
    id: str
    full_name: str
    email: str
    skill: Optional[str] = None
    bio: Optional[str] = None
    is_active: bool = True
    profile_image: Optional[str] = None
    points: int = 15
    branch: Optional[BranchType] = None
    program: Optional[str] = None
    year_level: Optional[YearLevel] = None
    skills_offered: Optional[List[str]] = Field(default_factory=list)
    skills_wanted: Optional[List[str]] = Field(default_factory=list)
    # Social Links
    social_links: Optional[List[Dict[str, str]]] = Field(default_factory=list, description="Social media and other profile links")
    location: Optional[str] = None
    phone: Optional[str] = None
    
    # ADD THIS MISSING FIELD:
    onboarding_completed: Optional[bool] = False
    


class PublicUser(BaseModel):
    id: str
    full_name: str
    email: Optional[str]
    skill: Optional[str]  # Keep for backward compatibility
    bio: Optional[str]
    points: Optional[int] = None
    
    # FIXED: Make these Optional for public display to handle users without PUP data
    branch: Optional[BranchType] = None  # Optional for backward compatibility
    program: Optional[str] = None  # Optional for backward compatibility
    year_level: Optional[YearLevel] = None  # Optional for backward compatibility
    skills_offered: Optional[List[str]] = Field(default_factory=list)  # Optional with empty list default
    skills_wanted: Optional[List[str]] = Field(default_factory=list)  # Optional with empty list default
    # Social Links (for public display)
    social_links: Optional[List[Dict[str, str]]] = Field(default_factory=list)

# Also update UserUpdate to handle the required fields properly
class UserUpdate(BaseModel):
    full_name: Optional[UserName] = None
    skill: Optional[UserSkill] = None  # Keep for backward compatibility
    bio: Optional[UserBio] = None
    profile_image: Optional[str] = None
    
    # PUP fields are optional in updates (user may update only some fields)
    branch: Optional[BranchType] = None
    program: Optional[str] = None  # Changed from ProgramType to str for flexibility
    year_level: Optional[YearLevel] = None
    skills_offered: Optional[List[str]] = None  # Changed from SkillName to str for flexibility
    skills_wanted: Optional[List[str]] = None
    location: Optional[str] = None
    phone: Optional[str] = None
    # Social Links
    social_links: Optional[List[Dict[str, str]]] = None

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
    new_points: Optional[int] = None
    # NEW FIELDS FOR MUTUAL RATING SYSTEM
    points_awarded: Optional[int] = 0
    mutual_rating_completed: Optional[bool] = False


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
    # Skill Exchange Fields
    task_type: str = "help_request"  # "help_request" or "skill_exchange"
    skill_offered: Optional[str] = None  # For skill exchanges: what poster offers
    skill_wanted: Optional[str] = None   # For skill exchanges: what poster needs
    exchange_duration: Optional[str] = None  # Time commitment for exchange


class TaskCreate(BaseModel):
    title: str = Field(..., min_length=5, max_length=100, description="Short but descriptive title")
    description: str = Field(..., min_length=10, max_length=500, description="Explain the task clearly")
    tags: List[str] = Field(..., min_items=1, description="At least one relevant tag is required")
    location: Optional[str] = Field(None, min_length=2, max_length=100)
    time: Optional[str] = Field(None, description="Optional preferred time for the task")
    # MANDATORY Skill Exchange Fields - ALL TASKS ARE SKILL EXCHANGES
    task_type: str = Field("skill_exchange", description="All tasks are skill exchanges")
    skill_offered: str = Field(..., min_length=2, max_length=50, description="Skill you offer in exchange (REQUIRED)")
    skill_wanted: str = Field(..., min_length=2, max_length=50, description="Skill you need to learn (REQUIRED)")
    exchange_duration: str = Field(..., min_length=1, description="Time commitment for skill exchange (REQUIRED)")


class TaskAction(BaseModel):
    user_id: str


class PosterDetails(BaseModel):
    """Poster information for task display"""
    user_id: str
    full_name: str
    email: str
    program: Optional[str] = None
    year: Optional[str] = None


class AccepterDetails(BaseModel):
    """Accepter information for task display"""
    user_id: str
    full_name: str
    email: str
    program: Optional[str] = None
    year: Optional[str] = None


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
    # Skill Exchange Fields
    task_type: str = "help_request"
    skill_offered: Optional[str] = None
    skill_wanted: Optional[str] = None
    exchange_duration: Optional[str] = None
    # ENHANCEMENT: Add poster details for frontend display
    poster_details: Optional[PosterDetails] = None
    accepter_details: Optional[AccepterDetails] = None


class TaskCreationResponse(BaseModel):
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


# ---------- NEW: Skill Exchange Models ----------
class SkillMatch(BaseModel):
    """Model for skill matching recommendations"""
    user_id: str
    user_name: str
    skill_offered: str
    skill_wanted: str
    compatibility_score: float = Field(..., ge=0.0, le=1.0, description="Match compatibility (0-1)")
    mutual_match: bool = Field(False, description="True if both users can help each other")


class ExchangeStats(BaseModel):
    """Statistics for skill exchanges"""
    total_exchanges_posted: int = 0
    total_exchanges_completed: int = 0
    exchange_completion_rate: float = 0.0
    skills_taught: List[str] = []
    skills_learned: List[str] = []