import crypto from "crypto";
import { CandidateProfile, JobCard } from "./types";
import { isDisqualified, scoreOpportunity } from "./profile";

const FIRECRAWL_BASE = "https://api.firecrawl.dev/v1";

function getFirecrawlKey(): string {
  return process.env.FIRECRAWL_API_KEY || "";
}

function makeId(prefix: string, url: string): string {
  const hash = crypto.createHash("sha1").update(url).digest("hex").slice(0, 10);
  return `${prefix}-${hash}`;
}

async function unwrapRedirect(rawUrl: string): Promise<string> {
  if (/^https?:\/\/(www\.)?linkedin\.com\/posts\//i.test(rawUrl)) return rawUrl;
  if (!/^https?:\/\/(www\.)?(google\.com\/goto|vertexaisearch)/i.test(rawUrl)) return rawUrl;
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 5000);
    const res = await fetch(rawUrl, {
      method: "GET",
      redirect: "manual",
      headers: { "User-Agent": "Mozilla/5.0" },
      signal: ctrl.signal,
    });
    clearTimeout(timer);
    const loc = res.headers.get("location");
    return loc || rawUrl;
  } catch {
    return rawUrl;
  }
}

export async function verifyJobOpen(url: string): Promise<{ open: boolean; reason?: string }> {
  const key = getFirecrawlKey();
  if (!key) return { open: true };
  try {
    const res = await fetch(`${FIRECRAWL_BASE}/scrape`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ url, formats: ["markdown"], onlyMainContent: true }),
    });
    if (!res.ok) return { open: false, reason: `HTTP ${res.status}` };
    const data = await res.json();
    const md: string = data?.data?.markdown || "";
    const statusCode: number = data?.data?.metadata?.statusCode || 200;
    if (statusCode >= 400 || !md.trim()) {
      return { open: false, reason: `Status ${statusCode}` };
    }
    const closedMatch = md.match(
      /(applications?\s+(are\s+)?closed|registration\s+closed|opportunity\s+(has\s+)?expired|no\s+longer\s+accepting\s+applications|this\s+job\s+is\s+no\s+longer|job\s+(is\s+)?closed|deadline\s+passed)/i
    );
    if (closedMatch) {
      return { open: false, reason: closedMatch[0] };
    }
    return { open: true };
  } catch {
    return { open: true };
  }
}

export async function scanInternshala(profile: CandidateProfile): Promise<JobCard[]> {
  const key = getFirecrawlKey();
  if (!key) return [];

  const targets = [
    {
      workMode: "Part-Time · Mumbai" as const,
      defaultLoc: "Mumbai",
      url: "https://internshala.com/internships/part-time-software-development,artificial-intelligence-ai,full-stack-development,web-development,front-end-development,backend-development-internship-in-mumbai/",
    },
    {
      workMode: "Part-Time · Remote" as const,
      defaultLoc: "Work from Home",
      url: "https://internshala.com/internships/work-from-home-part-time-software-development,artificial-intelligence-ai,full-stack-development,web-development,front-end-development,backend-development-internships/",
    },
  ];

  const results: JobCard[] = [];
  const seen = new Set<string>();

  await Promise.all(
    targets.map(async (target) => {
      try {
        const res = await fetch(`${FIRECRAWL_BASE}/scrape`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${key}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            url: target.url,
            formats: ["markdown"],
            onlyMainContent: true,
          }),
        });
        if (!res.ok) return;
        const json = await res.json();
        const md: string = json?.data?.markdown || "";
        const regex = /\[([^\]]+)\]\((https:\/\/internshala\.com\/internship\/detail\/[^\)]+)\)/g;
        let match: RegExpExecArray | null;
        let count = 0;

        while ((match = regex.exec(md)) !== null && count < 8) {
          const title = match[1].replace(/\s+/g, " ").trim();
          const url = match[2].trim();
          if (seen.has(url)) continue;
          seen.add(url);

          const after = md.slice(match.index + match[0].length, match.index + match[0].length + 420);
          const cleanMeta = after.replace(/!\[[^\]]*\]\([^\)]*\)/g, "").replace(/\r?\n+/g, " | ");
          const parts = cleanMeta
            .split("|")
            .map((p) => p.trim())
            .filter(Boolean);

          const company = parts[0] && parts[0].length < 80 ? parts[0] : "Internshala Partner";
          const stipendMatch = cleanMeta.match(/₹\s?[\d,]+(?:\s*-\s*[\d,]+)?\s*(?:\/month|lump sum)?|Unpaid/i);
          const stipend = stipendMatch ? stipendMatch[0].replace("/month", "/mo") : "Stipend on page";
          const durationMatch = cleanMeta.match(/\b\d+\s*Months?\b/i);
          const duration = durationMatch ? durationMatch[0] : undefined;
          const locMatch = cleanMeta.match(/\b(Work from home|Mumbai(?:\s*\(Hybrid\))?|Navi Mumbai|Thane)\b/i);
          const location = locMatch ? locMatch[0] : target.defaultLoc;

          if (isDisqualified(title, company, cleanMeta, stipend, profile.preferences)) {
            continue;
          }

          const { fitScore, matchReason, tags } = scoreOpportunity(
            title,
            company,
            location,
            cleanMeta,
            profile
          );

          results.push({
            id: makeId("internshala", url),
            title,
            company,
            platform: "Internshala",
            location,
            workMode: /hybrid/i.test(location) ? "Hybrid" : target.workMode,
            stipend,
            duration,
            experienceLevel: "0 yrs · Part-Time",
            fitScore,
            matchReason,
            tags,
            applyUrl: url,
            verifiedStatus: "Live",
            discoveredAt: new Date().toISOString(),
            status: "new",
            snippet: cleanMeta.slice(0, 220),
          });
          count++;
        }
      } catch {
        // ignore individual source failures
      }
    })
  );

  return results;
}

