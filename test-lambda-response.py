#!/usr/bin/env python3
"""
Test what your Lambda function is actually returning
"""

import requests
import json

LAMBDA_URL = "https://alovnqyphwfh7sgab3xugdxpqm0birbo.lambda-url.ap-northeast-1.on.aws"

def test_response():
    """Test what the Lambda function actually returns"""
    print("Testing Lambda Response...")
    print(f"URL: {LAMBDA_URL}")
    print("=" * 60)
    
    try:
        response = requests.get(LAMBDA_URL, timeout=30)
        
        print(f"Status Code: {response.status_code}")
        print(f"Content Length: {len(response.content)} bytes")
        print(f"Content-Type: {response.headers.get('content-type', 'Not set')}")
        print(f"All Headers: {dict(response.headers)}")
        
        print("\nRaw Content:")
        print(f"Bytes: {response.content}")
        print(f"Text: '{response.text}'")
        
        if response.text.strip():
            print("\nResponse has content!")
            try:
                json_data = response.json()
                print(f"JSON: {json.dumps(json_data, indent=2)}")
            except:
                print("Not valid JSON")
        else:
            print("\nPROBLEM: Response is empty!")
            
    except Exception as e:
        print(f"Error: {e}")

if __name__ == "__main__":
    test_response()