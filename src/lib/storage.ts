import fs from "fs";
import path from "path";
import { createClient, SupabaseClient } from "@supabase/supabase-js";
import { CandidateProfile, JobCard } from "./types";
import { DEFAULT_PROFILE, isDisqualified, sortJobs } from "./profile";
import { SEED_JOBS } from "./seed-jobs";

let supabaseSingleton: SupabaseClient | null = null;

function getSupabase(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  if (!supabaseSingleton) {
    supabaseSingleton = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return supabaseSingleton;
}

function normalizeUrl(url: string): string {
  return url
    .trim()
    .toLowerCase()
    .replace(/\?.*$/, "")
    .replace(/\/+$/, "");
}

export function jobFingerprint(company: string, title: string): string {
  const norm = (s: string) =>
    s
      .toLowerCase()
      .replace(/\(.*?\)/g, "")
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  return `${norm(company)}::${norm(title)}`;
}
function safeUserKey(userId?: string | null): string {
  if (!userId) return "default";
  return userId.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64) || "default";
}

function getDataDir(userId?: string | null): string {
  const userKey = safeUserKey(userId);
  const localDir =
    userKey === "default"
      ? path.join(process.cwd(), "data")
      : path.join(process.cwd(), "data", "users", userKey);
  try {
    if (!fs.existsSync(localDir)) fs.mkdirSync(localDir, { recursive: true });
    return localDir;
  } catch {
    const tmpDir =
      userKey === "default"
        ? path.join("/tmp", "intern-radar-data")
        : path.join("/tmp", "intern-radar-data", "users", userKey);
    if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true });
    return tmpDir;
  }
}

export async function loadJobs(userId?: string | null): Promise<JobCard[]> {
  const userKey = safeUserKey(userId);
  const sb = getSupabase();

  if (sb) {
    try {
      const { data, error } = await sb
        .from("kairo_jobs")
        .select("data, status")
        .eq("user_id", userKey);
      if (!error && Array.isArray(data) && data.length > 0) {
        const jobs = data
          .map((row) => ({
            ...(row.data as JobCard),
            status: (row.status || (row.data as JobCard).status || "new") as JobCard["status"],
          }))
          .filter(
            (j) =>
              j.status !== "new" ||
              !isDisqualified(j.title, j.company, j.snippet || "", j.stipend)
          );
        return sortJobs(jobs);
      }
      if (!error && Array.isArray(data) && data.length === 0) {
        await saveJobs(SEED_JOBS, userId);
        return sortJobs(SEED_JOBS);
      }
    } catch {
      // fall through to local fallback
    }
  }

  const file = path.join(getDataDir(userId), "jobs.json");
  try {
    if (fs.existsSync(file)) {
      const raw = fs.readFileSync(file, "utf-8");
      const parsed = JSON.parse(raw) as JobCard[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        return sortJobs(parsed);
      }
    }
  } catch {
    // fall through
  }
  await saveJobs(SEED_JOBS, userId);
  return sortJobs(SEED_JOBS);
}

export async function saveJobs(jobs: JobCard[], userId?: string | null): Promise<void> {
  const sorted = sortJobs(jobs);
  const userKey = safeUserKey(userId);
  const sb = getSupabase();

  if (sb && sorted.length > 0) {
    try {
      const rows = sorted.map((job) => ({
        user_id: userKey,
        job_id: job.id,
        apply_url: job.applyUrl,
        status: job.status,
        data: job,
        updated_at: new Date().toISOString(),
      }));
      await sb.from("kairo_jobs").upsert(rows, { onConflict: "user_id,job_id" });
    } catch {
      // fall through
    }
  }

  const file = path.join(getDataDir(userId), "jobs.json");
  try {
    fs.writeFileSync(file, JSON.stringify(sorted, null, 2), "utf-8");
  } catch {
    // ignore read-only fs errors
  }
}

export function mergeJobs(
  existing: JobCard[],
  incoming: JobCard[]
): { merged: JobCard[]; addedCount: number } {
  const byUrl = new Map<string, JobCard>();
  const seenFingerprints = new Set<string>();

  for (const job of existing) {
    byUrl.set(normalizeUrl(job.applyUrl), job);
    seenFingerprints.add(jobFingerprint(job.company, job.title));
  }

  let addedCount = 0;
  for (const job of incoming) {
    const urlKey = normalizeUrl(job.applyUrl);
    const fp = jobFingerprint(job.company, job.title);
    // Never re-add a job that already exists (especially skipped/crossed-out or ghost reposts)
    if (byUrl.has(urlKey) || seenFingerprints.has(fp)) {
      continue;
    }
    byUrl.set(urlKey, job);
    seenFingerprints.add(fp);
    addedCount++;
  }
  return { merged: sortJobs(Array.from(byUrl.values())), addedCount };
}

export async function loadProfile(userId?: string | null): Promise<CandidateProfile> {
  const userKey = safeUserKey(userId);
  const sb = getSupabase();

  if (sb) {
    try {
      const { data, error } = await sb
        .from("kairo_profiles")
        .select("profile")
        .eq("user_id", userKey)
        .maybeSingle();
      if (!error && data?.profile) {
        return { ...DEFAULT_PROFILE, ...(data.profile as CandidateProfile) };
      }
    } catch {
      // fall through
    }
  }

  const file = path.join(getDataDir(userId), "profile.json");
  try {
    if (fs.existsSync(file)) {
      const raw = fs.readFileSync(file, "utf-8");
      return { ...DEFAULT_PROFILE, ...JSON.parse(raw) };
    }
  } catch {
    // fall through
  }
  return DEFAULT_PROFILE;
}

export async function saveProfile(
  profile: CandidateProfile,
  userId?: string | null
): Promise<void> {
  const userKey = safeUserKey(userId);
  const sb = getSupabase();

  if (sb) {
    try {
      await sb.from("kairo_profiles").upsert(
        {
          user_id: userKey,
          profile,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id" }
      );
    } catch {
      // fall through
    }
  }

  const file = path.join(getDataDir(userId), "profile.json");
  try {
    fs.writeFileSync(file, JSON.stringify(profile, null, 2), "utf-8");
  } catch {
    // ignore read-only fs errors
  }
}
