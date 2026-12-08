import { NextRequest, NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { loadJobs, loadProfile, mergeJobs, saveJobs } from "@/lib/storage";
import {
  scanFoundit,
  scanInternshala,
  scanLinkedInHidden,
  scanLinkedInJobs,
  scanRemoteSites,
} from "@/lib/scanners";
import { isDisqualified } from "@/lib/profile";
import { checkRateLimit, getCached, getClientKey, setCached, singleFlight } from "@/lib/guard";
import { JobCard } from "@/lib/types";

const SCAN_COOLDOWN_MS = 5 * 60 * 1000; // 5 minutes cooldown

interface ScanResponse {
  ok: boolean;
  cached?: boolean;
  scannedAt: string;
  sources: {
    internshala: number;
    linkedinJobs: number;
    linkedinHidden: number;
    foundit: number;
    remoteSites: number;
  };
  addedCount: number;
  total: number;
  jobs: JobCard[];
}

async function executeScan(
  userId: string | null,
  force = false,
  freshOnly = false
): Promise<ScanResponse> {
  const cacheKey = freshOnly ? "v2:today" : "v2:latest";
  if (!force) {
    const recent = getCached<ScanResponse>("scan", cacheKey);
    if (recent) {
      return { ...recent, cached: true, jobs: await loadJobs(userId) };
    }
  }

  return singleFlight(`live-scan-${cacheKey}`, async () => {
    const [profile, existing] = await Promise.all([loadProfile(userId), loadJobs(userId)]);

    const [internshalaJobs, linkedinJobs, linkedinHidden, founditJobs, remoteJobs] =
      await Promise.all([
        scanInternshala(profile, freshOnly),
        scanLinkedInJobs(profile, freshOnly),
        scanLinkedInHidden(profile, freshOnly),
        scanFoundit(profile, freshOnly),
        scanRemoteSites(profile, freshOnly),
      ]);

    // Prune any previously saved irrelevant/disqualified roles (e.g., Investment Research)
    const cleanedExisting = existing.filter(
      (j) =>
        j.status === "applied" ||
        j.status === "emailed" ||
        j.status === "interview" ||
        !isDisqualified(j.title, j.company, j.snippet || "", j.stipend, profile.preferences)
    );

    const incoming = [
      ...internshalaJobs,
      ...linkedinJobs,
      ...linkedinHidden,
      ...founditJobs,
      ...remoteJobs,
    ];
    const { merged, addedCount } = mergeJobs(cleanedExisting, incoming);
    await saveJobs(merged, userId);

    const payload: ScanResponse = {
      ok: true,
      cached: false,
      scannedAt: new Date().toISOString(),
      sources: {
        internshala: internshalaJobs.length,
        linkedinJobs: linkedinJobs.length,
        linkedinHidden: linkedinHidden.length,
        foundit: founditJobs.length,
        remoteSites: remoteJobs.length,
      },
      addedCount,
      total: merged.length,
      jobs: merged,
    };

    setCached("scan", cacheKey, payload, SCAN_COOLDOWN_MS);
    return payload;
  });
}

export async function POST(req: NextRequest) {
  const client = getClientKey(req.headers);
  const rl = checkRateLimit(`scan:${client}`, 4, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { ok: false, error: "Too many scan requests. Try again shortly." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }
  try {
    const { userId } = await auth();
    const force = req.nextUrl.searchParams.get("force") === "1";
    const freshOnly = req.nextUrl.searchParams.get("window") === "24h";
    const result = await executeScan(userId, force, freshOnly);
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Scan failed" },
      { status: 500 }
    );
  }
}

export async function GET(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = req.headers.get("authorization");
  const isCron = req.nextUrl.searchParams.get("cron") === "1";
  if (isCron && cronSecret && authHeader && authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  try {
    const { userId } = await auth();
    const result = await executeScan(userId, isCron);
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Cron scan failed" },
      { status: 500 }
    );
  }
}
