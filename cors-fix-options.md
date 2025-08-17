# CORS Fix Options for Lambda Function

## Current Issue
Your Lambda function works perfectly (returns HTTP 200) but browser shows blank page due to CORS restrictions.

## Option 1: Quick Test Fix (Add * for all origins)
In main.py, temporarily change:
```python
allowed_origins = [
    "*",  # Allow all origins for testing
    # ... rest of origins
]
```

## Option 2: Add Lambda URL to Allowed Origins (Recommended)
In main.py, add your Lambda URL:
```python
allowed_origins = [
    "http://localhost:3000",
    "http://localhost:5500", 
    "http://127.0.0.1:5500",
    "http://localhost:8080",
    "http://127.0.0.1:8080",
    "https://pup-skillswap.vercel.app",
    "https://alovnqyphwfh7sgab3xugdxpqm0birbo.lambda-url.ap-northeast-1.on.aws",  # Add this line
]
```

## Test Commands
1. Test with curl (bypasses CORS):
   ```bash
   curl https://alovnqyphwfh7sgab3xugdxpqm0birbo.lambda-url.ap-northeast-1.on.aws/
   ```

2. Test health endpoint:
   ```bash
   curl https://alovnqyphwfh7sgab3xugdxpqm0birbo.lambda-url.ap-northeast-1.on.aws/health
   ```

3. Test API docs in browser:
   ```
   https://alovnqyphwfh7sgab3xugdxpqm0birbo.lambda-url.ap-northeast-1.on.aws/docs
   ```

If curl returns JSON but browser shows blank page, it confirms CORS is the issue.