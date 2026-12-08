import crypto from "crypto";
import { CandidateProfile, JobCard } from "./types";
import { isDisqualified, scoreOpportunity } from "./profile";

const FIRECRAWL_BASE = "https://api.firecrawl.dev/v2";

interface FirecrawlSearchItem {
  url?: string;
  title?: string;
  description?: string;
  markdown?: string;
}

function getFirecrawlKey(): string {
  return process.env.FIRECRAWL_API_KEY || "";
}

function makeId(prefix: string, url: string): string {
  const hash = crypto.createHash("sha1").update(url).digest("hex").slice(0, 10);
  return `${prefix}-${hash}`;
}

function extractV2SearchItems(json: unknown): FirecrawlSearchItem[] {
  if (!json || typeof json !== "object") return [];
  const data = (json as { data?: unknown }).data;
  if (Array.isArray(data)) return data as FirecrawlSearchItem[];
  if (data && typeof data === "object" && Array.isArray((data as { web?: unknown }).web)) {
    return (data as { web: FirecrawlSearchItem[] }).web;
  }
  return [];
}

async function firecrawlSearchV2(
  query: string,
  limit = 6,
  tbs?: string
): Promise<FirecrawlSearchItem[]> {
  const key = getFirecrawlKey();
  if (!key) return [];
  try {
    const payload: Record<string, unknown> = { query, limit };
    if (tbs) payload.tbs = tbs;
    const res = await fetch(`${FIRECRAWL_BASE}/search`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });
    if (!res.ok) return [];
    const json = await res.json();
    return extractV2SearchItems(json);
  } catch {
    return [];
  }
}

async function firecrawlScrapeV2(url: string): Promise<{ markdown: string; statusCode: number } | null> {
  const key = getFirecrawlKey();
  if (!key) return null;
  try {
    const res = await fetch(`${FIRECRAWL_BASE}/scrape`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ url, formats: ["markdown"], onlyMainContent: true }),
    });
    if (!res.ok) return null;
    const json = await res.json();
    return {
      markdown: String(json?.data?.markdown || ""),
      statusCode: Number(json?.data?.metadata?.statusCode || 200),
    };
  } catch {
    return null;
  }
}

async function unwrapRedirect(rawUrl: string): Promise<string> {
  if (!rawUrl) return "";
  if (/^https?:\/\/([a-z]{2,3}\.)?linkedin\.com\/(posts|jobs\/view)\//i.test(rawUrl)) return rawUrl;
  if (!/^https?:\/\/(www\.)?(google\.com\/goto|vertexaisearch)/i.test(rawUrl)) return rawUrl;
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 4000);
    const res = await fetch(rawUrl, {
      method: "GET",
      redirect: "manual",
      headers: { "User-Agent": "Mozilla/5.0" },
      signal: ctrl.signal,
    });
    clearTimeout(timer);
    return res.headers.get("location") || rawUrl;
  } catch {
    return rawUrl;
  }
}

/**
 * Fast liveness check to prevent dead 404 / deleted LinkedIn posts or expired links
 * from reaching the swipe deck.
 */
async function isUrlReachable(url: string): Promise<boolean> {
  if (!/^https?:\/\//i.test(url)) return false;
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 4000);
    const res = await fetch(url, {
      method: "GET",
      redirect: "follow",
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        Accept: "text/html,application/xhtml+xml",
      },
      signal: ctrl.signal,
    });
    clearTimeout(timer);

    // 404 / 410 are definitely dead
    if (res.status === 404 || res.status === 410) return false;
    // LinkedIn sometimes returns 999 for bot checks — treat 999/403 as reachable (not 404)
    if (res.status === 999 || res.status === 403 || res.status === 429) return true;
    if (res.status >= 400) return false;

    const finalUrl = res.url || url;
    if (/\/404(\b|\/|$)|page-not-found/i.test(finalUrl)) return false;

    const html = (await res.text()).slice(0, 12000);
    if (
      /(<title>[^<]*(404|page not found|not found)[^<]*<\/title>|this post cannot be displayed|content isn.?t available|no longer accepting applications|this job is no longer available|applications are closed)/i.test(
        html
      )
    ) {
      return false;
    }
    return true;
  } catch {
    // Network timeout: keep if URL structure is valid
    return true;
  }
}

