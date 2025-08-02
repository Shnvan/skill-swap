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