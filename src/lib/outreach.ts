import { CandidateProfile, ContactLead, JobCard, OutreachPack } from "./types";

const FIRECRAWL_BASE = "https://api.firecrawl.dev/v1";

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
  const cleanCompany = job.company.replace(/\(.*?\)/g, "").trim();

  if (job.recruiterEmail) {
    leads.push({
      name: `Hiring / HR Desk (${cleanCompany})`,
      role: "1 · HR / Direct Listing Email",
      email: job.recruiterEmail,
      linkedinSearchUrl: `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(
        `${cleanCompany} HR OR Talent Acquisition OR Recruiter`
      )}`,
      sourceUrl: job.applyUrl,
    });
  }

  const key = process.env.FIRECRAWL_API_KEY;
  if (key && cleanCompany && !/linkedin|remote tech team|mumbai startup/i.test(cleanCompany)) {
    // Run 2 focused Firecrawl searches in parallel: (1) HR / Talent Acquisition, (2) Founders / CTO
    const queries = [
      {
        tier: "1 · HR / Talent Acquisition",
        q: `site:linkedin.com/in "${cleanCompany}" ("HR" OR "Human Resources" OR "Talent Acquisition" OR "Recruiter" OR "People")`,
      },
      {
        tier: "2 · Founder / CTO / Eng Lead",
        q: `site:linkedin.com/in "${cleanCompany}" ("Founder" OR "Co-Founder" OR "CEO" OR "CTO" OR "Engineering Manager")`,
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
            body: JSON.stringify({ query: q, limit: 3 }),
          });
          if (!res.ok) return;
          const json = await res.json();
          const items = Array.isArray(json?.data) ? json.data : [];
          for (const item of items.slice(0, 3)) {
            const desc = String(item.description || "");
            const rawTitle = String(item.title || "")
              .replace(/\s*[-|–]\s*LinkedIn.*$/i, "")
              .trim();
            const emailMatch = desc.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
            const isLinkedInProfile =
              typeof item.url === "string" && /linkedin\.com\/in\//i.test(item.url);

            // Strictly verify the person actually belongs to THIS target company
            const companyToken = cleanCompany.split(/[\s/,-]+/)[0]?.toLowerCase() || "";
            const mentionsCompany =
              companyToken.length >= 3 &&
              `${rawTitle} ${desc}`.toLowerCase().includes(companyToken);

            if (rawTitle && mentionsCompany) {
              const inferredRole = /hr|human resources|talent|recruit|people/i.test(
                `${rawTitle} ${desc}`
              )
                ? "1 · HR / Talent Acquisition"
                : /founder|ceo/i.test(`${rawTitle} ${desc}`)
                  ? "2 · Founder / Co-Founder"
                  : /cto|engineering|tech lead/i.test(`${rawTitle} ${desc}`)
                    ? "3 · CTO / Engineering Lead"
                    : tier;

              leads.push({
                name: rawTitle.slice(0, 60),
                role: inferredRole,
                email: emailMatch ? emailMatch[0] : undefined,
                linkedinSearchUrl: isLinkedInProfile
                  ? item.url
                  : `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(
                      `${rawTitle} ${cleanCompany}`
                    )}`,
                sourceUrl: typeof item.url === "string" ? item.url : undefined,
              });
            }
          }
        } catch {
          // ignore individual search failure
        }
      })
    );
  }

  // Always ensure clear HR -> Founder -> CTO hierarchy entries are present
  const hasHr = leads.some((l) => /1 · HR/i.test(l.role));
  const hasFounder = leads.some((l) => /2 · Founder/i.test(l.role));
  const hasCto = leads.some((l) => /3 · CTO/i.test(l.role));

  if (!hasHr) {
    leads.push({
      name: `${cleanCompany} — HR / Talent Acquisition`,
      role: "1 · HR / Senior Recruiter (Priority)",
      linkedinSearchUrl: `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(
        `${cleanCompany} HR OR Talent Acquisition OR Recruiter`
      )}`,
    });
  }
  if (!hasFounder) {
    leads.push({
      name: `${cleanCompany} — Founder / Co-Founder`,
      role: "2 · Founder / Leadership",
      linkedinSearchUrl: `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(
        `${cleanCompany} Founder OR Co-Founder OR CEO`
      )}`,
    });
  }
  if (!hasCto) {
    leads.push({
      name: `${cleanCompany} — CTO / Engineering Lead`,
      role: "3 · Technical Hiring Manager",
      linkedinSearchUrl: `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(
        `${cleanCompany} CTO OR Engineering Manager`
      )}`,
    });
  }

  // Sort strictly by hierarchy: 1 (HR) -> 2 (Founder) -> 3 (CTO)
  return leads.sort((a, b) => a.role.localeCompare(b.role)).slice(0, 5);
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