export async function verifyJobOpen(url: string): Promise<{ open: boolean; reason?: string }> {
  const reachable = await isUrlReachable(url);
  if (!reachable) return { open: false, reason: "Page not found or expired" };

  const scraped = await firecrawlScrapeV2(url);
  if (!scraped) return { open: true };
  if (scraped.statusCode >= 400 || !scraped.markdown.trim()) {
    return { open: false, reason: `Status ${scraped.statusCode}` };
  }
  const closedMatch = scraped.markdown.match(
    /(applications?\s+(are\s+)?closed|registration\s+closed|opportunity\s+(has\s+)?expired|no\s+longer\s+accepting\s+applications|this\s+job\s+is\s+no\s+longer|job\s+(is\s+)?closed|deadline\s+passed|page not found)/i
  );
  if (closedMatch) {
    return { open: false, reason: closedMatch[0] };
  }
  return { open: true };
}

/**
 * 1. Internshala — Scrapes tech/AI categories (Mumbai + Remote) AND runs Firecrawl v2 search
 *    specifically for AI Agent / GenAI / LLM / Full-Stack internships so high-signal roles
 *    like "AI Agent Development" are always caught while unrelated finance/investment roles are rejected.
 */
function inferPostedAtFromText(text: string): { postedAt: string; freshnessLabel: string } {
  const now = Date.now();
  if (/\b(just now|minutes? ago|mins? ago)\b/i.test(text)) {
    return { postedAt: new Date(now - 30 * 60_000).toISOString(), freshnessLabel: "Just now" };
  }
  const hrMatch = text.match(/\b(\d{1,2})\s*(?:hours?|hrs?)\s*ago\b/i);
  if (hrMatch) {
    const hrs = Math.min(23, Math.max(1, Number(hrMatch[1])));
    return {
      postedAt: new Date(now - hrs * 3600_000).toISOString(),
      freshnessLabel: hrs <= 3 ? "Just now" : `${hrs}h ago`,
    };
  }
  if (/\b(few hours ago|today)\b/i.test(text)) {
    return { postedAt: new Date(now - 4 * 3600_000).toISOString(), freshnessLabel: "Today" };
  }
  const dayMatch = text.match(/\b(\d{1,2})\s*days?\s*ago\b/i);
  if (dayMatch) {
    const days = Math.min(30, Math.max(1, Number(dayMatch[1])));
    return {
      postedAt: new Date(now - days * 24 * 3600_000).toISOString(),
      freshnessLabel: days === 1 ? "1d ago" : `${days}d ago`,
    };
  }
  return { postedAt: new Date(now).toISOString(), freshnessLabel: "Fresh" };
}

