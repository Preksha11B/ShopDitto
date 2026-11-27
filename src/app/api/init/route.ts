// GET /api/init — initialize the authenticated session
import { NextResponse } from "next/server";
import { requireAuthenticatedUser } from "@/lib/session";
import { seedCatalog } from "@/lib/seed";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    await seedCatalog();
    const user = await requireAuthenticatedUser(req);
    return NextResponse.json({
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        personaCluster: user.personaCluster,
        twinConfidence: user.twinConfidence,
        memoryEnabled: user.memoryEnabled,
        personalizationEnabled: user.personalizationEnabled,
        hasOnboarded: user.onboardingCompleted,
      },
    });
  } catch (err: any) {
    if (err?.message === "UNAUTHENTICATED") {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }
    console.error("[api/init] error:", err);
    return NextResponse.json(
      { error: "Failed to initialize session", detail: err?.message ?? String(err) },
      { status: 500 }
    );
  }
}
