# AWS Serverless Deployment Plan - SkillSwap

## Overview
This document provides a step-by-step guide to deploy the SkillSwap application using AWS serverless architecture:
- **Backend**: FastAPI → Docker → ECR → Lambda (with Lambda Web Adapter)
- **Frontend**: Static files → S3 bucket with static website hosting
- **Database**: DynamoDB (already configured)
- **Email**: AWS SES (already configured)

## Prerequisites

### 1. AWS CLI Setup
```bash
# Install AWS CLI (if not already installed)
# Windows: Download from AWS website or use chocolatey
choco install awscli

# Configure AWS CLI with your credentials
aws configure
# Enter: Access Key ID, Secret Access Key, Default region (ap-northeast-1), Default output format (json)

# Verify configuration
aws sts get-caller-identity
```

### 2. Required AWS Permissions
Your AWS user/role needs the following permissions:
- ECR: Full access (create repositories, push/pull images)
- Lambda: Full access (create functions, update code)
- API Gateway: Full access (create APIs, deploy stages)
- S3: Full access (create buckets, upload files)
- IAM: Create roles and policies
- DynamoDB: Full access (already configured)

### 3. Docker Installation
Ensure Docker is installed and running on your machine.

## Step 1: Use Existing ECR Repository

### Your Existing Repository
You already have an ECR repository:
- **Repository Name**: `pup-tyesdag`
- **Account ID**: `876497563387`
- **Region**: `ap-northeast-1` (Tokyo)
- **Repository URI**: `876497563387.dkr.ecr.ap-northeast-1.amazonaws.com/pup-tyesdag`

### Verify Repository
```bash
# Verify your existing repository
aws ecr describe-repositories --repository-names pup-tyesdag --region ap-northeast-1
```

**Note**: We'll use your existing `pup-tyesdag` repository instead of creating a new one.

## Step 2: Build and Push Docker Image

### Navigate to Backend Directory
```bash
cd backend/api
```

### Get ECR Login Token
```bash
# Get login command and execute it
aws ecr get-login-password --region ap-northeast-1 | docker login --username AWS --password-stdin 876497563387.dkr.ecr.ap-northeast-1.amazonaws.com
```

### Build and Tag Docker Image
```bash
# Build the image
docker build -t pup-tyesdag .

# Tag for ECR
docker tag pup-tyesdag:latest 876497563387.dkr.ecr.ap-northeast-1.amazonaws.com/pup-tyesdag:latest

# Push to ECR
docker push 876497563387.dkr.ecr.ap-northeast-1.amazonaws.com/pup-tyesdag:latest
```

### Get Image URI
```bash
# Save this URI for Lambda function creation
echo "876497563387.dkr.ecr.ap-northeast-1.amazonaws.com/pup-tyesdag:latest"
```

## Step 3: Create IAM Role for Lambda

### Create Trust Policy File
Create `lambda-trust-policy.json`:
```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": {
        "Service": "lambda.amazonaws.com"
      },
      "Action": "sts:AssumeRole"
    }
  ]
}
```

### Create IAM Role
```bash
# Create the role
aws iam create-role --role-name skillswap-lambda-role --assume-role-policy-document file://lambda-trust-policy.json

# Attach basic Lambda execution policy
aws iam attach-role-policy --role-name skillswap-lambda-role --policy-arn arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole

# Attach DynamoDB full access policy
aws iam attach-role-policy --role-name skillswap-lambda-role --policy-arn arn:aws:iam::aws:policy/AmazonDynamoDBFullAccess

# Attach SES sending policy
aws iam attach-role-policy --role-name skillswap-lambda-role --policy-arn arn:aws:iam::aws:policy/AmazonSESFullAccess
```

## Step 4: Create Lambda Function

### Create Lambda Function
```bash
# Create function
aws lambda create-function \
  --function-name skillswap-api \
  --package-type Image \
  --code ImageUri=876497563387.dkr.ecr.ap-northeast-1.amazonaws.com/pup-tyesdag:latest \
  --role arn:aws:iam::876497563387:role/skillswap-lambda-role \
  --timeout 30 \
  --memory-size 512 \
  --region ap-northeast-1 \
  --environment Variables='{
    "AWS_REGION":"ap-northeast-1",
    "USER_TABLE_NAME":"skillswap-users",
    "TASK_TABLE_NAME":"skillswap-tasks",
    "RATING_TABLE_NAME":"skillswap-ratings",
    "REPORT_TABLE_NAME":"skillswap-reports",
    "JWT_SECRET_KEY":"your-production-secret-key-here",
    "SESSION_EXPIRE_HOURS":"24",
    "GMAIL_EMAIL":"noreplypupskillswap@gmail.com",
    "GMAIL_APP_PASSWORD":"your-gmail-app-password",
    "DEBUG":"False"
  }'
```

