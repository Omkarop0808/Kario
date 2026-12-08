import { CandidateProfile, ContactLead, JobCard, OutreachPack } from "./types";

const FIRECRAWL_BASE = "https://api.firecrawl.dev/v2";

interface FirecrawlWebItem {
  url?: string;
  title?: string;
  description?: string;
}

function extractV2Web(json: unknown): FirecrawlWebItem[] {
  if (!json || typeof json !== "object") return [];
  const data = (json as { data?: unknown }).data;
  if (Array.isArray(data)) return data as FirecrawlWebItem[];
  if (data && typeof data === "object" && Array.isArray((data as { web?: unknown }).web)) {
    return (data as { web: FirecrawlWebItem[] }).web;
  }
  return [];
}

function normalizeLinkedInProfileUrl(raw: string): string | null {
  if (!raw) return null;
  const match = raw.match(/^https?:\/\/(?:[a-z]{2,3}\.)?linkedin\.com\/in\/([a-zA-Z0-9_%-]+)\/?/i);
  if (!match) return null;
  return `https://www.linkedin.com/in/${match[1]}`;
}

function pickBestProject(job: JobCard, profile: CandidateProfile) {
  const hay = `${job.title} ${job.company} ${job.snippet || ""} ${job.tags.join(" ")}`.toLowerCase();
  if (/agent|multi-agent|whatsapp|mongo|llama|fintech/i.test(hay)) {
    return profile.projects.find((p) => p.name === "FinSage") || profile.projects[0];
  }
  if (/rag|ml|scikit|webrtc|socket|chatbot|python|ai/i.test(hay)) {
    return profile.projects.find((p) => p.name === "Sahaya.AI") || profile.projects[0];
  }
  return profile.projects.find((p) => p.name === "Finexa") || profile.projects[0];
}

