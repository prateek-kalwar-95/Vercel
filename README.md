# Pushport: Microservices-Based Deployment Platform

**Pushport** is a microservices-based static deployment platform built with React, Node.js, TypeScript, Redis, and S3-compatible object storage (Cloudflare R2 / AWS S3). It supports monorepo folder detection, real-time streaming build logs over Server-Sent Events (SSE), atomic alias-based redeploys with zero downtime, instant rollbacks, custom subdomains, and full storage cleanup.

---

## Key Features

- **Monorepo & Subfolder Detection**: Paste any GitHub repository URL or `/tree/<branch>/<subdir>` link. `POST /inspect` scans `package.json` files, classifies `frontend`, `backend`, and `other` directories, and lets you choose the target root directory and branch.
- **Real-Time Streaming Build Logs (Redis Pub/Sub + SSE)**: `vercel-deploy` streams `stdout`/`stderr` chunks and stage events into Redis Lists and Pub/Sub channels, while `GET /logs/:id/stream` replays history and streams live terminal output to the dashboard via SSE.
- **Zero-Downtime Atomic Redeploys**: Redeploying fetches the latest GitHub commit and builds into a new snapshot ID while the existing live URL continues serving the previous build. Once artifacts succeed, Redis atomically updates `alias:<subdomain>` to the new build.
- **Instant Rollback, Promote & Custom Subdomains**: Switch `alias:<subdomain>` between live builds in milliseconds (`POST /deployments/:id/promote`) or bind custom `<subdomain>` aliases (`POST /deployments/:id/domain`).
- **Auto-Detected Build Output**: Supports Vite (`dist/`), Create React App (`build/`), static exports (`out/`), and plain static HTML sites (`index.html`).
- **Full Deployment Deletion**: `DELETE /deployments/:id` recursively purges `output/<id>/` and `dist/<id>/` from S3/R2 and cleans up Redis metadata, logs, and active alias pointers.
- **Developer-Focused UI**: Monochrome dark interface built with Geist Sans/Mono, `/` search shortcut, status/sort filters, live log search, log `.txt` download, fullscreen log viewer, and history-safe navigation.

---

## Architecture

Pushport consists of four decoupled services coordinated through **Redis** and **S3/R2**:

```mermaid
graph TD
    User((User)) -->|Dashboard UI| Frontend[Frontend - React / Zustand]
    Frontend -->|POST /inspect, POST /deploy| ApiService[Upload & API Service - Express :3000]
    Frontend -->|SSE GET /logs/:id/stream| ApiService
    Frontend -->|POST /promote, /domain, DELETE| ApiService

    ApiService -->|Clone & Upload source| R2[(Cloudflare R2 / S3)]
    ApiService -->|Queue ID, Meta & Logs| Redis[(Redis: Queue, Hashes, Pub/Sub, Aliases)]

    Redis -->|brPop build-queue| Worker[Build Worker - vercel-deploy]
    Worker -->|Download source| R2
    Worker -->|npm install & build in rootDir| Worker
    Worker -->|Stream stdout/stderr & status| Redis
    Worker -->|Upload dist/build/out| R2
    Worker -->|Atomic SET alias:id| Redis

    Visitor((Visitor)) -->|https://alias.domain| Proxy[Request Handler - Express :3001]
    Proxy -->|Resolve GET alias:subdomain| Redis
    Proxy -->|Fetch dist/resolvedId/file| R2
    Proxy -->|Serve static asset| Visitor
```

### 1. Frontend (`vercel-frontend`)
React + TypeScript dashboard (`PORT=8000` locally) featuring the Deployments table, Import Git Repository modal with folder detection, Deployment Details timeline, and live SSE Build Log viewer.

### 2. Upload, Inspection & SSE API (`vercel` — Port `3000`)
Express server handling GitHub repo inspection (`/inspect`), async repo ingestion into S3/R2 (`/deploy`), Redis queue dispatch, multiplexed SSE log streaming (`/logs/:id/stream`), alias promotion/rollback (`/deployments/:id/promote`), custom domain assignment (`/deployments/:id/domain`), and R2/Redis cleanup (`DELETE /deployments/:id`).

