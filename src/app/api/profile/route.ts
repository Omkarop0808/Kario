import { NextRequest, NextResponse } from "next/server";
import { loadProfile, saveProfile } from "@/lib/storage";
import { CandidateProfile } from "@/lib/types";

export async function GET() {
  return NextResponse.json({ profile: loadProfile() });
}

export async function PUT(req: NextRequest) {
  try {
    const body = (await req.json()) as Partial<CandidateProfile>;
    const current = loadProfile();
    const next: CandidateProfile = {
      ...current,
      ...body,
      preferences: {
        ...current.preferences,
        ...(body.preferences || {}),
      },
    };
    saveProfile(next);
    return NextResponse.json({ ok: true, profile: next });
  } catch {
    return NextResponse.json({ error: "Failed to save profile" }, { status: 500 });
  }
}
