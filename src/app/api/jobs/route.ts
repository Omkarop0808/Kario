import { NextRequest, NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { loadJobs, saveJobs } from "@/lib/storage";
import { TrackerStatus } from "@/lib/types";

export async function GET() {
  const { userId } = await auth();
  const jobs = await loadJobs(userId);
  return NextResponse.json({ jobs, count: jobs.length });
}

export async function PATCH(req: NextRequest) {
  try {
    const { userId } = await auth();
    const body = await req.json();
    const id = String(body.id || "");
    const status = body.status as TrackerStatus;
    const allowed: TrackerStatus[] = ["new", "saved", "applied", "emailed", "interview", "skipped"];
    if (!id || !allowed.includes(status)) {
      return NextResponse.json({ error: "Invalid id or status" }, { status: 400 });
    }
    const jobs = await loadJobs(userId);
    const updated = jobs.map((j) => (j.id === id ? { ...j, status } : j));
    await saveJobs(updated, userId);
    return NextResponse.json({ ok: true, id, status });
  } catch {
    return NextResponse.json({ error: "Failed to update job status" }, { status: 500 });
  }
}