### 3. Build Worker (`vercel-deploy`)
Background worker consuming `build-queue` from Redis (`brPop`), downloading source files from S3/R2, executing `npm install && npm run build` inside the selected `rootDir`, streaming build output to Redis Pub/Sub, uploading static output (`dist/`, `build/`, `out/`), and atomically promoting `alias:<aliasId>` on success.

### 4. Request Handler (`vercel-request-handler` — Port `3001`)
Express reverse proxy that extracts the incoming subdomain, resolves `alias:<subdomain>` in Redis (falling back to the subdomain ID), and serves the matching static assets from `dist/<resolvedId>/` in S3/R2.

---

## API Endpoints (`vercel` — Port `3000`)

| Method & Path | Description |
| :--- | :--- |
| `POST /inspect` | Inspects a GitHub repo or `/tree/<branch>/<subdir>` URL and returns detected `package.json` projects. |
| `POST /deploy` | Validates input, creates deployment metadata, returns `202` with `{ id, aliasId }`, and runs async clone + S3 upload + queue push. |
| `GET /status?id=<id>` | Returns current deployment status, `rootDir`, `branch`, `aliasId`, `activeDeploymentId`, `duration`, `url`, and `error`. |
| `GET /logs/:id/stream` | SSE stream sending `init` (history + state), live `log` and `status` events, heartbeats, and `done`. |
| `GET /alias/:aliasId` | Returns the active deployment ID and URL for an alias. |
| `POST /deployments/:id/promote` | Atomically points `alias:<aliasId>` to `:id` (powers **Promote** and **Instant Rollback**). |
| `POST /deployments/:id/domain` | Assigns a custom subdomain alias to a live deployment (`Assign Domain`). |
| `DELETE /deployments/:id` | Deletes `output/<id>/` and `dist/<id>/` from S3/R2 and removes Redis state/logs/alias. |

---

## Tech Stack

- **Frontend**: React, TypeScript, Tailwind CSS, Zustand, React Router, Lucide Icons
- **Backend**: Node.js, Express 5, TypeScript, Simple-Git, AWS SDK (`aws-sdk`)
- **Storage**: Cloudflare R2 or AWS S3 (bucket named `vercel`)
- **Messaging & State**: Redis (Lists, Hashes, Keys, Pub/Sub)

---

## Prerequisites

- **Node.js** (v18+, tested with v22)
- **Redis** (running locally via Docker or native service on port `6379`)
- An **S3-compatible bucket** named `vercel` (e.g., Cloudflare R2 or AWS S3)

---

## Local Getting Started

### 1. Clone the Repository
```bash
git clone https://github.com/prateek-kalwar-95/Vercel.git
cd Vercel
```

### 2. Start Redis
Using Docker:
```bash
docker run -d --name vercel-redis -p 6379:6379 redis
```

### 3. Configure Environment Variables
Copy the provided `.env.example` files to `.env` in each directory and add your S3/R2 credentials:

- `vercel/.env` (from `vercel/.env.example`)
- `vercel-deploy/.env` (from `vercel-deploy/.env.example`)
- `vercel-request-handler/.env` (from `vercel-request-handler/.env.example`)
- `vercel-frontend/.env` (from `vercel-frontend/.env.example`)

### 4. Install, Build & Run All Services

Open 4 terminals:

#### A. Upload & SSE API (`vercel` — Port `3000`)
```bash
cd vercel
npm install
npm run build
node dist/index.js
```

#### B. Build Worker (`vercel-deploy`)
```bash
cd vercel-deploy
npm install
npm run build
node dist/index.js
```

#### C. Request Handler (`vercel-request-handler` — Port `3001`)
```bash
cd vercel-request-handler
npm install
npm run build
node dist/index.js
```

#### D. Frontend Dashboard (`vercel-frontend` — Port `8000`)
```bash
cd vercel-frontend
npm install
npm start
```

Open **`http://localhost:8000`** in your browser to inspect repositories, deploy builds, watch live SSE logs, and preview deployed apps at `http://<alias>.localhost:3001`.

---

## Project Structure

```text
.
├── vercel/                   # Upload, Inspection, Alias & SSE Streaming API (Express :3000)
├── vercel-deploy/            # Build Worker & Atomic Alias Promoter (Node.js)
├── vercel-request-handler/   # Subdomain Alias Resolver & Static Proxy (Express :3001)
└── vercel-frontend/          # Pushport React Dashboard (:8000)
```
