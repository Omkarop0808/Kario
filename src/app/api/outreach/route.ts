import { NextRequest, NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { loadJobs, loadProfile } from "@/lib/storage";
import { generateOutreachPack } from "@/lib/outreach";
import { verifyJobOpen } from "@/lib/scanners";
import { checkRateLimit, getCached, getClientKey, setCached, singleFlight } from "@/lib/guard";
import { OutreachPack } from "@/lib/types";

const OUTREACH_CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours per job

export async function POST(req: NextRequest) {
  const client = getClientKey(req.headers);
  const rl = checkRateLimit(`outreach:${client}`, 20, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { ok: false, error: "Rate limit reached. Please wait a moment." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  try {
    const body = await req.json();
    const jobId = String(body.jobId || "").slice(0, 120);
    const verifyLive = Boolean(body.verifyLive);
    const { userId } = await auth();
    const [jobs, profile] = await Promise.all([loadJobs(userId), loadProfile(userId)]);
    const job = jobs.find((j) => j.id === jobId);
    if (!job) {
      return NextResponse.json({ error: "Job not found" }, { status: 404 });
    }
    const cacheKey = `v2:${job.id}:${profile.resumeUpdatedAt || "base"}`;
    const cached = getCached<OutreachPack>("outreach", cacheKey);

    if (cached && !verifyLive) {
      return NextResponse.json({ ok: true, cached: true, outreach: cached, liveCheck: { open: true } });
    }

    const outreach = await singleFlight(`outreach:${cacheKey}`, async () => {
      const generated = await generateOutreachPack(job, profile);
      setCached("outreach", cacheKey, generated, OUTREACH_CACHE_TTL_MS);
      return generated;
    });

    const liveCheck = verifyLive ? await verifyJobOpen(job.applyUrl) : { open: true };
    return NextResponse.json({ ok: true, cached: false, outreach, liveCheck });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Outreach generation failed" },
      { status: 500 }
    );
  }
}
