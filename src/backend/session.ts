import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { cookies } from "next/headers";
import { db } from "@/lib/db";

export const SESSION_COOKIE = "shopditto_session";
const SESSION_SECONDS = 60 * 60 * 24;
const REMEMBERED_SESSION_SECONDS = SESSION_SECONDS * 30;
const scryptAsync = promisify(scrypt) as (password: string, salt: string, keyLength: number) => Promise<Buffer>;

export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  const derived = (await scryptAsync(password, salt, 64)).toString("hex");
  return `scrypt:${salt}:${derived}`;
}

export async function verifyPassword(password: string, storedHash: string | null) {
  if (!storedHash) return false;
  const [algorithm, salt, hash] = storedHash.split(":");
  if (algorithm !== "scrypt" || !salt || !hash) return false;
  const expected = Buffer.from(hash, "hex");
  if (expected.length === 0) return false;
  const actual = await scryptAsync(password, salt, expected.length);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function getSessionCookieOptions(remember = true, expiresAt?: Date) {
  const maxAge = remember ? REMEMBERED_SESSION_SECONDS : SESSION_SECONDS;
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge,
    expires: expiresAt ?? new Date(Date.now() + maxAge * 1000),
  };
}

export async function createAuthSession(userId: string, remember = true) {
  const token = randomBytes(32).toString("base64url");
  const maxAge = remember ? REMEMBERED_SESSION_SECONDS : SESSION_SECONDS;
  const expiresAt = new Date(Date.now() + maxAge * 1000);
  
  await db.authSession.create({
    data: { userId, tokenHash: hashToken(token), expiresAt },
  });

  const cookieOptions = getSessionCookieOptions(remember, expiresAt);

  try {
    const cookieStore = await cookies();
    cookieStore.set(SESSION_COOKIE, token, cookieOptions);
  } catch {
    // In contexts where cookies() is not directly mutable
  }

  return { token, expiresAt, cookieOptions };
}

export async function getAuthenticatedUser(request?: Request) {
  let token: string | undefined;

  // 1. Check Request headers (Bearer token or Cookie header) if available
  if (request) {
    const authHeader = request.headers.get("authorization");
    if (authHeader?.startsWith("Bearer ")) {
      token = authHeader.slice(7).trim();
    }
    if (!token) {
      const cookieHeader = request.headers.get("cookie") || "";
      const match = cookieHeader.match(new RegExp(`(?:^|;\\s*)${SESSION_COOKIE}=([^;]+)`));
      if (match) token = decodeURIComponent(match[1]);
    }
  }

  // 2. Check Next.js async cookies()
  if (!token) {
    try {
      const cookieStore = await cookies();
      token = cookieStore.get(SESSION_COOKIE)?.value;
    } catch {
      // cookieStore not available
    }
  }

  if (!token) return null;

  try {
    const session = await db.authSession.findUnique({
      where: { tokenHash: hashToken(token) },
      include: { user: true },
    });
    if (!session) return null;
    if (session.expiresAt <= new Date()) {
      try {
        await db.authSession.delete({ where: { id: session.id } });
      } catch {}
      return null;
    }
    return session.user;
  } catch (err) {
    console.error("[getAuthenticatedUser] db error:", err);
    return null;
  }
}

export async function revokeCurrentSession() {
  let token: string | undefined;
  try {
    const cookieStore = await cookies();
    token = cookieStore.get(SESSION_COOKIE)?.value;
    cookieStore.set(SESSION_COOKIE, "", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 0,
      expires: new Date(0),
    });
  } catch {}

  if (token) {
    try {
      await db.authSession.deleteMany({ where: { tokenHash: hashToken(token) } });
    } catch {}
  }

  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: 0,
    expires: new Date(0),
  };
}

export async function requireAuthenticatedUser(request?: Request) {
  const user = await getAuthenticatedUser(request);
  if (!user) throw new Error("UNAUTHENTICATED");
  return user;
}

export const DEMO_EMAIL = "shopper@aishoppingos.dev";
export const DEMO_NAME = "Alex Sharma";

// Always require genuine authentication for user operations
export async function getOrCreateDemoUser(request?: Request) {
  const authUser = await getAuthenticatedUser(request);
  if (authUser) return authUser;
  throw new Error("UNAUTHENTICATED");
}

export async function ensureDemoUser() {
  let demoUser = await db.user.findUnique({ where: { email: DEMO_EMAIL } });
  if (!demoUser) {
    demoUser = await db.user.create({
      data: {
        email: DEMO_EMAIL,
        name: DEMO_NAME,
        personaCluster: "techie",
        twinConfidence: 75,
        onboardingCompleted: true,
        onboarding: JSON.stringify({
          categories: ["laptop", "phone", "earbuds", "fashion", "watch"],
          brands: ["apple", "samsung", "sony", "lenovo", "asus"],
          budgetRange: "50000-80000",
          budgetRangeLabel: "50000-80000",
          platforms: ["amazon", "flipkart", "croma", "myntra"],
          shoppingFrequency: "monthly",
          shoppingStyle: "analytical",
          comparisonFrequency: "always",
          discountImportance: 80,
          deliverySpeed: "standard",
          techFamiliarity: "high",
          personalizationConsent: "full",
        }),
        digitalTwin: JSON.stringify({
          shoppingStyle: "analytical",
          budgetFlexibility: 0.2,
          brandLoyalty: 0.7,
          priceSensitivity: 0.6,
          reviewReliance: 0.8,
          dealSeeking: 0.75,
          preferredCategories: ["laptop", "phone", "earbuds", "fashion", "watch"],
          preferredBrands: ["apple", "samsung", "sony", "lenovo", "asus"],
          discountPreference: 70,
          purchaseConfidence: 75,
          shoppingConsistency: 80,
        }),
        memoryEnabled: true,
        personalizationEnabled: true,
      },
    });
  }
  return demoUser;
}

export async function getUserById(id: string) {
  return db.user.findUnique({ where: { id } });
}