async function discoverContacts(job: JobCard): Promise<ContactLead[]> {
  const leads: ContactLead[] = [];
  const seenProfiles = new Set<string>();

  const cleanCompany = job.company.replace(/\(.*?\)/g, "").trim();
  const viaMatch = job.company.match(/\(via\s+([^)]+)\)/i);
  const posterName = viaMatch ? viaMatch[1].trim() : "";

  // Extract poster's own LinkedIn profile handle directly from a LinkedIn post URL if present
  if (/linkedin\.com\/posts\/([a-zA-Z0-9-]+)_/i.test(job.applyUrl)) {
    const postAuthorSlug = job.applyUrl.match(/linkedin\.com\/posts\/([a-zA-Z0-9-]+)_/i)?.[1];
    if (postAuthorSlug && postAuthorSlug.length >= 3) {
      const directPosterUrl = `https://www.linkedin.com/in/${postAuthorSlug}`;
      seenProfiles.add(directPosterUrl.toLowerCase());
      leads.push({
        name: posterName || postAuthorSlug.replace(/-/g, " "),
        role: "1 · Hiring Post Author (Direct Profile)",
        email: job.recruiterEmail,
        linkedinSearchUrl: directPosterUrl,
        isDirectProfile: true,
        sourceUrl: job.applyUrl,
      });
    }
  } else if (job.recruiterEmail) {
    leads.push({
      name: `${cleanCompany} Hiring Desk`,
      role: "1 · Direct Listing Email",
      email: job.recruiterEmail,
      linkedinSearchUrl: `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(
        `${cleanCompany} HR Recruiter`
      )}`,
      isDirectProfile: false,
      sourceUrl: job.applyUrl,
    });
  }

  const key = process.env.FIRECRAWL_API_KEY;
  const isGenericCompany =
    !cleanCompany ||
    /^(linkedin|direct post|remote tech team|mumbai startup|internshala partner|startup team)/i.test(
      cleanCompany
    );

  if (key && (!isGenericCompany || posterName)) {
    const companyQueryName = cleanCompany.split("/")[0].trim();
    const queries: { tier: string; q: string }[] = isGenericCompany
      ? [
          {
            tier: "1 · Hiring Post Author",
            q: `site:linkedin.com/in "${posterName}"`,
          },
        ]
      : [
          {
            tier: "1 · HR / Talent Acquisition",
            q: `site:linkedin.com/in "${companyQueryName}" ("HR" OR "Human Resources" OR "Talent Acquisition" OR "Recruiter" OR "People")`,
          },
          {
            tier: "2 · Founder / Co-Founder",
            q: `site:linkedin.com/in "${companyQueryName}" ("Founder" OR "Co-Founder" OR "CEO")`,
          },
          {
            tier: "3 · CTO / Engineering Lead",
            q: `site:linkedin.com/in "${companyQueryName}" ("CTO" OR "Engineering Manager" OR "Tech Lead" OR "Software Engineer")`,
          },
        ];

    await Promise.all(
      queries.map(async ({ tier, q }) => {
        try {
          const res = await fetch(`${FIRECRAWL_BASE}/search`, {
            method: "POST",
            headers: {
              Authorization: `Bearer ${key}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ query: q, limit: 4 }),
          });
          if (!res.ok) return;
          const json = await res.json();
          const items = extractV2Web(json);

          for (const item of items) {
            const directProfileUrl = normalizeLinkedInProfileUrl(String(item.url || ""));
            if (!directProfileUrl) continue;
            const normKey = directProfileUrl.toLowerCase();
            if (seenProfiles.has(normKey)) continue;

            const desc = String(item.description || "").replace(/\s+/g, " ").trim();
            const rawTitle = String(item.title || "")
              .replace(/\s*[-|–]\s*LinkedIn.*$/i, "")
              .trim();
            if (!rawTitle) continue;

            // Verify this profile actually belongs to THIS company (or poster)
            const targetToken = (isGenericCompany ? posterName : companyQueryName)
              .split(/[\s/,-]+/)[0]
              ?.toLowerCase();
            const haystack = `${rawTitle} ${desc}`.toLowerCase();
            if (targetToken && targetToken.length >= 3 && !haystack.includes(targetToken)) {
              continue;
            }

            // Split "Jane Doe - HR Manager at Company" into name + headline
            const titleParts = rawTitle.split(/\s+[-–|]\s+/);
            const personName = (titleParts[0] || rawTitle).trim().slice(0, 50);
            const headline = titleParts.slice(1).join(" · ").trim().slice(0, 70);
            const emailMatch = desc.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);

            const inferredPrefix = /hr|human resources|talent|recruit|people/i.test(haystack)
              ? "1 · HR"
              : /founder|co-founder|ceo/i.test(haystack)
                ? "2 · Founder"
                : /cto|engineering|tech lead|developer|architect/i.test(haystack)
                  ? "3 · Tech Lead"
                  : tier.split(" · ")[0] + " · Team";

            seenProfiles.add(normKey);
            leads.push({
              name: personName,
              role: headline ? `${inferredPrefix} · ${headline}` : tier,
              email: emailMatch ? emailMatch[0] : undefined,
              linkedinSearchUrl: directProfileUrl,
              isDirectProfile: true,
              sourceUrl: directProfileUrl,
            });
          }
        } catch {
          // ignore individual search failure
        }
      })
    );
  }

  // Only show a clearly labeled search fallback if ZERO direct LinkedIn /in/ profiles were found
  const directLeads = leads.filter((l) => l.isDirectProfile);
  if (directLeads.length === 0 && leads.length === 0) {
    leads.push({
      name: `Find ${cleanCompany} team on LinkedIn`,
      role: "No public /in/ profile indexed yet · Search people",
      linkedinSearchUrl: `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(
        `${cleanCompany} HR OR Founder OR CTO`
      )}`,
      isDirectProfile: false,
    });
  }

  // Sort: direct profiles first, then HR (1) -> Founder (2) -> CTO (3)
  return leads
    .sort((a, b) => {
      if (Boolean(b.isDirectProfile) !== Boolean(a.isDirectProfile)) {
        return b.isDirectProfile ? 1 : -1;
      }
      return a.role.localeCompare(b.role);
    })
    .slice(0, 6);
}

export async function generateOutreachPack(
  job: JobCard,
  profile: CandidateProfile
): Promise<OutreachPack> {
  const bestProject = pickBestProject(job, profile);
  const secondaryProject =
    profile.projects.find((p) => p.name !== bestProject.name) || profile.projects[0];
  const contacts = await discoverContacts(job);
  const toEmail = contacts.find((c) => c.email)?.email || job.recruiterEmail || "";
  const cleanCompany = job.company.replace(/\(.*?\)/g, "").trim();

  const subject = `${job.title} Application — ${profile.name} (${bestProject.stack.slice(0, 3).join(", ")})`;

  const emailBody = [
    `Hi ${cleanCompany} Team,`,
    ``,
    `I just applied for the ${job.title} role${job.platform !== "Company Careers" ? ` via ${job.platform}` : ""} and wanted to reach out directly.`,
    ``,
    `I'm a B.Tech Computer Engineering student at Fr. CRCE, Mumbai (CGPA ${profile.cgpa}) with hands-on experience shipping full-stack and AI products. Most relevant to this role:`,
    `• ${bestProject.name} (${bestProject.stack.slice(0, 4).join(", ")}): ${bestProject.highlights[0]}.`,
    `• ${secondaryProject.name} (${secondaryProject.stack.slice(0, 3).join(", ")}): ${secondaryProject.highlights[0]}.`,
    `• Open Source (Apertre 3.0): Ranked Top 10 out of 7,000+ contributors through daily PR reviews and root-cause debugging.`,
    ``,
    `Live demos & portfolio: ${profile.portfolio}`,
    ``,
    `I'm available for a part-time / flexible internship schedule and can start immediately. Would love 10 minutes to discuss how I can contribute.`,
    ``,
    `Best regards,`,
    `${profile.name}`,
    `${profile.phone} | ${profile.email}`,
  ].join("\n");

  const mailtoUrl = `mailto:${encodeURIComponent(toEmail)}?subject=${encodeURIComponent(
    subject
  )}&body=${encodeURIComponent(emailBody)}`;

  const linkedinDm = `Hi! I just applied for the ${job.title} role at ${cleanCompany}. I'm a CS undergrad in Mumbai who built ${bestProject.name} (${bestProject.stack.slice(0, 3).join(", ")}) and ranked Top 10/7,000+ in Apertre 3.0 open-source. Live demos: ${profile.portfolio} — would love to connect or be referred to the hiring team!`;

  const hay = `${job.title} ${job.snippet || ""} ${job.tags.join(" ")}`.toLowerCase();
  const resumeFixes: string[] = [
    `Move ${bestProject.name} to Project #1 so your most relevant stack (${bestProject.stack.slice(0, 4).join(", ")}) is seen in the first 5 seconds.`,
    `Bold exact JD-matching verified skills in your Skills section: ${job.tags.length > 0 ? job.tags.join(", ") : "React, Next.js, Node.js, PostgreSQL, Generative AI"}.`,
    `Keep your Apertre 3.0 Top 10 / 7,000+ contributor bullet prominent — it proves production PR review discipline with 0 full-time years required.`,
  ];

  if (/ai|llm|genai|agent|rag|python/i.test(hay)) {
    resumeFixes.push(
      `Highlight concrete AI metrics from your resume: Gemini OCR (95% accuracy), MultiOutput Random Forest (92% accuracy), and Gemini RAG / Llama 3.1 multi-agent pipelines.`
    );
  } else {
    resumeFixes.push(
      `Emphasize end-to-end engineering reliability: Prisma ACID transactions, API rate limiting, Inngest background schedulers, and live Vercel deployments.`
    );
  }

  return {
    jobId: job.id,
    contacts,
    coldEmail: {
      subject,
      body: emailBody,
      mailtoUrl,
    },
    linkedinDm,
    resumeFixes,
    autoFill: {
      fullName: profile.name,
      email: profile.email,
      phone: profile.phone,
      college: profile.college,
      degreeAndCgpa: `${profile.degree} | CGPA: ${profile.cgpa}`,
      location: profile.location,
      portfolioUrl: profile.portfolio,
      availability: "Immediate · Part-Time / Flexible (20–25 hrs/week, IST evenings & weekends)",
      whyHireMe: `I'm a B.Tech Computer Engineering student at Fr. CRCE, Mumbai with hands-on experience shipping real products like ${bestProject.name} (${bestProject.stack.slice(0, 4).join(", ")}) and ${secondaryProject.name}. I ranked Top 10 out of 7,000+ contributors in Apertre 3.0 and won 3 hackathons, so I can contribute clean, tested PRs from week one.`,
      topProjectPitch: `${bestProject.name}: ${bestProject.highlights.join("; ")}. Live demo on ${profile.portfolio}`,
    },
    generatedAt: new Date().toISOString(),
  };
}
