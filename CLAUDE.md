# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Development Commands

### Backend (FastAPI)
```bash
# Navigate to backend directory
cd backend

# Create and activate virtual environment
python -m venv venv
.\venv\Scripts\activate  # Windows
source venv/bin/activate  # macOS/Linux

# Install dependencies
pip install -r requirements.txt

# Run development server with auto-reload
cd api
uvicorn main:app --reload

# Run server on specific host/port
uvicorn main:app --host 0.0.0.0 --port 8000 --reload
```

The API will be available at `http://localhost:8000` with interactive docs at `http://localhost:8000/docs`.

### Frontend
The frontend is a vanilla HTML/CSS/JavaScript application. Serve it using:
- Open `frontend/index.html` directly in browser for development
- Use any static file server (e.g., `python -m http.server 8080` from frontend directory)

### Deployment Commands
```bash
# Deploy frontend to S3 (replace bucket name as needed)
aws s3 sync frontend/ s3://sph-skill-swap-bucket/ --delete

# Upload specific file to S3
aws s3 cp frontend/js/script.js s3://sph-skill-swap-bucket/js/script.js

# Backend is deployed via AWS Lambda (see aws-deployment-plan.md)
```

### Testing
```bash
# Backend tests (when present)
cd backend/api
python -m pytest

# No dedicated test commands for frontend - uses browser-based manual testing
```

## Architecture Overview

### Application Structure
SkillSwap ✅ is a student task exchange platform for PUP (Polytechnic University of the Philippines) with:

- **Backend**: FastAPI application deployed on AWS Lambda with DynamoDB for data persistence
- **Frontend**: Single-page application (SPA) hosted on S3, using vanilla JavaScript with dynamic page loading
- **Authentication**: PUP Webmail verification with OTP-based two-factor authentication
- **AWS Integration**: Lambda + API Gateway for backend, S3 for frontend hosting, DynamoDB for data storage, SES for email services

### Backend Architecture (FastAPI)
```
backend/api/
├── main.py              # FastAPI app initialization, CORS, route inclusion
├── config.py            # Environment settings, constants, validation rules
├── models.py            # Pydantic models for request/response validation
├── db.py               # DynamoDB connection and database utilities
└── routes/             # API route modules
    ├── auth.py         # Authentication, OTP verification, session management
    ├── users.py        # User profile management, PUP email validation
    ├── task.py         # Task creation, assignment, completion workflow
    ├── ratings.py      # Rating system, review management, statistics
    └── otp.py          # OTP generation and verification
```

**Key Backend Patterns:**
- Each route module follows FastAPI router pattern with dependency injection
- DynamoDB tables: `skillswap-users`, `skillswap-tasks`, `skillswap-ratings`, `skillswap-reports`
- Session-based authentication with JWT tokens
- AWS Lambda deployment with Mangum adapter for FastAPI
- AWS resource configuration through environment variables
- Production API URL: `https://alovnqyphwfh7sgab3xugdxpqm0birbo.lambda-url.ap-northeast-1.on.aws`

### Frontend Architecture (Vanilla JS SPA)
```
frontend/
├── index.html          # Login page (entry point)
├── signup.html         # Registration with PUP email validation
├── verification.html   # OTP verification page
├── dashboard.html      # Main app shell with sidebar navigation
├── js/
│   ├── script.js       # Core functionality, API integration, page routing
│   ├── core.js         # Shared utilities, authentication helpers
│   ├── ratings.js      # Advanced ratings system functionality
│   └── task-feed.js    # Task feed specific functionality
└── pages/              # Dynamically loaded page content
    ├── dashboard-content.html
    ├── task-feed.html
    ├── post-task.html
    ├── ratings.html    # Full-width layout with 1x4 statistics grid
    └── settings.html
```

