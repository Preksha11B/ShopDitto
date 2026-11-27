#!/usr/bin/env bash
# ==============================================================================
# AI Shopping OS — Linux/macOS Deployment Script
# ==============================================================================
set -e

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

echo -e "${BLUE}======================================================${NC}"
echo -e "${BLUE}       AI Shopping OS — Deployment Automation        ${NC}"
echo -e "${BLUE}======================================================${NC}"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
cd "${ROOT_DIR}"

# 1. Check environment file
if [ ! -f .env ]; then
  if [ -f .env.example ]; then
    echo -e "${YELLOW}⚠️  No .env file found. Creating .env from .env.example...${NC}"
    cp .env.example .env
    echo -e "${GREEN}✅ Created .env. Please update it with your API keys (GEMINI_API_KEY, etc.)${NC}"
  else
    echo -e "${RED}❌ Missing .env and .env.example files!${NC}"
    exit 1
  fi
fi

# 2. Check deployment mode
MODE=${1:-"docker"}

if [ "$MODE" = "docker" ]; then
  echo -e "\n${BLUE}🐳 Mode: Docker Compose Deployment${NC}"
  
  if ! command -v docker &> /dev/null; then
    echo -e "${RED}❌ Docker is not installed or not in PATH.${NC}"
    echo -e "Please install Docker from https://docs.docker.com/engine/install/"
    exit 1
  fi

  echo -e "🚀 Building and starting containers with docker compose..."
  docker compose build
  docker compose up -d

  echo -e "\n${GREEN}======================================================${NC}"
  echo -e "${GREEN}✅ AI Shopping OS successfully deployed via Docker!${NC}"
  echo -e "${GREEN}Web App:        http://localhost:3000 (or http://localhost)${NC}"
  echo -e "${GREEN}ML Coordinator: http://localhost:8000${NC}"
  echo -e "${GREEN}======================================================${NC}"
  echo -e "View logs:      docker compose logs -f"
  echo -e "Stop services:  docker compose down"

elif [ "$MODE" = "local" ]; then
  echo -e "\n${BLUE}💻 Mode: Direct Production Build on Host${NC}"

  echo -e "📦 Installing dependencies..."
  npm install

  echo -e "⚙️  Generating Prisma client..."
  npx prisma generate

  echo -e "🗄️  Syncing database schema..."
  npx prisma db push --accept-data-loss

  echo -e "🌱 Seeding catalog data..."
  npx prisma db seed

  echo -e "🔨 Building Next.js standalone application..."
  npm run build

  echo -e "\n${GREEN}======================================================${NC}"
  echo -e "${GREEN}✅ Build complete! Launching production server...${NC}"
  echo -e "${GREEN}======================================================${NC}"
  npm run start

else
  echo -e "${RED}Unknown mode: $MODE${NC}"
  echo "Usage: ./scripts/deploy.sh [docker | local]"
  exit 1
fi
