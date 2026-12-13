# PushPort: Microservices-Based Deployment Platform

**PushPort** is an independent, microservices-based static deployment platform built with React, Node.js, TypeScript, Docker, Redis, Supabase, and Cloudflare R2 (S3-compatible object storage). It supports zero-account instant guest previews, email/password accounts with decoupled GitHub OAuth/PAT repository access, isolated Docker builds, per-deployment environment variables, real-time SSE build logs, grouped project build history with instant rollback, custom subdomains, and SPA fallback routing.

---

## Key Features

- **Zero-Account Guest Deploys & Account Hosting**:
  - **Guest mode (no sign-in):** Paste any public `github.com` URL and deploy with a selectable auto-expiry timer (`30 minutes` to `3 hours`, `2 deployments/day` per IP).
  - **Signed-in accounts:** Email + password login (Supabase Auth), permanent hosting by default (or optional auto-expiry up to `2 days`), `4 deployments/day` per account, and saved cloud deployment history (`deployments` + `active_aliases` in Postgres).
- **Decoupled GitHub Repo Integration (`/new`)**: Connect your GitHub account separately from login (via backend GitHub OAuth or a scoped Personal Access Token) to browse, search, filter, and deploy both public and private repositories.
- **Pre-Deploy Monorepo & Subfolder Detection**: `POST /inspect` scans `package.json` targets, classifies `frontend`, `backend`, and `other` directories, resolves default branches, and lets you target any subfolder and branch.
- **Per-Deployment Environment Variables**: Add `Secret` (never re-exposed over `GET`) or `Config` build variables before deploying or inside each deployment's detail page (`/deployments/:id`), with `.env` file import and paste support. Variables are automatically inherited on redeploy.
- **Isolated Docker Build Worker**: `vercel-deploy` builds each project inside an ephemeral, non-root Docker container (`node:22-slim` with `--cap-drop=ALL`, `--security-opt=no-new-privileges`, memory/CPU/PID caps, and single-job volume mount) — keeping host `.env` secrets and Redis completely isolated.
- **Real-Time Streaming Build Logs (Redis Pub/Sub + SSE)**: Streams timestamped `stdout`/`stderr`/system chunks over Server-Sent Events (`GET /logs/:id/stream`) with keyword search, highlighting, line numbers, fullscreen toggle, and `.txt` log download.
- **Grouped Project History, Instant Rollback & Custom Subdomains**: Multiple builds of the same project group cleanly under one row with expandable history, 1-click **Rollback / Promote**, and first-come **Custom Subdomains** (`409 Conflict` ownership lock).
- **SPA Fallback Routing & Deep R2 Cleanup**: `vercel-request-handler` serves static assets from email-isolated R2 prefixes (`users/<email>/` vs `guest/`) with automatic `index.html` fallback for extensionless SPA routes. `DELETE /deployments/:id` purges R2 source/dist folders, Redis keys/logs, and DB metadata.

---

## Architecture

PushPort consists of four decoupled services coordinated through **Redis**, **Supabase**, **Docker**, and **Cloudflare R2**:

```mermaid
graph TD
    User((User)) -->|Dashboard UI| Frontend[Frontend - React / Zustand]
    Frontend -->|Inspect, Deploy, Env, Domains| ApiService[Upload & API Service - Express :3000]
    Frontend -->|SSE GET /logs/:id/stream| ApiService
    Frontend -->|Email Auth| Supabase[(Supabase Auth & Postgres)]

    ApiService -->|Verify JWT & Metadata| Supabase
    ApiService -->|Clone & Upload source| R2[(Cloudflare R2 / S3)]
    ApiService -->|Queue, Meta, Env, TTL, Logs| Redis[(Redis: Queue, Hashes, ZSET, Pub/Sub)]

    Redis -->|brPop build-queue| Worker[Build Worker - vercel-deploy]
    Worker -->|Download source & Env| R2
    Worker -->|npm install & build in Docker| Docker[Isolated Docker Container]
    Worker -->|Stream stdout/stderr & status| Redis
    Worker -->|Upload dist/build/out| R2
    Worker -->|Atomic SET dist-prefix & alias| Redis

    Visitor((Visitor)) -->|https://alias.domain| Proxy[Request Handler - Express :3001]
    Proxy -->|Resolve alias & dist-prefix| Redis
    Proxy -->|Fetch asset / SPA index.html fallback| R2
    Proxy -->|Serve static asset| Visitor
```

### 1. Frontend (`vercel-frontend`)
React + TypeScript dashboard (`PORT=8000` locally) with Email/Password auth (`AuthModal`), guest URL modal (`ImportRepositoryModal`), dedicated `/new` GitHub repo picker, grouped project build history with rollback, per-deployment Environment Variables editor, live SSE Build Log viewer, and responsive mobile UI.

### 2. Upload, Inspection, Auth & SSE API (`vercel` — Port `3000`)
Express server handling SSRF-hardened GitHub inspection (`/inspect`), repo ingestion (`/deploy`), GitHub OAuth & PAT integration (`/github/*`), per-deployment env var APIs (`/deployments/:id/env`), ownership-verified SSE logs (`/logs/:id/stream`) and `/status`, atomic alias promotion/domain assignment, TTL cleanup (`expiring-deployments` ZSET), and full R2/Redis/DB purge (`DELETE /deployments/:id`).

