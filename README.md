# Vercel Clone: Microservices-Based Deployment Platform

A high-performance, scalable deployment platform inspired by Vercel. This project automates the process of cloning, building, and hosting static web applications directly from GitHub repositories using a microservices architecture.

## 🚀 Key Features

- **Automated Deployment**: Clone any GitHub repository and deploy it with a single click.
- **Microservices Architecture**: Decoupled services for uploading, building, and serving content.
- **Real-time Status Tracking**: Monitor deployment progress from cloning to "Live" status.
- **Static Site Hosting**: High-speed serving of static assets directly from S3-compatible storage.
- **Custom Subdomains**: Unique URLs for every deployment based on project ID.
- **Modern UI**: A sleek, interactive dashboard built with React, Tailwind CSS, and Framer Motion.

---

## 🏗️ Architecture

The system consists of four primary components communicating via Redis and S3:

```mermaid
graph TD
    User((User)) -->|Repo URL| Frontend[Frontend - React]
    Frontend -->|POST /deploy| UploadService[Upload Service - Express]
    UploadService -->|Clone & Upload| S3[(S3/R2 Storage)]
    UploadService -->|Push ID| Redis[Redis Queue]
    
    Redis -->|Pop ID| DeployService[Deploy Service - Worker]
    DeployService -->|Download| S3
    DeployService -->|Build npm run build| DeployService
    DeployService -->|Upload Build| S3
    DeployService -->|Update Status| Redis
    
    User -->|Request project.localhost| RequestHandler[Request Handler - Proxy]
    RequestHandler -->|Fetch Static File| S3
    RequestHandler -->|Serve| User
```

### 1. Frontend (`vercel-frontend`)
A React dashboard that handles user input and provides a real-time terminal-like experience for deployment logs.

### 2. Upload Service (`vercel`)
An Express server that clones repositories from GitHub, uploads the raw source code to S3, and pushes a task to the Redis queue.

### 3. Deployment Service (`vercel-deploy`)
A worker process that consumes the Redis queue, downloads source code, installs dependencies, builds the project, and uploads the final build artifacts to S3.

### 4. Request Handler (`vercel-request-handler`)
A proxy server that intercepts requests to project subdomains and streams the corresponding files from S3 to the user.

---

## 🛠️ Tech Stack

- **Frontend**: React, TypeScript, Tailwind CSS, Framer Motion, Lucide Icons.
- **Backend**: Node.js, Express, TypeScript.
- **Storage**: AWS S3 or Cloudflare R2 (S3-compatible).
- **Messaging/State**: Redis (Queue & Hashes).
- **DevOps**: Simple-Git, Child Process execution.

---

## ⚙️ Prerequisites

Before you begin, ensure you have the following installed:
- [Node.js](https://nodejs.org/) (v18+)
- [Redis](https://redis.io/) (Running locally or via cloud)
- An S3-compatible bucket (e.g., [Cloudflare R2](https://www.cloudflare.com/products/r2/))

---

## 🚀 Getting Started

### 1. Clone the Project
```bash
git clone https://github.com/your-username/vercel-clone.git
cd vercel-clone
```

### 2. Environment Setup
You need to create a `.env` file in each of the following directories: `vercel/`, `vercel-deploy/`, and `vercel-request-handler/`.

**Example `.env` template:**
```env
AWS_ACCESS_KEY_ID=your_access_key
AWS_SECRET_ACCESS_KEY=your_secret_key
AWS_ENDPOINT=your_s3_endpoint
```

### 3. Install & Build All Services

Run the following commands in each directory:

#### **A. Upload Service**
```bash
cd vercel
npm install
npm run build
# Start service (Port 3000)
node dist/index.js
```

#### **B. Deployment Service**
```bash
cd vercel-deploy
npm install
npm run build
# Start worker
node dist/index.js
```

#### **C. Request Handler**
```bash
cd vercel-request-handler
npm install
npm run build
# Start handler (Port 3001)
node dist/index.js
```

#### **D. Frontend Dashboard**
```bash
cd vercel-frontend
npm install
# Start development server (Port 8000)
npm start
```

---

## 📂 Project Structure

```text
.
├── vercel/                # Upload Service (Express)
├── vercel-deploy/         # Deployment Worker (Node.js)
├── vercel-request-handler/ # Static File Proxy (Express)
└── vercel-frontend/       # React Dashboard
```

---

## 💡 How it works

1.  **Submission**: User enters a GitHub URL (e.g., `https://github.com/user/repo`).
2.  **Ingestion**: The **Upload Service** clones the repo into a temporary folder and uploads every file to S3 under `output/<projectId>/`.
3.  **Queuing**: The service pushes the `projectId` into a Redis list called `build-queue`.
4.  **Processing**: The **Deployment Service** pops the ID, downloads the files from S3, and runs `npm install && npm run build`.
5.  **Output**: The worker uploads the `dist` (or `build`) folder back to S3 under `dist/<projectId>/`.
6.  **Serving**: When a user visits `http://<projectId>.localhost:3001`, the **Request Handler** fetches the file from S3 and serves it.

---

