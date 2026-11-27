import { PrismaClient } from '../../node_modules/.prisma-shopditto'

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined
}

export const db =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === 'development' ? ['query', 'error', 'warn'] : ['error', 'warn'],
  })

// Ensure single instance across entire process in all environments (prevents SQLite locking)
globalForPrisma.prisma = db

// Enable SQLite Write-Ahead Logging (WAL) and 10s busy timeout for high concurrency
if (typeof window === 'undefined') {
  db.$queryRawUnsafe('PRAGMA journal_mode = WAL;')
    .then(() => db.$queryRawUnsafe('PRAGMA busy_timeout = 10000;'))
    .then(() => db.$queryRawUnsafe('PRAGMA synchronous = NORMAL;'))
    .catch((err) => {
      console.warn('[db] SQLite PRAGMA initialization notice:', err?.message || err)
    })
}