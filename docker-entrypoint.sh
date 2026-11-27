#!/bin/sh
set -e

echo "🚀 Starting AI Shopping OS..."

# Ensure database directory exists
mkdir -p /app/db

# Fast, zero-memory startup: Copy pre-seeded database template if missing or empty
if [ ! -s /app/db/custom.db ]; then
  if [ -s /app/prisma/db/custom.db ]; then
    echo "📦 Copying pre-seeded catalog from /app/prisma/db/custom.db to /app/db/custom.db..."
    cp /app/prisma/db/custom.db /app/db/custom.db || true
  fi
fi

PORT="${PORT:-3000}"
export PORT
export DATABASE_URL="${DATABASE_URL:-file:/app/db/custom.db}"
echo "✅ Launching Next.js standalone server immediately on port $PORT..."
exec node server.js
