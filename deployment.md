Complete Note-Taking App Setup Guide
Getting your development environment ready means installing four key tools: Python, Git, Docker, and Bun. Each one plays a crucial role in building and running your note-taking app.

Github Repository: https://github.com/egg-lou/solar-power-hackathon-workshop.git 
Core Tools Installation
Python Installation
Start with Python 3.12.0 from the official website at https://www.python.org/downloads/release/python-3120/. During installation, make sure you check the box that says "Add to PATH" — this step is critical for running Python from anywhere on your system. Once installed, you can verify it worked by opening your terminal and typing python --version. The system should display the Python version number.
Git Setup
Git handles version control for your project. Follow the installation guide at https://github.com/git-guides/install-git to get it set up on your operating system. After installation, confirm everything works by running git --version in your terminal.
Docker Desktop Installation
Docker creates containers that package your app with all its dependencies. The installation process depends on your operating system:

For Windows users, head to https://docs.docker.com/desktop/setup/install/windows-install/ and follow the setup process. Mac users should visit https://docs.docker.com/desktop/setup/install/mac-install/ for their specific instructions. Linux users can find their installation guide at https://docs.docker.com/desktop/setup/install/linux/.

Docker Desktop includes all the configuration needed to run Docker Engine properly. Once installed, verify it's working with docker --version.
Bun Installation
Bun serves as your JavaScript runtime and package manager. Visit https://bun.sh/ and follow the installation instructions for your operating system. After installation, confirm it works by running bun --version in your terminal.
AWS CLI Installation
The AWS CLI lets you interact with Amazon Web Services from your command line. Choose the right installation guide for your system:

Windows: https://docs.aws.amazon.com/cli/v1/userguide/install-windows.html Mac: https://docs.aws.amazon.com/cli/v1/userguide/install-macos.html Linux: https://docs.aws.amazon.com/cli/v1/userguide/install-linux.html
Project Setup
Initial Repository Setup
First, open Docker Desktop and let it run in the background — minimize it but keep it running since we'll need it for containerization later.

Open your browser, go to GitHub, and create a new repository. Name it something descriptive like "note-taking-app" and add a brief description. Once created, copy the clone link from the repository page.
Local Development Environment
Open your command prompt or terminal and run these commands:

git clone <your-clone-link>

cd <your-project-name>

code .

This opens your IDE (VS Code, Cursor, PyCharm, or whatever you prefer). Once your IDE loads, create two folders in your project root: api for backend code and web for frontend code.
Backend API Setup
Navigate to the API directory and set up your Python virtual environment:



python -m venv .venv

.\.venv\Scripts\activate  # On Windows

source .venv/bin/activate  # On Mac/Linux

Create a requirements.txt file in the api folder and add these dependencies:

fastapi==0.104.1

uvicorn[standard]==0.24.0

boto3==1.34.0

python-multipart==0.0.6

mangum==0.17.0

These versions work perfectly with AWS Lambda deployment — tested and proven in production environments.

After saving the requirements file, install the dependencies:

pip install -r requirements.txt
Frontend Web Setup
Navigate to the web directory and initialize your frontend project:

cd ../web

bun create @tanstack/router

Follow the prompts to set up your React application with TanStack Router. This gives you a solid foundation for building your note-taking interface.

Install additional dependencies you'll need:

bun add lucide-react @tanstack/react-query axios
Final Verification
Test that everything installed correctly by running these commands in your terminal:

python --version    # displays your Python version

git --version       # shows your Git version

docker --version    # confirms Docker is ready

bun --version       # verifies Bun installation

When all four commands return version numbers, you're ready to start building your note-taking app.
Next Steps
Now you have a complete development environment with separate backend and frontend directories. Your Python virtual environment is active and ready for FastAPI development. Your React frontend is initialized with TanStack Router for navigation.

The backend will handle note storage, image uploads, and API endpoints. The frontend will provide the user interface for creating, editing, and managing notes. Docker will containerize everything for easy deployment to AWS Lambda.

Time to start coding — your note-taking app awaits!

AWS configure 