export async function scanInternshala(
  profile: CandidateProfile,
  freshOnly = false
): Promise<JobCard[]> {
  if (!getFirecrawlKey()) return [];

  const scrapeTargets = [
    {
      workMode: "Part-Time · Mumbai" as const,
      defaultLoc: "Mumbai",
      url: "https://internshala.com/internships/artificial-intelligence-ai,full-stack-development,software-development,web-development,backend-development,machine-learning-internship-in-mumbai/",
    },
    {
      workMode: "Part-Time · Remote" as const,
      defaultLoc: "Work from Home",
      url: "https://internshala.com/internships/work-from-home-artificial-intelligence-ai,full-stack-development,software-development,web-development,backend-development,machine-learning-internships/",
    },
  ];

  const searchQueries = [
    'site:internshala.com/internship/detail ("AI Agent" OR "Agentic AI" OR "Generative AI" OR "LLM") ("Mumbai" OR "work from home")',
    'site:internshala.com/internship/detail ("Full Stack" OR "Next.js" OR "React" OR "Python" OR "FastAPI") ("Mumbai" OR "work from home")',
  ];

  const results: JobCard[] = [];
  const seen = new Set<string>();

  await Promise.all([
    ...scrapeTargets.map(async (target) => {
      const scraped = await firecrawlScrapeV2(target.url);
      if (!scraped || !scraped.markdown) return;
      const md = scraped.markdown;
      const regex = /\[([^\]]+)\]\((https:\/\/internshala\.com\/internship\/detail\/[^\)]+)\)/g;
      let match: RegExpExecArray | null;
      let count = 0;

      while ((match = regex.exec(md)) !== null && count < 10) {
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

        const { postedAt, freshnessLabel } = inferPostedAtFromText(cleanMeta);

        results.push({
          id: makeId("internshala", url),
          title,
          company,
          platform: "Internshala",
          location,
          workMode: /hybrid/i.test(location) ? "Hybrid" : target.workMode,
          stipend,
          duration,
          experienceLevel: "0 yrs · Students",
          fitScore,
          matchReason,
          tags,
          applyUrl: url,
          verifiedStatus: "Live",
          discoveredAt: new Date().toISOString(),
          postedAt,
          freshnessLabel,
          status: "new",
          snippet: cleanMeta.slice(0, 220),
        });
        count++;
      }
    }),
    ...searchQueries.map(async (q) => {
      const items = await firecrawlSearchV2(q, 6, freshOnly ? "qdr:d" : "qdr:w");
      for (const item of items) {
        const url = String(item.url || "").trim();
        if (!/^https:\/\/internshala\.com\/internship\/detail\//i.test(url) || seen.has(url)) continue;
        seen.add(url);

        const rawTitle = String(item.title || "")
          .replace(/\s*\|\s*Internshala.*$/i, "")
          .replace(/\s*Internship\s+in\s+.*?\s+at\s+/i, " at ")
          .trim();
        const desc = String(item.description || "").replace(/\s+/g, " ").trim();
        const atParts = rawTitle.split(/\s+at\s+/i);
        const title = (atParts[0] || rawTitle).trim();
        const company = (atParts[1] || "Internshala Partner").replace(/\s*[-|].*$/, "").trim();
        const isMumbai = /mumbai|thane|navi mumbai/i.test(`${rawTitle} ${desc}`);
        const location = isMumbai ? "Mumbai" : "Work from Home";

        if (isDisqualified(title, company, desc, "", profile.preferences)) continue;
        if (!(await isUrlReachable(url))) continue;

        const { fitScore, matchReason, tags } = scoreOpportunity(
          title,
          company,
          location,
          desc,
          profile
        );

        const { postedAt, freshnessLabel } = inferPostedAtFromText(desc);

        results.push({
          id: makeId("internshala", url),
          title: title.slice(0, 80),
          company: company.slice(0, 60),
          platform: "Internshala",
          location,
          workMode: isMumbai ? "Part-Time · Mumbai" : "Part-Time · Remote",
          stipend: "Listed on Internshala",
          experienceLevel: "0 yrs · Students",
          fitScore,
          matchReason,
          tags,
          applyUrl: url,
          verifiedStatus: "Live",
          discoveredAt: new Date().toISOString(),
          postedAt: freshOnly ? new Date().toISOString() : postedAt,
          freshnessLabel: freshOnly ? "Today" : freshnessLabel,
          status: "new",
          snippet: desc.slice(0, 220),
        });
      }
    }),
  ]);

  return results;
}

/**
 * 2. LinkedIn Normal Jobs — Direct linkedin.com/jobs/view/ listings (past 7 days)
 */
