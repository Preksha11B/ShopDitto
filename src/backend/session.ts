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

export async function createAuthSession(userId: string, remember = true) {
  const token = randomBytes(32).toString("base64url");
  const maxAge = remember ? REMEMBERED_SESSION_SECONDS : SESSION_SECONDS;
  const expiresAt = new Date(Date.now() + maxAge * 1000);
  await db.authSession.create({
    data: { userId, tokenHash: hashToken(token), expiresAt },
  });
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge,
  });
}

export async function getAuthenticatedUser() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) return null;

  const session = await db.authSession.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { user: true },
  });
  if (!session) return null;
  if (session.expiresAt <= new Date()) {
    await db.authSession.delete({ where: { id: session.id } });
    return null;
  }
  return session.user;
}

export async function revokeCurrentSession() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (token) {
    await db.authSession.deleteMany({ where: { tokenHash: hashToken(token) } });
  }
  cookieStore.set(SESSION_COOKIE, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}

export async function requireAuthenticatedUser() {
  const user = await getAuthenticatedUser();
  if (!user) throw new Error("UNAUTHENTICATED");
  return user;
}

export const DEMO_EMAIL = "shopper@aishoppingos.dev";
export const DEMO_NAME = "Alex Sharma";

export async function getOrCreateDemoUser() {
  const authUser = await getAuthenticatedUser();
  if (authUser) return authUser;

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

    try {
      await db.memory.createMany({
        data: [
          {
            userId: demoUser.id,
            type: "long_term",
            category: "brand",
            key: "preferred_brands",
            value: JSON.stringify(["apple", "samsung", "sony", "lenovo", "asus"]),
            confidence: 85,
            source: "onboarding",
          },
          {
            userId: demoUser.id,
            type: "long_term",
            category: "category",
            key: "preferred_categories",
            value: JSON.stringify(["laptop", "phone", "earbuds", "fashion", "watch"]),
            confidence: 85,
            source: "onboarding",
          },
          {
            userId: demoUser.id,
            type: "long_term",
            category: "budget",
            key: "budget_range",
            value: "70000",
            confidence: 80,
            source: "onboarding",
          },
        ],
      });
    } catch {
      // ignore duplicate seed
    }
  }

  if (!demoUser.personaCluster || !demoUser.onboarding) {
    demoUser = await db.user.update({
      where: { id: demoUser.id },
      data: {
        personaCluster: demoUser.personaCluster || "techie",
        twinConfidence: demoUser.twinConfidence || 75,
        onboardingCompleted: true,
        onboarding: demoUser.onboarding || JSON.stringify({
          categories: ["laptop", "phone", "earbuds", "fashion", "watch"],
          brands: ["apple", "samsung", "sony", "lenovo", "asus"],
          budgetRange: "50000-80000",
        }),
        digitalTwin: demoUser.digitalTwin || JSON.stringify({
          shoppingStyle: "analytical",
          budgetFlexibility: 0.2,
          brandLoyalty: 0.7,
          priceSensitivity: 0.6,
          preferredCategories: ["laptop", "phone", "earbuds", "fashion", "watch"],
          preferredBrands: ["apple", "samsung", "sony", "lenovo", "asus"],
        }),
      },
    });
  }

  return demoUser;
}

export async function getUserById(id: string) {
  return db.user.findUnique({ where: { id } });
}
