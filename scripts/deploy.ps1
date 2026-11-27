# ==============================================================================
# AI Shopping OS — Windows PowerShell Deployment Script
# ==============================================================================
param (
    [ValidateSet("docker", "local")]
    [string]$Mode = "docker"
)

$ErrorActionPreference = "Stop"

Write-Host "======================================================" -ForegroundColor Cyan
Write-Host "       AI Shopping OS — Deployment Automation        " -ForegroundColor Cyan
Write-Host "======================================================" -ForegroundColor Cyan

$RootDir = Split-Path -Parent $PSScriptRoot
Set-Location $RootDir

# 1. Check environment file
if (-not (Test-Path ".env")) {
    if (Test-Path ".env.example") {
        Write-Host "⚠️  No .env file found. Creating .env from .env.example..." -ForegroundColor Yellow
        Copy-Item ".env.example" ".env"
        Write-Host "✅ Created .env. Please update it with your API keys (GEMINI_API_KEY, etc.)" -ForegroundColor Green
    } else {
        Write-Host "❌ Missing .env and .env.example files!" -ForegroundColor Red
        exit 1
    }
}

if ($Mode -eq "docker") {
    Write-Host "`n🐳 Mode: Docker Compose Deployment" -ForegroundColor Cyan
    
    if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
        Write-Host "❌ Docker is not installed or not in PATH." -ForegroundColor Red
        Write-Host "Please install Docker Desktop: https://www.docker.com/products/docker-desktop/"
        exit 1
    }

    Write-Host "🚀 Building and starting containers with docker compose..."
    docker compose build
    docker compose up -d

    Write-Host "`n======================================================" -ForegroundColor Green
    Write-Host "✅ AI Shopping OS successfully deployed via Docker!" -ForegroundColor Green
    Write-Host "Web App:        http://localhost:3000 (or http://localhost)" -ForegroundColor Green
    Write-Host "ML Coordinator: http://localhost:8000" -ForegroundColor Green
    Write-Host "======================================================" -ForegroundColor Green
    Write-Host "View logs:      docker compose logs -f"
    Write-Host "Stop services:  docker compose down"

} elseif ($Mode -eq "local") {
    Write-Host "`n💻 Mode: Direct Production Build on Host" -ForegroundColor Cyan

    Write-Host "📦 Installing dependencies..."
    npm install

    Write-Host "⚙️  Generating Prisma client..."
    npx prisma generate

    Write-Host "🗄️  Syncing database schema..."
    npx prisma db push --accept-data-loss

    Write-Host "🌱 Seeding catalog data..."
    npx prisma db seed

    Write-Host "🔨 Building Next.js standalone application..."
    npm run build

    Write-Host "`n======================================================" -ForegroundColor Green
    Write-Host "✅ Build complete! Launching production server..." -ForegroundColor Green
    Write-Host "======================================================" -ForegroundColor Green
    npm run start
}