AWS GUIDES
Amazon Simple Storage Service

What is Amazon S3
Amazon S3 (Simple Storage Service) is an object storage service offered by Amazon Web Services. It provides highly scalable, durable, and available storage for virtually any type of data, accessible from anywhere on the internet. Instead of traditional file systems, S3 stores data as "objects" within "buckets." An object can be any file (images, videos, documents, backups, etc.) and its associated metadata. Buckets are simply containers for these objects. S3 offers various storage classes optimized for different access patterns and cost requirements, from frequently accessed data to long-term archives.
Use Cases of Amazon S3
Static Website Hosting: S3 can directly host static websites, offering a cost-effective and scalable solution for web content.
Data Lakes and Big Data Analytics: It's an ideal foundation for building data lakes, allowing organizations to store vast amounts of structured and unstructured data for analysis with various analytics services.
Backup and Disaster Recovery: S3 is widely used for backing up critical data and creating robust disaster recovery solutions due to its high durability and replication features.
Archiving: S3 Glacier storage classes provide extremely low-cost storage for long-term archiving of data that is rarely accessed but needs to be retained for compliance or historical purposes.
Cloud-Native Application Storage: Developers use S3 to store user-generated content, media files, and other data for their cloud-native applications, benefiting from its scalability and easy integration with other AWS services.
Content Distribution: S3 can serve as the origin for Content Delivery Networks (CDNs) like Amazon CloudFront, speeding up content delivery to users globally.

Create a S3 Bucket?

First head over to the search bar and type ‘s3’ the first result is the one to click

Next, you will be greeted by the S3 Dashboard. Here you can see different buckets created. 

To create a bucket, click the create bucket orange button then it will redirect you to the bucket configuration screen.
In here you can set the bucket type, make sure that you use select the ‘General Purpose’. After that, you can set a name for your bucket. Note that bucket names are worldwide which means you need to get creative when creating a name for your bucket.



Next here is that you will see a the block public access settings for this bucket, for our use case we will just upload ‘allowable’ public files that we can use and easily download for our application since in the real-world we technically use a cloud delivery network service for this one but for us we just ‘uncheck’ the block all public access and check the acknowledgement.

The rest of the configuration just leave default…

Click the orange create bucket button.




IMPORTANT NOTE!
Although we allow the bucket to be publicly accessible, it doesn’t mean that all the objects inside of it will be publicly accessible. So, we need to set a permission that allows us to get the contents of the buckets publicly.



Head over to the permissions tab inside your bucket and scroll down until you see the bucket policy card.

Here is the bucket policy which means we allow everything inside the note-images-bucket-sph bucket to be get only not create, update, or delete objects inside the bucket.


Here is the policy: feel free to copy it and make sure to change the “<bucket_name” to the name of your bucket.
{
	"Version": "2012-10-17",
	"Statement": [
		{
			"Effect": "Allow",
			"Principal": {
				"AWS": "*"
			},
			"Action": "s3:GetObject",
			"Resource": "arn:aws:s3:::<bucket_name>/*"
		}
	]
}




After editing, click the save changes button and you should be able to view your objects using the object url.

Congratulations You’ve Successfully Created an Amazon S3 Bucket!




Amazon DynamoDB

What is Amazon DynamoDB
Amazon DynamoDB is a fast, flexible, and fully managed NoSQL database service that supports key-value and document data models. It's designed to provide single-digit millisecond performance at any scale, making it ideal for applications that require high concurrency, low latency, and automatic scaling without operational overhead. As a serverless database, you don't need to provision, patch, or manage servers.
Use Cases of Amazon DynamoDB
Internet-Scale Applications: DynamoDB is well-suited for applications that need to handle millions of requests per second and support millions of concurrent users, such as online gaming, ad tech, and e-commerce platforms.
User Profile and Session Management: It's commonly used to store user profiles, session data, and personalization settings for web and mobile applications due to its high performance and scalability.
Gaming Platforms: DynamoDB is popular in the gaming industry for storing player data, game states, leaderboards, and session history, supporting millions of concurrent players.
IoT (Internet of Things) Data: It's an excellent choice for collecting and storing sensor data, device configurations, and real-time telemetry from IoT devices due to its ability to handle high ingest rates.
Real-time Analytics: DynamoDB Streams can be used with AWS Lambda to build real-time analytics solutions, processing data changes as they occur.
Microservices Data Storage: It serves as a highly performant and scalable database for individual microservices that require fast access to their specific data.