### Update Environment Variables (if needed)
```bash
aws lambda update-function-configuration \
  --function-name skillswap-api \
  --region ap-northeast-1 \
  --environment Variables='{
    "AWS_REGION":"ap-northeast-1",
    "USER_TABLE_NAME":"skillswap-users",
    "TASK_TABLE_NAME":"skillswap-tasks",
    "RATING_TABLE_NAME":"skillswap-ratings",
    "REPORT_TABLE_NAME":"skillswap-reports",
    "JWT_SECRET_KEY":"your-production-secret-key-here",
    "SESSION_EXPIRE_HOURS":"24",
    "GMAIL_EMAIL":"noreplypupskillswap@gmail.com",
    "GMAIL_APP_PASSWORD":"your-gmail-app-password",
    "DEBUG":"False"
  }'
```

## Step 5: Create API Gateway

### Create REST API
```bash
# Create API
aws apigatewayv2 create-api \
  --name skillswap-api \
  --protocol-type HTTP \
  --region ap-northeast-1 \
  --target arn:aws:lambda:ap-northeast-1:876497563387:function:skillswap-api

# Get API ID from the response and save it
```

### Create Lambda Integration
```bash
# Add permission for API Gateway to invoke Lambda
aws lambda add-permission \
  --function-name skillswap-api \
  --statement-id api-gateway-invoke \
  --action lambda:InvokeFunction \
  --principal apigateway.amazonaws.com \
  --region ap-northeast-1 \
  --source-arn "arn:aws:execute-api:ap-northeast-1:876497563387:<API_ID>/*/*"
```

### Get API Gateway URL
```bash
# Get the invoke URL
aws apigatewayv2 get-apis --region ap-northeast-1 --query 'Items[?Name==`skillswap-api`].ApiEndpoint' --output text
```

## Step 6: Setup S3 Static Website

### Create S3 Bucket
```bash
# Create bucket (bucket name must be globally unique)
aws s3 mb s3://skillswap-frontend-<unique-suffix> --region ap-northeast-1

# Enable static website hosting
aws s3 website s3://skillswap-frontend-<unique-suffix> --index-document index.html --error-document index.html
```

### Configure Bucket Policy
Create `bucket-policy.json`:
```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "PublicReadGetObject",
      "Effect": "Allow",
      "Principal": "*",
      "Action": "s3:GetObject",
      "Resource": "arn:aws:s3:::skillswap-frontend-<unique-suffix>/*"
    }
  ]
}
```

Apply the policy:
```bash
aws s3api put-bucket-policy --bucket skillswap-frontend-<unique-suffix> --policy file://bucket-policy.json
```

## Step 7: Update Frontend Configuration

### Update API Base URL
Edit `frontend/js/script.js` and update the API_BASE_URL:
```javascript
// Replace this line:
const API_BASE_URL = "http://127.0.0.1:8000";

// With your API Gateway URL:
const API_BASE_URL = "https://<API_ID>.execute-api.ap-northeast-1.amazonaws.com";
```

### Upload Frontend Files
```bash
# Navigate to frontend directory
cd ../../frontend

# Sync all files to S3
aws s3 sync . s3://skillswap-frontend-<unique-suffix> --delete

# Get website URL
echo "Website URL: http://skillswap-frontend-<unique-suffix>.s3-website-ap-northeast-1.amazonaws.com"
```

## Step 8: Update Backend CORS

### Update CORS Origins
The backend needs to allow your S3 website URL. Update `backend/api/main.py`:

```python
# Update allowed_origins list to include your S3 website URL
allowed_origins = [
    "http://localhost:3000",
    "http://localhost:5500", 
    "http://127.0.0.1:5500",
    "http://localhost:8080",
    "http://127.0.0.1:8080",
    "https://pup-skillswap.vercel.app",
    "http://skillswap-frontend-<unique-suffix>.s3-website-ap-northeast-1.amazonaws.com"
]
```

### Rebuild and Redeploy Lambda
```bash
# Navigate back to backend/api
cd ../backend/api

# Rebuild image
docker build -t pup-tyesdag .
docker tag pup-tyesdag:latest 876497563387.dkr.ecr.ap-northeast-1.amazonaws.com/pup-tyesdag:latest
docker push 876497563387.dkr.ecr.ap-northeast-1.amazonaws.com/pup-tyesdag:latest

# Update Lambda function
aws lambda update-function-code \
  --function-name skillswap-api \
  --region ap-northeast-1 \
  --image-uri 876497563387.dkr.ecr.ap-northeast-1.amazonaws.com/pup-tyesdag:latest
```

## Step 9: Create DynamoDB Tables (if not exists)

### Check Existing Tables
```bash
aws dynamodb list-tables --region ap-northeast-1
```

