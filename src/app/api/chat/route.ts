import { NextRequest, NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { loadJobs, loadProfile } from "@/lib/storage";
import { checkRateLimit, getClientKey } from "@/lib/guard";
import { JobCard } from "@/lib/types";

export async function POST(req: NextRequest) {
  const client = getClientKey(req.headers);
  const rl = checkRateLimit(`chat:${client}`, 25, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { ok: false, error: "Too many messages. Slow down for a few seconds." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  try {
    const body = await req.json();
    const message = String(body.message || "").trim().slice(0, 1000);
    if (!message) {
      return NextResponse.json({ error: "Empty message" }, { status: 400 });
    }

    const { userId } = await auth();
    const [jobs, profile] = await Promise.all([loadJobs(userId), loadProfile(userId)]);
    const lower = message.toLowerCase();

    // Optional live Gemini API if user adds GEMINI_API_KEY in .env.local
    const geminiKey = process.env.GEMINI_API_KEY;
    if (geminiKey) {
      try {
        const topSummary = jobs
          .slice(0, 8)
          .map(
            (j, i) =>
              `${i + 1}. ${j.title} at ${j.company} (${j.platform}, ${j.location}, ${j.stipend}, fit ${j.fitScore}/10)`
          )
          .join("\n");

        const sysPrompt = `You are Kairo, Omkar Ishwar Patil's personal AI internship copilot.
Candidate: ${profile.name}, ${profile.degree}, CGPA ${profile.cgpa}, Portfolio: ${profile.portfolio}.
Projects: Finexa (Next.js/Prisma/PostgreSQL/Gemini/Inngest), Sahaya.AI (React/Node/Supabase/Gemini RAG/WebRTC), FinSage (MERN/Llama 3.1 multi-agent/Twilio).
Current live internships in deck:\n${topSummary}
Answer concisely in 2-4 sentences, never exaggerate skills, and be directly actionable.`;

        const gRes = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${geminiKey}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              contents: [{ role: "user", parts: [{ text: `${sysPrompt}\n\nUser: ${message}` }] }],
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
              action: detectAction(lower, jobs),
            });
          }
        }
      } catch {
        // fall back to built-in copilot intelligence
      }
    }

    // Intelligent built-in Career Copilot engine (context-aware over live jobs + Omkar's resume)
    const action = detectAction(lower, jobs);
    let reply = "";

    if (/best|top|recommend|which.*apply|compare/i.test(lower)) {
      const top3 = jobs.filter((j) => j.status !== "skipped").slice(0, 3);
      reply =
        `Your top 3 matches right now based on Finexa, Sahaya.AI, and FinSage:\n` +
        top3
          .map(
            (j, idx) =>
              `${idx + 1}. ${j.title} at ${j.company} (${j.fitScore}/10 · ${j.location} · ${j.platform})`
          )
          .join("\n") +
        `\nTap Review on any card to get founder contacts and a tailored cold email.`;
    } else if (/hidden|linkedin/i.test(lower)) {
      const hidden = jobs.filter((j) => j.platform === "LinkedIn Hidden");
      reply = `I found ${hidden.length} fresh LinkedIn hidden hiring posts from the past 7 days (like ${hidden
        .slice(0, 2)
        .map((h) => h.company)
        .join(" and ")}). I've filtered your swipe deck to LinkedIn Hidden posts so you can review them first.`;
    } else if (/mumbai/i.test(lower)) {
      const mumbai = jobs.filter((j) => /mumbai|thane|navi mumbai|matunga/i.test(j.location));
      reply = `Filtered your deck to ${mumbai.length} Mumbai & hybrid roles (including ${mumbai
        .slice(0, 2)
        .map((m) => m.company)
        .join(", ")}). Clicking Apply keeps the card visible so you can still open Review for cold outreach.`;
    } else if (/remote|wfh|work from home/i.test(lower)) {
      const remote = jobs.filter((j) => /remote|work from home|wfh/i.test(j.location));
      reply = `Filtered to ${remote.length} remote 0-experience internships so you can balance college easily.`;
    } else if (/ai|genai|llm|agent/i.test(lower)) {
      const ai = jobs.filter((j) => /ai|genai|llm|agent|rag/i.test(`${j.title} ${j.tags.join(" ")}`));
      reply = `Filtered to ${ai.length} AI & GenAI roles that pair directly with Sahaya.AI (Gemini RAG) and FinSage (Llama 3.1 multi-agent council).`;
    } else if (/resume|cv|improve|tips|project/i.test(lower)) {
      reply = `For AI/GenAI roles, lead with FinSage (Llama 3.1 multi-agent council) and Sahaya.AI (Gemini RAG + 92% ML accuracy). For Full-Stack/Next.js roles, lead with Finexa (Next.js, Prisma ACID, Inngest) and your Apertre 3.0 Top 10 / 7,000+ open-source rank.`;
    } else if (/auto.?apply|form|fill/i.test(lower)) {
      reply = `Tap Review → Auto-Fill Form on any card. Every field from your resume (name, Fr. CRCE CGPA 8.05, portfolio, and a tailored "Why hire me?" answer) is pre-filled and editable so you check everything before opening the form.`;
    } else if (/scan|refresh|more jobs|new/i.test(lower)) {
      reply = `Starting a live Firecrawl scan across Internshala Part-Time (Mumbai + WFH) and past-7-day LinkedIn hidden hiring posts now.`;
    } else {
      const matching = jobs.filter((j) =>
        `${j.title} ${j.company} ${j.location} ${j.tags.join(" ")}`.toLowerCase().includes(lower)
      );
      if (matching.length > 0) {
        reply = `Found ${matching.length} matching roles for "${message}" — top hit is ${matching[0].title} at ${matching[0].company} (${matching[0].fitScore}/10). I've filtered your deck so you can swipe or tap Review.`;
      } else {
        reply = `Got it! Right now you have ${jobs.filter((j) => j.status === "new").length} live roles in your deck across Internshala, Wellfound, and LinkedIn Hidden Posts. Try asking "Which roles should I apply to first?", "Show Mumbai roles", "Show hidden LinkedIn jobs", or "Scan live now".`;
      }
    }

    return NextResponse.json({ ok: true, reply, action });
  } catch {
    return NextResponse.json({ ok: false, error: "Chat failed" }, { status: 500 });
  }
}

function detectAction(
  lower: string,
  jobs: JobCard[]
): { type: string; value?: string } | null {
  if (/scan|refresh|more jobs/i.test(lower)) return { type: "scan" };
  if (/hidden|linkedin/i.test(lower)) return { type: "filter", value: "LinkedIn Hidden" };
  if (/mumbai/i.test(lower)) return { type: "filter", value: "Mumbai" };
  if (/remote|wfh/i.test(lower)) return { type: "filter", value: "Remote" };
  if (/ai|genai|llm|agent/i.test(lower)) return { type: "filter", value: "AI / GenAI" };
  if (/full.?stack|react|next|mern|swe|software/i.test(lower))
    return { type: "filter", value: "SWE / Full-Stack" };
  if (/all roles|reset/i.test(lower)) return { type: "filter", value: "All" };
  const exact = jobs.find((j) => lower.includes(j.company.toLowerCase().split(" ")[0]));
  if (exact && /review|email|outreach|apply/i.test(lower)) {
    return { type: "review", value: exact.id };
  }
  return null;
}