Create a DynamoDB Table

First head over to the search bar and type ‘dynamoDB’ the first result is the one to click

In here, you are greeted by the dynamodb dashboard in which you can view the tables created

To create a table, click the create table button on the previous picture and you will be welcomed by the table creation page. You can give your table a unique descriptive name. Also, here you can define what will be the partition key or in sql terms the primary key that will be used in the table. This is the only one that you need to define since this is a nosql database.

Scroll down to the bottom and leave everything with the default settings, then hit the create table button

Explore Your DynamoDB Table

Click the table you just created and you can view the items by clicking the explore table items button




Congratulations You’ve Successfully Created an Amazon DynamoDB Table!




AWS Lambda

What is AWS Lambda
AWS Lambda is a serverless compute service that allows you to run code without provisioning or managing servers. You simply upload your code, and Lambda automatically executes it in response to events, managing all the underlying compute resources, including server and operating system maintenance, capacity provisioning, automatic scaling, and logging. You only pay for the compute time your code consumes, making it highly cost-effective for event-driven and intermittent workloads.
Use Cases of AWS Lambda
Serverless APIs: Lambda can be used with Amazon API Gateway to build scalable and cost-effective serverless APIs that respond to HTTP requests.
Data Processing: It's excellent for event-driven data processing, such as resizing images uploaded to S3, transforming data in DynamoDB streams, or processing log files.
Backend for Mobile and Web Applications: Lambda can power the backend logic for mobile and web applications, handling user authentication, data storage, and other application functions.
Real-time File Processing: Trigger Lambda functions when files are uploaded to S3 to perform actions like data validation, format conversion, or content analysis.
Automated IT Operations: Use Lambda to automate various administrative tasks, such as stopping EC2 instances at night, cleaning up old resources, or sending notifications based on CloudWatch alarms.
Chatbots and Voice Assistants: Lambda functions can serve as the backend logic for conversational interfaces, integrating with services like Amazon Lex or Alexa.








Create a Container-Based Lambda
Before you create a lambda make sure that you have already created a private ECR Repository and already pushed a docker image.


Search for Lambda in the search bar, click the first result

Click the create function button to create your first lambda function

Choose the container image and give your function a name, next is to choose the container image uri in which we will use the image we pushed to Amazon ECR in the ECR guideline

Search for the repository, do note that it will only get private repositories.

Select the image with the latest tag 

For the architecture, leave it default to x86_64 but if you are using a mac with arm based chip choose arm64. Also, for the function role click Use an existing role and then search for the role with ‘sph-role’ as it contains the permissions for lambda to connect with dynamodb and s3.

Choose sph-role

Enable function url, and choose NONE for the auth type

Leave the rest in default and then click Create Function


After clicking create function, it will deploy your lambda function. Use the url from the function url as it will be the api endpoint that you can use.

Additional Configurations
Adding an Environment Variable
If you need to have environment variables to be used by your lambda. Make sure that your code reads from the dotenv.load(). You can add Key-Value pairs for this lambda


Adding More Memory and Timeout

You can adjust the timeout for the lambda function if your lambda timeouts but make sure to not set it to the max which is 15mins make it small only. If your lambda runs out of memory you can add more memory max is 512mb as it can run smoothly already just with 512mb but you can go smaller if you have a very optimized code and doesn’t require a lot of ram.
Congratulations You’ve Successfully Created a Container-Based Lambda!



Amazon Elastic Container Registry

