import { NextRequest, NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { loadJobs, loadProfile } from "@/lib/storage";
import { checkRateLimit, getClientKey } from "@/lib/guard";
import { CandidateProfile, JobCard } from "@/lib/types";

interface HistoryMessage {
  sender: "user" | "bot";
  text: string;
}

const STOP_WORDS = new Set([
  "the", "a", "an", "for", "to", "in", "on", "of", "at", "is", "are", "me", "my",
  "show", "find", "get", "give", "list", "please", "can", "you", "i", "want",
  "need", "any", "some", "with", "about", "what", "which", "how", "do", "does",
  "roles", "role", "jobs", "job", "intern", "internship", "internships",
]);

function formatJobList(list: JobCard[], limit = 4): string {
  return list
    .slice(0, limit)
    .map(
      (j, idx) =>
        `${idx + 1}. ${j.title} at ${j.company} — ${j.fitScore.toFixed(1)}/10 (${j.platform}, ${j.location}, ${j.stipend})`
    )
    .join("\n");
}

function findMentionedJob(lower: string, jobs: JobCard[]): JobCard | undefined {
  return jobs.find((j) => {
    const comp = j.company.replace(/\(.*?\)/g, "").trim().toLowerCase();
    const firstWord = comp.split(/[\s/,-]+/)[0] || "";
    return (
      (comp.length >= 3 && lower.includes(comp)) ||
      (firstWord.length >= 4 && lower.includes(firstWord))
    );
  });
}

function pickBestProject(job: JobCard, profile: CandidateProfile) {
  const hay = `${job.title} ${job.company} ${job.tags.join(" ")}`.toLowerCase();
  if (/agent|multi-agent|llm|fintech/i.test(hay)) {
    return profile.projects.find((p) => p.name === "FinSage") || profile.projects[0];
  }
  if (/rag|ml|python|ai|webrtc/i.test(hay)) {
    return profile.projects.find((p) => p.name === "Sahaya.AI") || profile.projects[0];
  }
  return profile.projects.find((p) => p.name === "Finexa") || profile.projects[0];
}

export async function POST(req: NextRequest) {
  const client = getClientKey(req.headers);
  const rl = checkRateLimit(`chat:${client}`, 30, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { ok: false, error: "Too many messages. Slow down for a few seconds." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  try {
    const body = await req.json();
    const message = String(body.message || "").trim().slice(0, 1200);
    const history: HistoryMessage[] = Array.isArray(body.history)
      ? body.history.slice(-6).map((h: HistoryMessage) => ({
          sender: h.sender === "user" ? "user" : "bot",
          text: String(h.text || "").slice(0, 400),
        }))
      : [];

    if (!message) {
      return NextResponse.json({ error: "Empty message" }, { status: 400 });
    }

    const { userId } = await auth();
    const [jobs, profile] = await Promise.all([loadJobs(userId), loadProfile(userId)]);
    const lower = message.toLowerCase();
    const activeJobs = jobs.filter((j) => j.status !== "skipped");
    const action = detectAction(lower, activeJobs);

    // Optional live Gemini API if GEMINI_API_KEY is configured
    const geminiKey = process.env.GEMINI_API_KEY;
    if (geminiKey) {
      try {
        const topSummary = activeJobs
          .slice(0, 12)
          .map(
            (j, i) =>
              `${i + 1}. ${j.title} at ${j.company} (${j.platform}, ${j.location}, ${j.stipend}, fit ${j.fitScore}/10, status: ${j.status})`
          )
          .join("\n");

        const sysPrompt = `You are Kairo, ${profile.name}'s personal AI internship copilot.
Candidate: ${profile.name}, ${profile.degree} at ${profile.college}, CGPA ${profile.cgpa}, Portfolio: ${profile.portfolio}.
Skills: ${profile.skills.join(", ")}.
Projects:
${profile.projects.map((p) => `- ${p.name} (${p.stack.join(", ")}): ${p.highlights[0]}`).join("\n")}
Live opportunities in deck (${activeJobs.length} total):
${topSummary}
Rules: Answer the user's exact question directly, concisely, and helpfully like ChatGPT. Use bullet points or numbered lists when comparing roles or drafting outreach. Never invent jobs or skills not listed above.`;

        const contents = [
          ...history.map((h) => ({
            role: h.sender === "user" ? "user" : "model",
            parts: [{ text: h.text }],
          })),
          { role: "user", parts: [{ text: message }] },
        ];

        const gRes = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${geminiKey}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: sysPrompt }] },
              contents,
            }),
          }
        );
        if (gRes.ok) {
          const gData = await gRes.json();
          const text = gData?.candidates?.[0]?.content?.parts?.[0]?.text;
          if (text) {
            return NextResponse.json({
              ok: true,
              reply: text.trim(),
              action,
            });
          }
        }
      } catch {
        // fall through to built-in copilot engine
      }
    }

    // Built-in context-aware Career Copilot engine
    const reply = buildSmartReply(message, lower, activeJobs, jobs, profile);
    return NextResponse.json({ ok: true, reply, action });
  } catch {
    return NextResponse.json({ ok: false, error: "Chat failed" }, { status: 500 });
  }
}