export async function scanLinkedInJobs(
  profile: CandidateProfile,
  freshOnly = false
): Promise<JobCard[]> {
  if (!getFirecrawlKey()) return [];

  const queries = [
    'site:linkedin.com/jobs/view ("AI Intern" OR "AI Agent" OR "GenAI Intern" OR "LLM Intern" OR "Machine Learning Intern") ("India" OR "Mumbai" OR "Remote")',
    'site:linkedin.com/jobs/view ("Full Stack Intern" OR "Software Engineer Intern" OR "Software Developer Intern" OR "React Intern" OR "Next.js Intern") ("India" OR "Mumbai" OR "Remote")',
  ];

  const results: JobCard[] = [];
  const seen = new Set<string>();

  await Promise.all(
    queries.map(async (q) => {
      const items = await firecrawlSearchV2(q, 6, freshOnly ? "qdr:d" : "qdr:w");
      for (const item of items) {
        const cleanUrl = await unwrapRedirect(item.url || "");
        if (!/linkedin\.com\/jobs\/view\//i.test(cleanUrl) || seen.has(cleanUrl)) continue;
        seen.add(cleanUrl);

        const rawTitle = String(item.title || "")
          .replace(/\s*\|\s*LinkedIn.*$/i, "")
          .replace(/\s*-\s*LinkedIn.*$/i, "")
          .trim();
        const desc = String(item.description || "").replace(/\s+/g, " ").trim();

        // LinkedIn job titles look like: "Company hiring Role Title in Location"
        const hiringMatch = rawTitle.match(/^(.+?)\s+hiring\s+(.+?)(?:\s+in\s+(.+))?$/i);
        const company = hiringMatch ? hiringMatch[1].trim() : "LinkedIn Employer";
        const title = hiringMatch ? hiringMatch[2].trim() : rawTitle;
        const locHint = hiringMatch?.[3] || `${rawTitle} ${desc}`;

        if (isDisqualified(title, company, desc, "", profile.preferences)) continue;
        if (!(await isUrlReachable(cleanUrl))) continue;

        const isMumbai = /mumbai|thane|navi mumbai/i.test(locHint);
        const isRemote = /remote|work from home|wfh/i.test(`${locHint} ${desc}`);
        const location = isMumbai ? "Mumbai" : isRemote ? "Remote, India" : "India";

        const { fitScore, matchReason, tags } = scoreOpportunity(
          title,
          company,
          location,
          desc,
          profile
        );

        results.push({
          id: makeId("li-job", cleanUrl),
          title: title.slice(0, 80),
          company: company.slice(0, 60),
          platform: "LinkedIn Jobs",
          location,
          workMode: isMumbai ? "Mumbai" : "Remote",
          stipend: "Listed on LinkedIn",
          experienceLevel: "0 yrs · Students",
          fitScore,
          matchReason,
          tags,
          applyUrl: cleanUrl,
          verifiedStatus: "Live",
          discoveredAt: new Date().toISOString(),
          postedAt: new Date().toISOString(),
          freshnessLabel: freshOnly ? "Today" : "Past 7d",
          status: "new",
          snippet: desc.slice(0, 220),
        });
      }
    })
  );

  return results;
}

/**
 * 3. LinkedIn Hidden Hiring Posts — Verified reachable past-7d founder/recruiter posts only
 */
export async function scanLinkedInHidden(
  profile: CandidateProfile,
  freshOnly = false
): Promise<JobCard[]> {
  if (!getFirecrawlKey() || !profile.preferences.includeHiddenLinkedIn) return [];

  const queries = [
    'site:linkedin.com/posts "hiring" ("AI intern" OR "AI agent intern" OR "GenAI intern" OR "LLM intern") ("India" OR "Mumbai" OR "remote")',
    'site:linkedin.com/posts "hiring" ("Full Stack intern" OR "React intern" OR "Next.js intern" OR "Software Engineer intern") ("India" OR "Mumbai" OR "remote")',
    'site:linkedin.com/posts ("DM your resume" OR "send your resume" OR "apply here") "intern" ("React" OR "Node" OR "Python" OR "AI") ("India" OR "remote" OR "Mumbai")',
  ];

  const results: JobCard[] = [];
  const seen = new Set<string>();

  await Promise.all(
    queries.map(async (query) => {
      const items = await firecrawlSearchV2(query, 5, freshOnly ? "qdr:d" : "qdr:w");
      for (const item of items) {
        const cleanUrl = await unwrapRedirect(item.url || "");
        if (!/linkedin\.com\/posts\/[^\/]+activity-\d+/i.test(cleanUrl) || seen.has(cleanUrl)) {
          continue;
        }
        seen.add(cleanUrl);

        const rawTitle = String(item.title || "")
          .replace(/\s*\|\s*LinkedIn.*$/i, "")
          .replace(/\s+/g, " ")
          .trim();
        const desc = String(item.description || "").replace(/\s+/g, " ").trim();

        if (isDisqualified(rawTitle, "", desc, "", profile.preferences)) continue;
        // Verify the post URL actually resolves and isn't 404 / deleted
        if (!(await isUrlReachable(cleanUrl))) continue;

        const emailMatch = desc.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
        const authorMatch = rawTitle.match(/^([^:|–-]{2,42})(?:\s+on LinkedIn|\s*[:|–-])/i);
        const authorName = authorMatch ? authorMatch[1].trim() : "";

        // Infer clean role title from post text
        const roleMatch = `${rawTitle} ${desc}`.match(
          /\b((?:AI Agent|Agentic AI|Generative AI|GenAI|AI\/ML|AI|LLM|Full[\s-]?Stack|Frontend|Backend|React|Next\.js|Node\.js|MERN|Python|Software (?:Engineer|Developer|Development)|SDE)\s+Intern(?:ship)?)\b/i
        );
        const cleanRole = roleMatch ? roleMatch[1].trim() : rawTitle.slice(0, 68);
        const isMumbai = /mumbai|matunga|bandra|thane|navi mumbai/i.test(`${rawTitle} ${desc}`);
        const isRemote = /remote|work from home|wfh/i.test(`${rawTitle} ${desc}`);
        const location = isMumbai ? "Mumbai" : isRemote ? "Remote, India" : "India";

        const { fitScore, matchReason, tags } = scoreOpportunity(
          cleanRole,
          authorName || "LinkedIn Post",
          location,
          desc,
          profile
        );

        results.push({
          id: makeId("linkedin", cleanUrl),
          title: cleanRole.slice(0, 72),
          company: authorName
            ? `Direct Post (via ${authorName})`
            : emailMatch
              ? `Direct Post (${emailMatch[0]})`
              : "LinkedIn Hiring Post",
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
          postedAt: new Date().toISOString(),
          freshnessLabel: freshOnly ? "Today" : "Past 7d",
          status: "new",
          snippet: desc.slice(0, 220),
          recruiterEmail: emailMatch ? emailMatch[0] : undefined,
        });
      }
    })
  );

  return results;
}

/**
 * 4. Foundit (foundit.in) — Live tech/AI internships in India & Mumbai
 */
export async function scanFoundit(
  profile: CandidateProfile,
  freshOnly = false
): Promise<JobCard[]> {
  if (!getFirecrawlKey()) return [];

  const items = await firecrawlSearchV2(
    'site:foundit.in/job ("AI Intern" OR "Full Stack Intern" OR "Software Developer Intern" OR "Python Intern" OR "React Intern") ("Mumbai" OR "Remote" OR "India")',
    6,
    freshOnly ? "qdr:d" : "qdr:w"
  );

  const results: JobCard[] = [];
  const seen = new Set<string>();

  for (const item of items) {
    const url = String(item.url || "").trim();
    if (!/foundit\.in\/job\//i.test(url) || seen.has(url)) continue;
    seen.add(url);

    const rawTitle = String(item.title || "")
      .replace(/\s*[-|]\s*foundit.*$/i, "")
      .trim();
    const desc = String(item.description || "").replace(/\s+/g, " ").trim();
    const parts = rawTitle.split(/\s+[-|]\s+|\s+at\s+/i);
    const title = (parts[0] || rawTitle).trim();
    const company = (parts[1] || "Foundit Employer").trim();

    if (isDisqualified(title, company, desc, "", profile.preferences)) continue;
    if (!(await isUrlReachable(url))) continue;

    const isMumbai = /mumbai|thane|navi mumbai/i.test(`${rawTitle} ${desc}`);
    const location = isMumbai ? "Mumbai" : "Remote / India";
    const { fitScore, matchReason, tags } = scoreOpportunity(title, company, location, desc, profile);

    results.push({
      id: makeId("foundit", url),
      title: title.slice(0, 80),
      company: company.slice(0, 60),
      platform: "Foundit",
      location,
      workMode: isMumbai ? "Mumbai" : "Remote",
      stipend: "Listed on Foundit",
      experienceLevel: "0 yrs · Students",
      fitScore,
      matchReason,
      tags,
      applyUrl: url,
      verifiedStatus: "Live",
      discoveredAt: new Date().toISOString(),
      status: "new",
      snippet: desc.slice(0, 220),
    });
  }

  return results;
}

/**
 * 5. Remote Sites & Startup Boards — Wellfound + YC Work at a Startup + Remotive + RemoteOK
 */
export async function scanRemoteSites(
  profile: CandidateProfile,
  freshOnly = false
): Promise<JobCard[]> {
  const results: JobCard[] = [];
  const seen = new Set<string>();

  const [wellfoundItems, remotiveJobs, remoteOkJobs] = await Promise.all([
    firecrawlSearchV2(
      '(site:wellfound.com/jobs OR site:workatastartup.com/jobs) ("AI Intern" OR "Full Stack Intern" OR "Software Engineer Intern" OR "AI Agent") ("India" OR "Remote" OR "Mumbai")',
      6,
      freshOnly ? "qdr:d" : "qdr:w"
    ),
    (async () => {
      try {
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 5000);
        const r = await fetch("https://remotive.com/api/remote-jobs?category=software-dev&limit=25", {
          signal: ctrl.signal,
        });
        clearTimeout(t);
        if (!r.ok) return [];
        const j = await r.json();
        return Array.isArray(j?.jobs) ? j.jobs : [];
      } catch {
        return [];
      }
    })(),
    (async () => {
      try {
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 5000);
        const r = await fetch("https://remoteok.com/api", {
          headers: { "User-Agent": "Kairo-Internship-Copilot/2.0" },
          signal: ctrl.signal,
        });
        clearTimeout(t);
        if (!r.ok) return [];
        const j = await r.json();
        return Array.isArray(j) ? j.slice(1, 35) : [];
      } catch {
        return [];
      }
    })(),
  ]);

  // Wellfound & YC Work at a Startup
  for (const item of wellfoundItems) {
    const url = String(item.url || "").trim();
    if (!/(wellfound\.com\/jobs|workatastartup\.com\/jobs)/i.test(url) || seen.has(url)) continue;
    seen.add(url);

    const rawTitle = String(item.title || "")
      .replace(/\s*\|\s*(Wellfound|Y Combinator).*$/i, "")
      .trim();
    const desc = String(item.description || "").replace(/\s+/g, " ").trim();
    const atParts = rawTitle.split(/\s+at\s+/i);
    const title = (atParts[0] || rawTitle).trim();
    const company = (atParts[1] || "Startup Team").replace(/\s*[•|-].*$/, "").trim();

    if (isDisqualified(title, company, desc, "", profile.preferences)) continue;
    if (!(await isUrlReachable(url))) continue;

    const isMumbai = /mumbai/i.test(`${rawTitle} ${desc}`);
    const location = isMumbai ? "Remote / Mumbai" : "Remote";
    const { fitScore, matchReason, tags } = scoreOpportunity(title, company, location, desc, profile);

    results.push({
      id: makeId("wellfound", url),
      title: title.slice(0, 80),
      company: company.slice(0, 60),
      platform: /wellfound/i.test(url) ? "Wellfound" : "Company Careers",
      location,
      workMode: "Remote",
      stipend: "Listed on site",
      experienceLevel: "0 yrs · Students",
      fitScore,
      matchReason,
      tags,
      applyUrl: url,
      verifiedStatus: "Open",
      discoveredAt: new Date().toISOString(),
      status: "new",
      snippet: desc.slice(0, 220),
    });
  }

  // Remotive (filter strictly for intern/junior/entry remote roles open worldwide/India)
  for (const rj of remotiveJobs) {
    const title = String(rj?.title || "");
    const company = String(rj?.company_name || "");
    const url = String(rj?.url || "");
    const loc = String(rj?.candidate_required_location || "Worldwide");
    if (!url || seen.has(url)) continue;
    if (!/\b(intern|internship|junior|entry|graduate|trainee|ai|full.?stack|react|next|python)\b/i.test(title)) {
      continue;
    }
    if (!/(worldwide|anywhere|india|asia|remote)/i.test(loc)) continue;
    if (isDisqualified(title, company, String(rj?.description || "").slice(0, 300), "", profile.preferences)) {
      continue;
    }
    seen.add(url);

    const { fitScore, matchReason, tags } = scoreOpportunity(
      title,
      company,
      `Remote (${loc})`,
      (rj?.tags || []).join(" "),
      profile
    );
    results.push({
      id: makeId("remotive", url),
      title: title.slice(0, 80),
      company: company.slice(0, 60),
      platform: "Remotive",
      location: `Remote · ${loc}`.slice(0, 40),
      workMode: "Remote",
      stipend: String(rj?.salary || "Listed on Remotive").slice(0, 32),
      experienceLevel: "0 yrs · Remote",
      fitScore,
      matchReason,
      tags,
      applyUrl: url,
      verifiedStatus: "Live",
      discoveredAt: new Date().toISOString(),
      postedAt: rj?.publication_date ? new Date(String(rj.publication_date)).toISOString() : new Date().toISOString(),
      freshnessLabel: "Remotive",
      status: "new",
      snippet: `Remotive verified remote role (${loc}).`,
    });
    if (results.filter((r) => r.platform === "Remotive").length >= 3) break;
  }

  // RemoteOK (filter strictly for intern/junior/entry AI & Full-Stack roles)
  for (const okj of remoteOkJobs) {
    const title = String(okj?.position || "");
    const company = String(okj?.company || "");
    const url = String(okj?.url || "");
    const tagsArr: string[] = Array.isArray(okj?.tags) ? okj.tags : [];
    if (!url || seen.has(url)) continue;
    if (!/\b(intern|internship|junior|entry|graduate)\b/i.test(`${title} ${tagsArr.join(" ")}`)) {
      continue;
    }
    if (isDisqualified(title, company, tagsArr.join(" "), "", profile.preferences)) continue;
    seen.add(url);

    const { fitScore, matchReason, tags } = scoreOpportunity(
      title,
      company,
      "Remote Worldwide",
      tagsArr.join(" "),
      profile
    );
    results.push({
      id: makeId("remoteok", url),
      title: title.slice(0, 80),
      company: company.slice(0, 60),
      platform: "RemoteOK",
      location: String(okj?.location || "Remote Worldwide").slice(0, 40),
      workMode: "Remote",
      stipend:
        okj?.salary_min && okj?.salary_max
          ? `$${Math.round(okj.salary_min / 1000)}k–$${Math.round(okj.salary_max / 1000)}k/yr`
          : "Listed on RemoteOK",
      experienceLevel: "0 yrs · Remote",
      fitScore,
      matchReason,
      tags,
      applyUrl: url,
      verifiedStatus: "Live",
      discoveredAt: new Date().toISOString(),
      postedAt: okj?.date ? new Date(String(okj.date)).toISOString() : new Date().toISOString(),
      freshnessLabel: "RemoteOK",
      status: "new",
      snippet: `RemoteOK verified role · ${tagsArr.slice(0, 5).join(", ")}`,
    });
    if (results.filter((r) => r.platform === "RemoteOK").length >= 3) break;
  }

  return results;
}