### 3. Build Worker (`vercel-deploy`)
Background worker consuming `build-queue` from Redis (`brPop`), downloading sources under `users/<email>/output/<id>` or `guest/output/<id>`, building inside an isolated Docker container (with `BUILD_SANDBOX=host` option for local dev), streaming logs via Redis Pub/Sub, uploading static output (`dist/`, `build/`, `out/`) to R2, and atomically updating `dist-prefix:<id>`, `alias:<aliasId>`, and Supabase `deployments`.

### 4. Request Handler (`vercel-request-handler` — Port `3001`)
Express reverse proxy that extracts the incoming subdomain, resolves `alias:<subdomain>` and `dist-prefix:<resolvedId>` in Redis (with legacy `dist/<id>` fallback), and serves matching static files from R2 with automatic SPA `index.html` fallback for extensionless client routes.

---

## API Endpoints (`vercel` — Port `3000`)

| Method & Path | Description |
| :--- | :--- |
| `GET /deployments` | Loads signed-in user's deployments enriched with live Redis build state. |
| `POST /inspect` | Inspects a `github.com` repo or `/tree/<branch>/<subdir>` URL (`30 req/min` per IP). |
| `POST /deploy` | Validates GitHub URL, rate limits (`2/day` guest, `4/day` account), stores TTL/env vars, clones to R2, and queues build. |
| `GET /status?id=<id>` | Returns live deployment status and metadata (enforces ownership if `userId` is set). |
| `GET /logs/:id/stream` | Ownership-checked SSE stream sending `init` history, live `log` and `status` events, heartbeats, and `done`. |
| `GET /deployments/:id/env` | Returns masked `Secret` keys and readable `Config` variables for a deployment. |
| `PUT /deployments/:id/env` | Validates and saves per-deployment environment variables (`50` max, reserved keys blocked). |
| `GET /alias/:aliasId` | Returns the active deployment ID and URL for an alias. |
| `POST /deployments/:id/promote` | Atomically points `alias:<aliasId>` to `:id` after verifying ownership (**Promote** / **Instant Rollback**). |
| `POST /deployments/:id/domain` | Assigns a custom subdomain with first-come ownership lock (`409` if claimed by another user). |
| `DELETE /deployments/:id` | Recursively purges R2 source/dist prefixes, Redis keys/logs/env, and DB rows. |
| `GET /github/oauth/start` | Starts decoupled GitHub OAuth (`repo read:user`) for a signed-in PushPort user. |
| `GET /github/oauth/callback` | Exchanges GitHub code and stores repo access token in Redis (`github-token:<userId>`). |
| `POST /github/connect` | Connects GitHub repo access using a GitHub access token / PAT. |
| `GET /github/status` | Returns GitHub connection status (`connected`, `username`, `avatarUrl`). |
| `GET /github/repos` | Lists the connected user's public & private GitHub repositories. |
| `DELETE /github/disconnect` | Removes stored GitHub repository access token from Redis. |

---

## Tech Stack

- **Frontend**: React, TypeScript, Tailwind CSS, Zustand, React Router, Lucide Icons, Supabase JS
- **Backend**: Node.js 22, Express 5, TypeScript, Simple-Git, AWS SDK (`aws-sdk`), Supabase Admin SDK
- **Sandbox & Runtime**: Docker (`node:22-slim`), PM2, Nginx
- **Storage & Database**: Cloudflare R2 / AWS S3 (bucket named `vercel`), Supabase Auth & Postgres
- **Messaging & State**: Redis (Lists, Hashes, Sorted Sets, Keys, Pub/Sub)

---

## Prerequisites

- **Node.js** (v18+, tested with v22)
- **Redis** (running locally via Docker or native service on port `6379`)
- **Docker** (recommended for isolated builds, or set `BUILD_SANDBOX=host` in `vercel-deploy/.env` for local non-Docker testing)
- An **S3-compatible bucket** named `vercel` (e.g., Cloudflare R2 or AWS S3)
- A **Supabase** project configured with `supabase/schema.sql` (plus a **GitHub OAuth App** if testing OAuth repo connections)

---

## Local Getting Started

### 1. Clone the Repository
```bash
git clone https://github.com/prateek-kalwar-95/Vercel.git
cd Vercel
```

### 2. Start Redis & Configure Supabase
Start Redis locally:
```bash
docker run -d --name vercel-redis -p 6379:6379 redis
```
Run `supabase/schema.sql` in your Supabase SQL Editor.

### 3. Configure Environment Variables
Copy the provided `.env.example` files to `.env` in each directory and fill in your credentials:

- `vercel/.env` (from `vercel/.env.example`)
- `vercel-deploy/.env` (from `vercel-deploy/.env.example` — set `BUILD_SANDBOX=host` locally if you don't run Docker Desktop)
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

Open **`http://localhost:8000`** in your browser to sign up, connect GitHub (or deploy as a guest), manage environment variables, watch live SSE logs, and preview deployed apps at `http://<alias>.localhost:3001`.

---

## Project Structure

```text
.
├── supabase/                 # Postgres schema, RLS policies & triggers (schema.sql)
├── vercel/                   # Upload, Inspection, GitHub OAuth, Env & SSE API (Express :3000)
├── vercel-deploy/            # Docker-Sandboxed Build Worker & Alias Promoter (Node.js)
├── vercel-request-handler/   # Subdomain Alias Resolver, SPA Fallback & Static Proxy (Express :3001)
└── vercel-frontend/          # PushPort React Dashboard (:8000)
```
