import { NextRequest, NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { loadProfile, saveProfile } from "@/lib/storage";
import { CandidateProfile } from "@/lib/types";

export async function GET() {
  const { userId } = await auth();
  return NextResponse.json({ profile: await loadProfile(userId) });
}

export async function PUT(req: NextRequest) {
  try {
    const { userId } = await auth();
    const body = (await req.json()) as Partial<CandidateProfile>;
    const current = await loadProfile(userId);
    const next: CandidateProfile = {
      ...current,
      ...body,
      preferences: {
        ...current.preferences,
        ...(body.preferences || {}),
      },
    };
    await saveProfile(next, userId);
    return NextResponse.json({ ok: true, profile: next });
  } catch {
    return NextResponse.json({ error: "Failed to save profile" }, { status: 500 });
  }
}