**Key Frontend Patterns:**
- **Dynamic Page Loading**: `dashboard.html` loads content from `pages/` directory into main content area
- **API Integration**: Centralized in `script.js` with `API_BASE_URL = "http://127.0.0.1:8000"`
- **Authentication Flow**: localStorage-based session management with user_id and session_token
- **Toast Notifications**: Built-in notification system for user feedback
- **Responsive Design**: Mobile-first approach with grid layouts and media queries

### Data Models & Business Logic

**Core Entities:**
- **Users**: PUP-verified students with skills, ratings, and task history
- **Tasks**: Posted by users, can be assigned to others, have completion workflow
- **Ratings**: Bidirectional rating system (received/given) with comments and statistics
- **Reports**: Content moderation system for inappropriate tasks or behavior

**Authentication Flow:**
1. User enters PUP email (`@iskolarngbayan.pup.edu.ph`)
2. OTP sent via AWS SES to verify email ownership
3. Session token generated and stored in localStorage
4. API requests authenticated via session token in headers

**Task Workflow:**
1. User posts task with description, skills required, completion criteria
2. Other users can accept tasks from task feed
3. Task completion triggers rating opportunity
4. Rating system builds user reputation and trust scores

## Configuration & Environment

### Backend Configuration (`config.py`)
- **Database**: DynamoDB with configurable table names and regions
- **Authentication**: JWT secret keys, session expiration (24h default)
- **Email**: AWS SES configuration for OTP delivery
- **Validation**: Task length limits, daily posting limits, content restrictions
- **CORS**: Configured for local development (update for production)

### Environment Variables
```bash
# Database
AWS_REGION=us-east-1
DYNAMODB_ENDPOINT=http://localhost:8000  # For local DynamoDB
USER_TABLE_NAME=skillswap-users
TASK_TABLE_NAME=skillswap-tasks
RATING_TABLE_NAME=skillswap-ratings
REPORT_TABLE_NAME=skillswap-reports

# Authentication
JWT_SECRET_KEY=your-secret-key-change-in-production
SESSION_EXPIRE_HOURS=24

# Email
AWS_SES_REGION=us-east-1
FROM_EMAIL=noreply@skillswap.com

# Limits
MAX_TASKS_PER_DAY=10
MAX_REPORTS_PER_DAY=5
DEBUG=True
```

## Important Implementation Details

### Ratings System Architecture
The ratings page (`ratings.html`) uses a **1x4 horizontal statistics grid layout** (not 2x2) as per recent UI updates:
- Statistics cards: TOTAL REVIEWS, AVERAGE RATING, REVIEWS RECEIVED, REVIEWS GIVEN
- Tabbed interface for "Reviews Received" vs "Reviews Given"
- Full-width layout when loaded into dashboard (no sidebar in ratings view)
- Responsive breakpoints: 4 columns on desktop, 2x2 on tablet, single column on mobile

### API Integration Pattern
Frontend uses consistent API integration pattern:
```javascript
// Configuration
const API_BASE_URL = "http://127.0.0.1:8000";

// Authentication headers
function getAuthHeaders() {
    const sessionToken = localStorage.getItem('session_token');
    const userId = localStorage.getItem('user_id');
    return {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${sessionToken}`,
        'x-session-token': sessionToken,
        'x-user-id': userId
    };
}
```

### Page Loading System
Dashboard uses dynamic content loading:
```javascript
// In script.js - loads pages from /pages/ directory
sidebar.addEventListener('click', async (e) => {
    const page = e.target.getAttribute('data-page');
    const response = await fetch(`./pages/${page}`);
    const content = await response.text();
    document.getElementById('dashboard-main').innerHTML = content;
});
```

### Database Schema Considerations
- DynamoDB tables use composite keys for efficient querying
- User ratings are aggregated for performance (avoid N+1 queries)
- Task status tracking: `posted` → `assigned` → `completed` → `rated`
- Report system links to both tasks and users for comprehensive moderation

This codebase prioritizes simplicity and rapid development while maintaining scalability through AWS services and clean separation of concerns between frontend and backend.