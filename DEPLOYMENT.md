# AI Shopping OS — Production Deployment Guide

This guide covers deploying **AI Shopping OS** across various target environments:
1. [Docker & Docker Compose (Recommended)](#1-docker--docker-compose-recommended)
2. [Linux VPS Deployment (Systemd + Caddy)](#2-linux-vps-deployment-ubuntu-2204--2404)
3. [Cloud PaaS (Railway / Render / Fly.io)](#3-cloud-paas-deployment-railway--render)
4. [Environment Variables Reference](#4-environment-variables-reference)
5. [Maintenance, Backups & Health Checks](#5-maintenance-backups--health-checks)

---

## 1. Docker & Docker Compose (Recommended)

Docker Compose bundles:
- **`web`**: Next.js 16 standalone server (port `3000`)
- **`ml-coordinator`**: Python 7-model coordination microservice (port `8000`)
- **`caddy`**: Reverse proxy with automatic Let's Encrypt HTTPS (ports `80` & `443`)

### Quick Start
```bash
# 1. Clone repository
git clone <your-repo-url>
cd Memory-Augmented-Multi-Agent-AI-Shopping-Assistant-

# 2. Copy and configure environment variables
cp .env.example .env
# Edit .env and enter your GEMINI_API_KEY

# 3. Deploy via helper script or docker compose
./scripts/deploy.sh
# or on Windows:
.\scripts\deploy.ps1
# or directly:
docker compose up -d --build
```

### Accessing the Application
- Web Interface: [http://localhost:3000](http://localhost:3000) (or port `80` via Caddy)
- ML Coordinator: [http://localhost:8000](http://localhost:8000)
- View logs: `docker compose logs -f web`
- Stop containers: `docker compose down`

---

## 2. Linux VPS Deployment (Ubuntu 22.04 / 24.04)

### Step 2.1: Server Prerequisites
```bash
# Update packages and install Node.js 20, Python 3, Git, and Caddy
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt update
sudo apt install -y nodejs git python3 python3-pip python3-venv caddy

# Clone repository
git clone <your-repo-url> /var/www/ai-shopping-os
cd /var/www/ai-shopping-os
```

### Step 2.2: Setup Environment & Database
```bash
cp .env.example .env
nano .env   # Fill in GEMINI_API_KEY and other credentials

# Install dependencies and sync Prisma database
npm install
npx prisma generate
npx prisma db push --accept-data-loss
npx prisma db seed

# Build Next.js standalone package
npm run build
```

### Step 2.3: Configure Systemd Service
Create `/etc/systemd/system/shopping-os.service`:
```ini
[Unit]
Description=AI Shopping OS Web Service
After=network.target

[Service]
Type=simple
User=www-data
WorkingDirectory=/var/www/ai-shopping-os
Environment=NODE_ENV=production
Environment=PORT=3000
Environment=DATABASE_URL="file:/var/www/ai-shopping-os/db/custom.db"
EnvironmentFile=/var/www/ai-shopping-os/.env
ExecStart=/usr/bin/npm run start
Restart=always
RestartSec=10

[Install]
WantedBy=multi-user.target
```

Enable and start the service:
```bash
sudo chown -R www-data:www-data /var/www/ai-shopping-os
sudo systemctl daemon-reload
sudo systemctl enable --now shopping-os
sudo systemctl status shopping-os
```

### Step 2.4: Setup Reverse Proxy & SSL (Caddy)
Edit `/etc/caddy/Caddyfile`:
```caddy
your-domain.com {
    reverse_proxy localhost:3000 {
        header_up Host {host}
        header_up X-Real-IP {remote_host}
        header_up X-Forwarded-For {remote_host}
        header_up X-Forwarded-Proto {scheme}
    }
}
```
Reload Caddy:
```bash
sudo systemctl reload caddy
```

---

## 3. Cloud PaaS Deployment (Railway / Render)

> [!IMPORTANT]
> Because SQLite relies on local disk persistence, ensure you attach a **Persistent Volume** so database state is preserved between redeployments.

### Railway
1. **New Project** → Deploy from GitHub repo.
2. In Service Settings, add a **Volume**:
   - Mount Path: `/app/db`
3. Add Environment Variables:
   - `DATABASE_URL`: `file:/app/db/custom.db`
   - `GEMINI_API_KEY`: `your-key`
   - `PORT`: `3000`
4. Set Build & Start commands:
   - **Build**: `npx prisma generate && npm run build`
   - **Start**: `npx prisma db push --accept-data-loss && npm run start`

### Render
1. Create a **Web Service** from repository.
2. Environment: `Node`.
3. Add a **Persistent Disk**:
   - Name: `shopping_data`
   - Mount Path: `/var/data`
   - Size: `1 GB`
4. Set Environment Variables:
   - `DATABASE_URL`: `file:/var/data/custom.db`
   - `GEMINI_API_KEY`: `your-key`
5. Commands:
   - **Build Command**: `npm install && npx prisma generate && npm run build`
   - **Start Command**: `npx prisma db push --accept-data-loss && npm run start`

---

## 4. Environment Variables Reference

| Variable | Description | Required? | Default |
|---|---|---|---|
| `DATABASE_URL` | SQLite database connection string | Yes | `file:./db/custom.db` |
| `GEMINI_API_KEY` | Google Gemini API key for LLM agents | Yes | (None) |
| `SERPER_API_KEY` | Serper API key for Google web search | Optional | (None) |
| `SERPAPI_API_KEY`| SerpApi key for product scraping | Optional | (None) |
| `RAPIDAPI_KEY` | RapidAPI marketplace key | Optional | (None) |
| `ML_SERVICE_URL` | URL to Python ML coordinator service | Optional | `http://127.0.0.1:8000` |
| `NODE_ENV` | Runtime environment mode | No | `production` |
| `PORT` | Listening HTTP port | No | `3000` |
| `HOSTNAME` | Listening network interface | No | `0.0.0.0` |

---

## 5. Maintenance, Backups & Health Checks

### Backing up Database
To backup user profiles, memories, and wishlists:
```bash
# Docker volume backup
docker run --rm -v shopping_os_data:/volume -v $(pwd):/backup alpine \
  tar czvf /backup/shopping_os_backup_$(date +%Y%m%d).tar.gz -C /volume .
```

### Checking Application Health
1. **HTTP Status**: Verify `GET /api/init` returns status 200 with `{ hasOnboarded: ... }`.
2. **Chat Pipeline**: Send a sample POST to `/api/chat` with `{ "message": "hello" }`.
3. **Database Health**: Run `npx prisma studio` to inspect tables visually in development.
