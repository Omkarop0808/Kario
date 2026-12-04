import fs from "fs";
import path from "path";
import { CandidateProfile, JobCard } from "./types";
import { DEFAULT_PROFILE, sortJobs } from "./profile";
import { SEED_JOBS } from "./seed-jobs";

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

export function loadJobs(userId?: string | null): JobCard[] {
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
    // fall through to seed
  }
  saveJobs(SEED_JOBS, userId);
  return sortJobs(SEED_JOBS);
}

export function saveJobs(jobs: JobCard[], userId?: string | null): void {
  const file = path.join(getDataDir(userId), "jobs.json");
  try {
    fs.writeFileSync(file, JSON.stringify(sortJobs(jobs), null, 2), "utf-8");
  } catch {
    // ignore read-only fs errors gracefully
  }
}

export function mergeJobs(
  existing: JobCard[],
  incoming: JobCard[]
): { merged: JobCard[]; addedCount: number } {
  const byUrl = new Map<string, JobCard>();
  for (const job of existing) {
    byUrl.set(job.applyUrl.toLowerCase(), job);
  }
  let addedCount = 0;
  for (const job of incoming) {
    const key = job.applyUrl.toLowerCase();
    if (!byUrl.has(key)) {
      byUrl.set(key, job);
      addedCount++;
    }
  }
  return { merged: sortJobs(Array.from(byUrl.values())), addedCount };
}

export function loadProfile(userId?: string | null): CandidateProfile {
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

export function saveProfile(profile: CandidateProfile, userId?: string | null): void {
  const file = path.join(getDataDir(userId), "profile.json");
  try {
    fs.writeFileSync(file, JSON.stringify(profile, null, 2), "utf-8");
  } catch {
    // ignore read-only fs errors gracefully
  }
}
