#!/bin/sh
set -e

echo "🚀 Starting AI Shopping OS..."

# Ensure database directory exists
mkdir -p /app/db

# Check if SQLite database file exists; if not, push schema and seed
if [ ! -f /app/db/custom.db ]; then
  echo "📦 First-time setup: Initializing SQLite database at /app/db/custom.db..."
  if [ -f /app/prisma/schema.prisma ]; then
    echo "⚙️ Pushing Prisma schema..."
    npx prisma db push --accept-data-loss || true
    echo "🌱 Seeding initial product catalog..."
    npx prisma db seed || true
  fi
fi

echo "✅ Database ready. Launching Next.js standalone server on port ${PORT:-3000}..."
exec node server.js