### Create Tables (if needed)
```bash
# Users table
aws dynamodb create-table \
  --table-name skillswap-users \
  --attribute-definitions AttributeName=user_id,AttributeType=S \
  --key-schema AttributeName=user_id,KeyType=HASH \
  --billing-mode PAY_PER_REQUEST \
  --region ap-northeast-1

# Tasks table
aws dynamodb create-table \
  --table-name skillswap-tasks \
  --attribute-definitions AttributeName=task_id,AttributeType=S \
  --key-schema AttributeName=task_id,KeyType=HASH \
  --billing-mode PAY_PER_REQUEST \
  --region ap-northeast-1

# Ratings table
aws dynamodb create-table \
  --table-name skillswap-ratings \
  --attribute-definitions AttributeName=rating_id,AttributeType=S \
  --key-schema AttributeName=rating_id,KeyType=HASH \
  --billing-mode PAY_PER_REQUEST \
  --region ap-northeast-1

# Reports table
aws dynamodb create-table \
  --table-name skillswap-reports \
  --attribute-definitions AttributeName=report_id,AttributeType=S \
  --key-schema AttributeName=report_id,KeyType=HASH \
  --billing-mode PAY_PER_REQUEST \
  --region ap-northeast-1
```

## Step 10: Testing & Verification

### Test Backend API
```bash
# Test health endpoint
curl https://<API_ID>.execute-api.ap-northeast-1.amazonaws.com/health

# Test root endpoint
curl https://<API_ID>.execute-api.ap-northeast-1.amazonaws.com/
```

### Test Frontend
1. Open the S3 website URL in your browser
2. Try registering with a PUP email
3. Test the authentication flow
4. Verify task creation and viewing

### Check Lambda Logs
```bash
# View recent logs
aws logs describe-log-groups --log-group-name-prefix /aws/lambda/skillswap-api

# Get log events (replace with actual log stream name)
aws logs get-log-events --log-group-name /aws/lambda/skillswap-api --log-stream-name '<LOG_STREAM_NAME>'
```

## Common Issues & Troubleshooting

### CORS Issues
- Ensure S3 website URL is added to allowed_origins in main.py
- Check that API Gateway is properly configured
- Verify OPTIONS requests are being handled

### Lambda Function Issues
- Check CloudWatch logs for errors
- Verify environment variables are set correctly
- Ensure IAM role has proper permissions

### S3 Website Issues
- Verify bucket policy allows public read access
- Check that static website hosting is enabled
- Ensure index.html is set as index document

### DynamoDB Issues
- Verify table names match environment variables
- Check IAM permissions for DynamoDB access
- Ensure region is correct

## Security Considerations

### Production Checklist
- [ ] Change JWT_SECRET_KEY to a strong, random value
- [ ] Remove wildcard from CORS origins
- [ ] Enable HTTPS for custom domain (CloudFront + Certificate Manager)
- [ ] Set up CloudWatch monitoring and alerts
- [ ] Configure proper backup strategy for DynamoDB
- [ ] Review and minimize IAM permissions
- [ ] Enable AWS WAF for API Gateway protection

## Cost Optimization

### AWS Free Tier Usage
- Lambda: 1M requests + 400K GB-seconds per month
- API Gateway: 1M API calls per month
- S3: 5GB storage + 20K GET requests + 2K PUT requests
- DynamoDB: 25GB storage + 25 read/write capacity units

### Monitoring Costs
```bash
# Check current month costs
aws ce get-cost-and-usage \
  --time-period Start=2024-01-01,End=2024-01-31 \
  --granularity MONTHLY \
  --metrics BlendedCost \
  --group-by Type=DIMENSION,Key=SERVICE
```

## Deployment URLs Summary

After successful deployment, save these URLs:

- **API Gateway URL**: `https://<API_ID>.execute-api.ap-northeast-1.amazonaws.com`
- **Frontend URL**: `http://skillswap-frontend-<unique-suffix>.s3-website-ap-northeast-1.amazonaws.com`
- **API Documentation**: `https://<API_ID>.execute-api.ap-northeast-1.amazonaws.com/docs`

## Future Enhancements

### Optional Improvements
1. **Custom Domain**: Use Route 53 + CloudFront for custom domain
2. **HTTPS**: Add SSL certificate via Certificate Manager
3. **CI/CD**: Set up GitHub Actions for automated deployments
4. **Monitoring**: Enhanced CloudWatch dashboards and alerts
5. **Caching**: Add CloudFront caching for better performance
6. **Email**: Migrate from Gmail to full AWS SES setup

---

## Quick Reference Commands

### Redeploy Backend
```bash
cd backend/api
docker build -t pup-tyesdag .
docker tag pup-tyesdag:latest 876497563387.dkr.ecr.ap-northeast-1.amazonaws.com/pup-tyesdag:latest
docker push 876497563387.dkr.ecr.ap-northeast-1.amazonaws.com/pup-tyesdag:latest
aws lambda update-function-code --function-name skillswap-api --region ap-northeast-1 --image-uri 876497563387.dkr.ecr.ap-northeast-1.amazonaws.com/pup-tyesdag:latest
```

### Redeploy Frontend
```bash
cd frontend
aws s3 sync . s3://skillswap-frontend-<unique-suffix> --delete
```

### View Lambda Logs
```bash
aws logs tail /aws/lambda/skillswap-api --follow
```