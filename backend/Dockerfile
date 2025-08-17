FROM python:3.12-slim

# Copy the Lambda Web Adapter
COPY --from=public.ecr.aws/awsguru/aws-lambda-adapter:0.9.1 /lambda-adapter /opt/extensions/lambda-adapter

# Set environment variables for Lambda Web Adapter
ENV PORT=8000
ENV PYTHONPATH=/var/task

# Set working directory
WORKDIR /var/task

# Copy requirements and install dependencies
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

# Copy the api directory contents to the root working directory
COPY api/ ./

# Command to run the application with Lambda Web Adapter
CMD ["python", "-m", "uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]