What is Amazon ECR
Amazon Elastic Container Registry (ECR) is a fully managed Docker container registry service that makes it easy for developers to store, manage, and deploy Docker container images. ECR provides a secure, highly available, and scalable repository for your container images, integrating seamlessly with other AWS services like Amazon ECS (Elastic Container Service), Amazon EKS (Elastic Kubernetes Service), and Amazon Lambda.
Use Cases of Amazon ECR
Containerized Application Deployment: ECR is the primary place to store Docker images for applications that will be deployed on container orchestration services like Amazon ECS or Amazon EKS.
Microservices Architectures: It helps manage and deploy a multitude of microservices by providing a centralized and versioned repository for each service's container image.
CI/CD Pipelines: ECR is a crucial component in Continuous Integration and Continuous Delivery (CI/CD) pipelines, enabling automated building, testing, and deployment of containerized applications.
Image Versioning and Rollback: ECR allows for versioning and tagging of container images, making it easy to track changes, manage different versions of an application, and roll back to previous versions if needed.
Security and Compliance for Container Images: ECR offers built-in security features like vulnerability scanning (through integration with Amazon Inspector) and integrates with AWS IAM for fine-grained access control to your container images.
Storing Private Docker Images: It provides private repositories to securely store your proprietary Docker images, ensuring only authorized users or services can access them.

Create an Amazon ECR Repository 

Search for ecr in the search bar, click the first result


Head over to private repositories, then click Create Repository. This is an important step since we will not be able to select a repository if it is public so make sure you create it inside the private repositories

Here choose a name for the name of the private repository and then leave the rest of configuration to default

How to Upload a Docker Image to ECR?

Click the repository you just created

Here just click the View push commands and it will guide you what commands you need to run to push the image

Important Note: 
Before running any of the commands make sure that you have set up your AWS CLI and have run the export AWS_PROFILE=<profile_name> so that it knows which credentials to use. Below are the sample commands that AWS ECR provides. If you are on windows, please use Git Bash instead of Powershell as powershell comes with a lot of problems. If you are using Git Bash, Mac, or Linux please use the commands for the Mac/Linux Commands



You should see the image you pushed here using the commands
Congratulations You’ve Successfully Created an Amazon ECR Repository and Pushed a Docker Image!



Deploy a React SPA Web Application (Static Websites) to Amazon S3

To get started, we need first to create a bucket. Please check the S3 Guide Tab and then come back here if you have already created an s3 bucket.

Important Note!
Before proceeding please know that deploying a web application Amazon S3 means that you can’t deploy web applications that need servers like Django, FastAPI, Laravel, or NextJS and many more. It doesn’t support backend features like running code, handling forms, or connecting to databases.

To make an S3 Bucket Host a Static Website we just need to enable the static website hosting configuration

Note: 
This setup is designed for a React + Vite Application






Congratulations You’ve Successfully Deployed a Static Website using Amazon S3!



Deploy FastAPI to AWS Lambda

Please check out the ECR Guide Tab on how to create an Amazon ECR Repository and how to push your built docker image.

After that, Please checkout the Lambda Guide Tab on how to create a container-based lambda function 

Congratulations You’ve Successfully Created a Container-Based API Lambda!







Use bash


aws configure --profile=sph


cat ~/.aws/credentials


aws s3 ls


export AWS_PROFILE=sph


# Setup AWS


https://docs.google.com/document/d/1e09_dSMDZn_ToW4BED704Ac2IUd9nrcJRJR6qAow3zo/edit?tab=t.n4azyi2x6s4d


1) Create DynamoDB
- partition key=`id`
2) Create S3
- Don't forget policy, baguhin bucket name. Go to Permissions, change bucket settings


Then code muna, setup FastAPI app


3) Setup ECR
- Andon lahat ng command
- default


4) Setup Lambda
- Container Image
- Input function name, browse container image URI
- x86_64
- Use an existing role then choose sph-role
- buffered
- check api endpoint


if may error, check cloudwatch


4) Check API
/docs


5) Deploy frontend
cd web
bun install
bun run dev
ctrl + c
bun run build


Go to s3 bucket
Open file explorer, add all contents of dist folder to s3


Properties s3
static website hosting
edit
Enable
Host a static website
index.html both index, errror



