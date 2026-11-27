# ==============================================================================
# AI Shopping OS — Production Multi-Stage Dockerfile
# Optimized for Next.js 16 (App Router, Standalone Output) + Prisma 6
# ==============================================================================

FROM node:20-alpine AS base
RUN apk add --no-cache libc6-compat openssl
WORKDIR /app

# ──────────────────────────────────────────────────────────────────────────────
# 1. Dependencies Stage
# ──────────────────────────────────────────────────────────────────────────────
FROM base AS deps
COPY package.json package-lock.json* ./
COPY prisma ./prisma/
RUN npm ci || npm install

# ──────────────────────────────────────────────────────────────────────────────
# 2. Build Stage
# ──────────────────────────────────────────────────────────────────────────────
FROM base AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .

# Generate Prisma client (.prisma-shopditto)
RUN npx prisma generate

# Build standalone production bundle
ENV NEXT_TELEMETRY_DISABLED=1
ENV NODE_ENV=production
RUN npm run build

# ──────────────────────────────────────────────────────────────────────────────
# 3. Production Runner Stage
# ──────────────────────────────────────────────────────────────────────────────
FROM base AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME="0.0.0.0"
ENV DATABASE_URL="file:/app/db/custom.db"

# Install Prisma CLI globally for entrypoint schema push & seeding
RUN npm install -g prisma@6.11.1

# Security: non-root user
RUN addgroup --system --gid 1001 nodejs && \
    adduser --system --uid 1001 nextjs

# Copy standalone distribution and static assets
COPY --from=builder /app/public ./public
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static
COPY --from=builder /app/prisma ./prisma
COPY docker-entrypoint.sh ./docker-entrypoint.sh
RUN chmod +x ./docker-entrypoint.sh

# Prepare database mount directory with proper permissions
RUN mkdir -p /app/db && chown -R nextjs:nodejs /app/db /app

USER nextjs

EXPOSE 3000

ENTRYPOINT ["./docker-entrypoint.sh"]
