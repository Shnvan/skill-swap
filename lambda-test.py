#!/usr/bin/env python3
"""
Lambda Function Diagnostic Test Script
Run this to test your Lambda function and gather diagnostic information
"""

import requests
import json
import time

LAMBDA_URL = "https://alovnqyphwfh7sgab3xugdxpqm0birbo.lambda-url.ap-northeast-1.on.aws"

def test_endpoint(path="", timeout=30):
    """Test a specific endpoint and return detailed information"""
    url = f"{LAMBDA_URL}{path}"
    print(f"\n{'='*60}")
    print(f"Testing: {url}")
    print(f"{'='*60}")
    
    try:
        start_time = time.time()
        response = requests.get(url, timeout=timeout)
        end_time = time.time()
        
        print(f"✅ Status Code: {response.status_code}")
        print(f"⏱️  Response Time: {end_time - start_time:.2f} seconds")
        print(f"📦 Content Length: {len(response.content)} bytes")
        print(f"🔧 Headers: {dict(response.headers)}")
        
        if response.content:
            print(f"📄 Content Preview: {response.text[:500]}...")
            if response.headers.get('content-type', '').startswith('application/json'):
                try:
                    json_data = response.json()
                    print(f"📋 JSON Data: {json.dumps(json_data, indent=2)}")
                except:
                    print("❌ Invalid JSON response")
        else:
            print("❌ Empty response body")
            
    except requests.exceptions.Timeout:
        print(f"⏰ Request timed out after {timeout} seconds")
    except requests.exceptions.ConnectionError as e:
        print(f"🔌 Connection error: {e}")
    except requests.exceptions.RequestException as e:
        print(f"❌ Request failed: {e}")
    except Exception as e:
        print(f"💥 Unexpected error: {e}")

def main():
    """Run comprehensive Lambda function tests"""
    print("🚀 Lambda Function Diagnostic Test")
    print(f"🎯 Target: {LAMBDA_URL}")
    
    # Test different endpoints
    endpoints = [
        "",           # Root
        "/health",    # Health check
        "/docs",      # API documentation
        "/openapi.json",  # OpenAPI spec
    ]
    
    for endpoint in endpoints:
        test_endpoint(endpoint)
    
    print(f"\n{'='*60}")
    print("🏁 Test completed!")
    print("💡 If all tests fail, check:")
    print("   1. Lambda function deployment status")
    print("   2. Environment variables configuration") 
    print("   3. CloudWatch logs for errors")
    print("   4. Lambda memory and timeout settings")

if __name__ == "__main__":
    main()