function buildSmartReply(
  message: string,
  lower: string,
  activeJobs: JobCard[],
  allJobs: JobCard[],
  profile: CandidateProfile
): string {
  // 1. Greeting
  if (/^(hi|hello|hey|yo|sup|good morning|good evening)\b/i.test(lower) && lower.length < 28) {
    return (
      `Hey ${profile.name.split(" ")[0]}! You have ${activeJobs.length} live tech & AI internships ready.\n\n` +
      `Ask me anything like:\n` +
      `• "Which roles should I apply to first?"\n` +
      `• "Draft a cold DM for Wylth"\n` +
      `• "Show AI Agent or remote roles"\n` +
      `• "Scan all platforms now"`
    );
  }

  // 2. Live scan trigger
  if (/\b(scan|refresh|scrape|fetch new|more jobs|find new)\b/i.test(lower)) {
    return `Starting a live Firecrawl v2 scan across Internshala (AI Agent, GenAI, Full-Stack), LinkedIn Jobs, verified LinkedIn Hidden posts, Foundit, Wellfound, Remotive, and RemoteOK. Unrelated non-tech roles and dead 404 links are automatically filtered out.`;
  }

  // 3. Specific company mentioned (details, DM, cold email, referral, or why hire me)
  const mentioned = findMentionedJob(lower, allJobs);
  if (mentioned) {
    const proj = pickBestProject(mentioned, profile);
    if (/\b(dm|message|linkedin|referral|reach out)\b/i.test(lower)) {
      return (
        `Here's a tailored LinkedIn DM for ${mentioned.company} (${mentioned.title}):\n\n` +
        `"Hi! I just applied for the ${mentioned.title} role at ${mentioned.company}. I'm a CS undergrad in Mumbai (CGPA ${profile.cgpa}) who built ${proj.name} (${proj.stack.slice(0, 3).join(", ")}) and ranked Top 10/7,000+ in Apertre 3.0 open-source. Live demos: ${profile.portfolio} — would love to connect or be referred to the hiring team!"\n\n` +
        `Tap Referrals on the ${mentioned.company} card to open direct LinkedIn profiles of their HR, Founder, and CTO.`
      );
    }
    if (/\b(email|cover letter|why hire|pitch)\b/i.test(lower)) {
      return (
        `Tailored pitch for ${mentioned.title} at ${mentioned.company}:\n\n` +
        `Lead with ${proj.name} (${proj.stack.slice(0, 4).join(", ")}) — ${proj.highlights[0]}. Mention your Top 10/7,000+ Apertre 3.0 open-source rank and portfolio (${profile.portfolio}).\n\n` +
        `Tap Auto-fill on the card to copy the complete email and pre-filled form answers.`
      );
    }
    return (
      `${mentioned.title} at ${mentioned.company}\n` +
      `• Platform: ${mentioned.platform} · Fit: ${mentioned.fitScore.toFixed(1)}/10\n` +
      `• Location: ${mentioned.location} · Stipend: ${mentioned.stipend}\n` +
      `• Why it fits: ${mentioned.matchReason}\n` +
      `• Best project to highlight: ${proj.name} (${proj.stack.slice(0, 3).join(", ")})\n\n` +
      `Tap Referrals on this card to get direct LinkedIn profiles for their team.`
    );
  }

  // 4. General cold email / DM / interview prep
  if (/\b(cold email|linkedin dm|referral message|outreach template|draft)\b/i.test(lower)) {
    const top = activeJobs[0];
    const company = top ? top.company : "the hiring team";
    const role = top ? top.title : "AI / Full-Stack Intern";
    return (
      `Here's a crisp referral DM you can send right now (customized for ${role} at ${company}):\n\n` +
      `"Hi [Name], I'm Omkar — a B.Tech CS student in Mumbai (CGPA ${profile.cgpa}). I saw your ${role} opening and shipped FinSage (Llama 3.1 multi-agent council) and Finexa (Next.js + Prisma + Gemini). Portfolio: ${profile.portfolio}. Would love to share my resume or get a quick referral!"\n\n` +
      `Ask me "draft a DM for <company name>" for any specific role in your deck.`
    );
  }

  if (/\b(interview|prepare|prep|questions|dsa)\b/i.test(lower)) {
    return (
      `Quick interview prep plan based on your resume:\n` +
      `1. Deep-dive walkthroughs of Finexa (Prisma ACID transactions + Inngest workflows), Sahaya.AI (Gemini RAG + WebRTC), and FinSage (Llama 3.1 multi-agent orchestration).\n` +
      `2. Expect system-design questions on rate limiting, RAG chunking/retrieval accuracy, and Next.js App Router server vs client boundaries.\n` +
      `3. Keep your portfolio (${profile.portfolio}) open for live 2-minute demos.`
    );
  }

  // 5. Status / tracker summary
  if (/\b(applied|saved|queued|status|progress|stats|how many)\b/i.test(lower)) {
    const queued = allJobs.filter((j) => j.status === "applied" || j.status === "saved").length;
    const emailed = allJobs.filter((j) => j.status === "emailed" || j.status === "interview").length;
    return (
      `Your live pipeline summary:\n` +
      `• ${activeJobs.filter((j) => j.status === "new").length} unreviewed roles in your swipe deck\n` +
      `• ${queued} queued / applied in Applications\n` +
      `• ${emailed} outreach emails sent / interviewing\n` +
      `Open the Applications or Referrals tab below to follow up.`
    );
  }

  // 6. Platform-specific filters
  if (/\blinkedin\s+jobs\b/i.test(lower)) {
    const list = activeJobs.filter((j) => j.platform === "LinkedIn Jobs");
    return list.length > 0
      ? `Found ${list.length} LinkedIn Jobs listings:\n${formatJobList(list)}\n\nFiltered your deck to LinkedIn Jobs.`
      : `No LinkedIn Jobs cached yet — say "scan now" to fetch fresh LinkedIn Jobs listings via Firecrawl v2.`;
  }
  if (/\b(hidden|linkedin)\b/i.test(lower)) {
    const list = activeJobs.filter(
      (j) => j.platform === "LinkedIn Hidden" || j.platform === "LinkedIn Jobs"
    );
    return list.length > 0
      ? `Found ${list.length} verified LinkedIn opportunities:\n${formatJobList(list)}\n\nFiltered your deck to LinkedIn roles.`
      : `No live LinkedIn posts matched right now — say "scan now" to fetch verified past-7-day posts.`;
  }
  if (/\binternshala\b/i.test(lower)) {
    const list = activeJobs.filter((j) => j.platform === "Internshala");
    return list.length > 0
      ? `Found ${list.length} tech & AI internships on Internshala:\n${formatJobList(list)}\n\nFiltered your deck to Internshala.`
      : `No Internshala roles in the current view — say "scan now" to scrape fresh AI Agent & Full-Stack Internshala roles.`;
  }
  if (/\bfoundit\b/i.test(lower)) {
    const list = activeJobs.filter((j) => j.platform === "Foundit");
    return list.length > 0
      ? `Found ${list.length} roles on Foundit:\n${formatJobList(list)}\n\nFiltered your deck to Foundit.`
      : `No Foundit roles cached yet — say "scan now" to pull live Foundit tech internships.`;
  }
  if (/\b(remoteok|remotive|remote sites|wellfound)\b/i.test(lower)) {
    const list = activeJobs.filter((j) =>
      ["Wellfound", "RemoteOK", "Remotive", "Company Careers"].includes(j.platform)
    );
    return list.length > 0
      ? `Found ${list.length} startup & remote-board roles:\n${formatJobList(list)}`
      : `No remote-board roles cached yet — say "scan now" to pull from Wellfound, Remotive, and RemoteOK.`;
  }

  // 7. Top recommendations / comparison
  if (/\b(best|top|recommend|which.*apply|compare|first)\b/i.test(lower)) {
    return (
      `Your top 4 highest-fit roles right now:\n` +
      formatJobList(activeJobs, 4) +
      `\n\nStart with #1 — tap Apply on their site, then tap Referrals to message their team directly on LinkedIn.`
    );
  }

  // 8. Location / Domain filters
  if (/\bmumbai\b/i.test(lower)) {
    const mumbai = activeJobs.filter((j) => /mumbai|thane|navi mumbai|matunga/i.test(j.location));
    return mumbai.length > 0
      ? `Filtered to ${mumbai.length} Mumbai & hybrid roles:\n${formatJobList(mumbai, 4)}`
      : `No Mumbai-specific roles in the current deck. Say "scan now" to refresh Mumbai listings.`;
  }
  if (/\b(remote|wfh|work from home)\b/i.test(lower)) {
    const remote = activeJobs.filter((j) => /remote|work from home|wfh/i.test(j.location));
    return remote.length > 0
      ? `Filtered to ${remote.length} remote 0-experience roles:\n${formatJobList(remote, 4)}`
      : `No remote roles found right now. Say "scan now" to pull fresh remote listings.`;
  }
  if (/\b(ai|genai|llm|agent|agentic|rag|ml|machine learning)\b/i.test(lower)) {
    const ai = activeJobs.filter((j) =>
      /ai|genai|llm|agent|rag|ml|machine learning/i.test(
        `${j.title} ${j.tags.join(" ")} ${j.snippet || ""}`
      )
    );
    return ai.length > 0
      ? `Filtered to ${ai.length} AI / Agentic roles matching FinSage & Sahaya.AI:\n${formatJobList(ai, 4)}`
      : `No AI Agent roles cached yet — say "scan now" to scrape fresh AI Agent Development listings from Internshala, LinkedIn, and Wellfound.`;
  }
  if (/\b(resume|cv|improve|tips|project|skills)\b/i.test(lower)) {
    return (
      `Resume positioning tips for your ${profile.skills.length} verified skills:\n` +
      `• For AI Agent / GenAI roles: lead with FinSage (Llama 3.1 multi-agent council) and Sahaya.AI (Gemini RAG + 92% ML accuracy).\n` +
      `• For Full-Stack / SWE roles: lead with Finexa (Next.js, Prisma ACID, Inngest) and your Apertre 3.0 Top 10 / 7,000+ open-source rank.\n` +
      `• Use the "+" button → Change resume anytime to re-score your deck.`
    );
  }
  if (/\b(auto.?apply|auto.?fill|form|fill)\b/i.test(lower)) {
    return `Tap Auto-fill on any card to review your pre-filled details (Fr. CRCE CGPA ${profile.cgpa}, portfolio, availability, and a tailored "Why hire me?" answer), edit anything, and copy/open the application form.`;
  }

  // 9. Smart token-based search across all jobs (handles any natural query like "node postgres", "fintech", "paid")
  const tokens = lower
    .replace(/[^a-z0-9.+#\s-]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));

  if (tokens.length > 0) {
    const scored = activeJobs
      .map((j) => {
        const hay = `${j.title} ${j.company} ${j.platform} ${j.location} ${j.stipend} ${j.tags.join(" ")} ${j.snippet || ""} ${j.matchReason}`.toLowerCase();
        const hits = tokens.filter((t) => hay.includes(t)).length;
        return { job: j, hits };
      })
      .filter((x) => x.hits > 0)
      .sort((a, b) => b.hits - a.hits || b.job.fitScore - a.job.fitScore);

    if (scored.length > 0) {
      const matched = scored.map((s) => s.job);
      return (
        `Found ${matched.length} roles matching "${message}":\n` +
        formatJobList(matched, 4) +
        `\n\nAsk me about any company above to get a tailored DM or tap Referrals on its card.`
      );
    }
  }

  return (
    `I didn't find a direct match for "${message}" in your current ${activeJobs.length} roles.\n\n` +
    `You can:\n` +
    `• Say "scan now" to fetch fresh live roles across Internshala, LinkedIn, Foundit, and remote sites\n` +
    `• Ask "top 3 roles", "Mumbai roles", "AI Agent roles", or "draft a DM for <company>"`
  );
}

function detectAction(
  lower: string,
  jobs: JobCard[]
): { type: string; value?: string } | null {
  if (/\b(scan|refresh|scrape|more jobs|find new)\b/i.test(lower)) return { type: "scan" };
  if (/\blinkedin\s+jobs\b/i.test(lower)) return { type: "filter", value: "LinkedIn Jobs" };
  if (/\b(hidden|linkedin)\b/i.test(lower)) return { type: "filter", value: "LinkedIn Hidden" };
  if (/\binternshala\b/i.test(lower)) return { type: "filter", value: "Internshala" };
  if (/\bfoundit\b/i.test(lower)) return { type: "filter", value: "Foundit" };
  if (/\b(remoteok|remotive|remote sites)\b/i.test(lower)) return { type: "filter", value: "Remote Sites" };
  if (/\bwellfound\b/i.test(lower)) return { type: "filter", value: "Wellfound" };
  if (/\bmumbai\b/i.test(lower)) return { type: "filter", value: "Mumbai" };
  if (/\b(remote|wfh|work from home)\b/i.test(lower)) return { type: "filter", value: "Remote" };
  if (/\b(ai|genai|llm|agent|agentic|rag)\b/i.test(lower)) return { type: "filter", value: "AI / GenAI" };
  if (/\b(full.?stack|react|next|mern|swe|software)\b/i.test(lower))
    return { type: "filter", value: "SWE / Full-Stack" };
  if (/\b(all roles|reset|clear filter)\b/i.test(lower)) return { type: "filter", value: "All" };

  const mentioned = findMentionedJob(lower, jobs);
  if (mentioned && /\b(open|review|referrals|email|outreach|apply)\b/i.test(lower)) {
    return { type: "review", value: mentioned.id };
  }
  return null;
}
