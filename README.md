# SkillSwap

![SkillSwap Logo](frontend/assets/logo-placeholder.png)

---

## Project Description

SkillSwap is a student task exchange platform developed for PUP (Polytechnic University of the Philippines). It allows verified students to exchange tasks, rate each other, and collaborate within a secure and authenticated environment.

The backend is built with FastAPI, providing a robust and scalable API, while the frontend is a responsive web application built with HTML, CSS, and JavaScript.

---

## Tech Stack

| Technology | Description | Icon |
|------------|-------------|------|
| Python     | Backend programming language | ![Python](https://img.shields.io/badge/Python-3776AB?style=for-the-badge&logo=python&logoColor=white) |
| FastAPI    | Web framework for building APIs | ![FastAPI](https://img.shields.io/badge/FastAPI-005571?style=for-the-badge&logo=fastapi) |
| Uvicorn    | ASGI server for FastAPI | ![Uvicorn](https://img.shields.io/badge/Uvicorn-4A4A4A?style=for-the-badge&logo=python&logoColor=white) |
| JavaScript | Frontend programming language | ![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?style=for-the-badge&logo=javascript&logoColor=black) |
| HTML5      | Markup language for frontend | ![HTML5](https://img.shields.io/badge/HTML5-E34F26?style=for-the-badge&logo=html5&logoColor=white) |
| CSS3       | Styling language for frontend | ![CSS3](https://img.shields.io/badge/CSS3-1572B6?style=for-the-badge&logo=css3) |
| AWS Boto3  | AWS SDK for Python | ![AWS](https://img.shields.io/badge/AWS-232F3E?style=for-the-badge&logo=amazonaws) |
| Pytest     | Testing framework | ![Pytest](https://img.shields.io/badge/Pytest-000000?style=for-the-badge&logo=pytest&logoColor=white) |

---

## Features

- Secure authentication with PUP Webmail verification and OTP two-factor authentication
- Task exchange platform for students to post and accept tasks
- User ratings and reviews to build trust within the community
- Reporting system for task and user issues
- Responsive and user-friendly frontend interface

---

## Project Structure

```
/backend
  /api
    /routes
      auth.py
      users.py
      ratings.py
      reports.py
      task.py
    main.py
    models.py
    db.py
    config.py
    requirements.txt
/frontend
  index.html
  signup.html
  verification.html
  dashboard.html
  /css
    style.css
  /js
    core.js
    script.js
  /pages
    dashboard-content.html
    post-task.html
    ratings.html
    settings.html
    task-feed.html
```

---

## Getting Started

### Prerequisites

- Python 3.9+
- Node.js and npm (optional, if you want to run frontend with a local server)

### Backend Setup

1. Navigate to the backend API directory:

```bash
cd backend/api
```

2. Create and activate a virtual environment:

```bash
python -m venv venv
.\venv\Scripts\activate  # Windows
source venv/bin/activate  # macOS/Linux
```

3. Install dependencies:

```bash
pip install -r requirements.txt
```

4. Run the FastAPI server:

```bash
uvicorn api.main:app --reload
```

The API will be available at `http://localhost:8000/docs#/`.

### Frontend Setup

Open the `frontend/index.html` file in your browser to access the login page. You can also serve the frontend with a local HTTP server if preferred.

---

## Contact & Support

For support or inquiries, please contact the project maintainer or PUP IT support.

---

## License

This project is licensed under the AWS-SPH-TYESDAG License.