export async function scanLinkedInHidden(profile: CandidateProfile): Promise<JobCard[]> {
  const key = getFirecrawlKey();
  if (!key || !profile.preferences.includeHiddenLinkedIn) return [];

  const queries = [
    'site:linkedin.com/posts "hiring" ("AI intern" OR "GenAI intern" OR "LLM intern") ("India" OR "Mumbai" OR "remote")',
    'site:linkedin.com/posts "hiring" ("Full Stack intern" OR "React intern" OR "Next.js intern" OR "MERN intern") ("India" OR "Mumbai" OR "remote")',
    'site:linkedin.com/posts "hiring" ("Software Development intern" OR "SDE intern" OR "Node.js intern") ("India" OR "Mumbai" OR "remote")',
    'site:linkedin.com/posts ("DM your resume" OR "send your resume") "intern" ("React" OR "Node" OR "Python" OR "AI") ("India" OR "remote" OR "Mumbai")',
    'site:linkedin.com/posts ("hiring" OR "looking for") "intern" "Mumbai" ("developer" OR "software" OR "AI" OR "React")',
  ];

  const results: JobCard[] = [];
  const seen = new Set<string>();

  await Promise.all(
    queries.map(async (query) => {
      try {
        const res = await fetch(`${FIRECRAWL_BASE}/search`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${key}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ query, limit: 6, tbs: "qdr:w" }),
        });
        if (!res.ok) return;
        const json = await res.json();
        const items = Array.isArray(json?.data) ? json.data : [];

        for (const item of items) {
          const cleanUrl = await unwrapRedirect(item.url || "");
          if (!/linkedin\.com\/posts\//i.test(cleanUrl) || seen.has(cleanUrl)) continue;
          seen.add(cleanUrl);

          const rawTitle = String(item.title || "LinkedIn Hiring Post").replace(/\s+/g, " ").trim();
          const desc = String(item.description || "").replace(/\s+/g, " ").trim();

          if (isDisqualified(rawTitle, "", desc, "", profile.preferences)) continue;

          const emailMatch = desc.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
          const isMumbai = /mumbai|matunga|bandra|thane|navi mumbai/i.test(`${rawTitle} ${desc}`);
          const isRemote = /remote|work from home|wfh/i.test(`${rawTitle} ${desc}`);
          const location = isMumbai ? "Mumbai" : isRemote ? "Remote, India" : "India";

          const { fitScore, matchReason, tags } = scoreOpportunity(
            rawTitle,
            "LinkedIn Post",
            location,
            desc,
            profile
          );

          results.push({
            id: makeId("linkedin", cleanUrl),
            title: rawTitle.slice(0, 72),
            company: emailMatch ? `Direct Post (${emailMatch[0]})` : "LinkedIn Hiring Post",
            platform: "LinkedIn Hidden",
            location,
            workMode: isMumbai ? "Mumbai" : "Remote",
            stipend: "On Post",
            experienceLevel: "0 yrs · Hidden Post",
            fitScore,
            matchReason,
            tags,
            applyUrl: cleanUrl,
            verifiedStatus: "Past 7d",
            discoveredAt: new Date().toISOString(),
            status: "new",
            snippet: desc.slice(0, 220),
            recruiterEmail: emailMatch ? emailMatch[0] : undefined,
          });
        }
      } catch {
        // ignore individual query errors
      }
    })
  );

  return results;
}
