import { NextRequest, NextResponse } from "next/server";
import { loadJobs, loadProfile, mergeJobs, saveJobs } from "@/lib/storage";
import { scanInternshala, scanLinkedInHidden } from "@/lib/scanners";
import { checkRateLimit, getCached, getClientKey, setCached, singleFlight } from "@/lib/guard";

const SCAN_COOLDOWN_MS = 10 * 60 * 1000; // 10 minutes — prevents Firecrawl quota exhaustion

interface ScanResponse {
  ok: boolean;
  cached?: boolean;
  scannedAt: string;
  sources: { internshala: number; linkedinHidden: number };
  addedCount: number;
  total: number;
  jobs: ReturnType<typeof loadJobs>;
}

async function executeScan(force = false): Promise<ScanResponse> {
  if (!force) {
    const recent = getCached<ScanResponse>("scan", "latest");
    if (recent) {
      return { ...recent, cached: true, jobs: loadJobs() };
    }
  }

  return singleFlight("live-scan", async () => {
    const profile = loadProfile();
    const existing = loadJobs();

    const [internshalaJobs, linkedinJobs] = await Promise.all([
      scanInternshala(profile),
      scanLinkedInHidden(profile),
    ]);

    const incoming = [...internshalaJobs, ...linkedinJobs];
    const { merged, addedCount } = mergeJobs(existing, incoming);
    saveJobs(merged);

    const payload: ScanResponse = {
      ok: true,
      cached: false,
      scannedAt: new Date().toISOString(),
      sources: {
        internshala: internshalaJobs.length,
        linkedinHidden: linkedinJobs.length,
      },
      addedCount,
      total: merged.length,
      jobs: merged,
    };

    setCached("scan", "latest", payload, SCAN_COOLDOWN_MS);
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
    const result = await executeScan(false);
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Scan failed" },
      { status: 500 }
    );
  }
}

export async function GET(req: NextRequest) {
  // Optional CRON_SECRET guard for Vercel Cron
  const cronSecret = process.env.CRON_SECRET;
  const auth = req.headers.get("authorization");
  const isCron = req.nextUrl.searchParams.get("cron") === "1";
  if (isCron && cronSecret && auth && auth !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  try {
    const result = await executeScan(isCron);
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Cron scan failed" },
      { status: 500 }
    );
  }
}
