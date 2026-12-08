import { CandidateProfile, JobCard } from "./types";

export const DEFAULT_PROFILE: CandidateProfile = {
  name: "Omkar Ishwar Patil",
  email: "omkarpatilop0826@gmail.com",
  phone: "+91-9082876612",
  portfolio: "https://portfolio-op-blue.vercel.app/",
  location: "Mumbai, India",
  college: "Fr. Conceicao Rodrigues College of Engineering, Mumbai",
  degree: "B.Tech in Computer Engineering (Aug 2024 – Present)",
  cgpa: "8.05 / 10.0",
  summary:
    "Computer Engineering undergraduate with strong foundations in DSA, Java, Python, and SQL. Experienced in full-stack development (React, Next.js, Node.js, Express, FastAPI), background workflow automation, PostgreSQL/Prisma, and production Generative AI & Multi-Agent systems.",
  experience:
    "Open Source Software Contributor – Apertre 3.0, Resourcio Community (Jul–Aug 2024): Ranked Top 10 out of 7,000+ contributors via daily PR reviews and root-cause debugging.",
  projects: [
    {
      name: "Finexa",
      stack: ["Next.js", "Prisma", "PostgreSQL", "Gemini AI", "Inngest", "Tailwind CSS"],
      highlights: [
        "Automated expense ingestion via Gemini OCR parsing (95% categorization accuracy)",
        "Enforced Prisma ACID data safety and API route rate limiting",
        "Managed scheduled financial background workflows via Inngest pipelines",
      ],
    },
    {
      name: "Sahaya.AI",
      stack: ["React", "Node.js", "Express", "Supabase", "Gemini AI", "Scikit-learn", "Socket.io", "WebRTC"],
      highlights: [
        "Predicted study hour allocation with 92% accuracy using MultiOutput Random Forest",
        "Engineered real-time collaborative coding lobby with WebRTC/Socket.io and Node.js vm isolation",
        "Built a Gemini RAG pipeline ingesting PDFs & YouTube links into structured learning modules",
      ],
    },
    {
      name: "FinSage",
      stack: ["React", "Node.js", "Express", "MongoDB", "Firebase", "Groq Llama 3.1", "Twilio API"],
      highlights: [
        "Built a cooperative Llama 3.1 multi-agent financial guidance council",
        "Logged real-time transactions via Twilio WhatsApp webhook with 5-min TTL OTP",
        "Projected 10-year portfolio trajectories via custom simulation engine & Alpha Vantage API",
      ],
    },
  ],
  skills: [
    "React",
    "Next.js",
    "Node.js",
    "Express",
    "FastAPI",
    "JavaScript",
    "Python",
    "Java",
    "C++",
    "SQL",
    "PostgreSQL",
    "MongoDB",
    "Supabase",
    "Prisma",
    "Tailwind CSS",
    "shadcn/ui",
    "Socket.io",
    "Generative AI",
    "Gemini API",
    "RAG Pipelines",
    "Multi-Agent Systems",
    "Prompt Engineering",
    "Scikit-learn",
    "AWS",
    "Git",
    "Vercel",
  ],
  preferences: {
    strictZeroExp: true,
    partTimeOnly: true,
    hideUnpaidNgo: true,
    priorityMumbai: true,
    includeHiddenLinkedIn: true,
  },
};

export function scoreOpportunity(
  title: string,
  company: string,
  location: string,
  snippet: string,
  profile: CandidateProfile = DEFAULT_PROFILE
): { fitScore: number; matchReason: string; tags: string[] } {
  const hay = `${title} ${company} ${location} ${snippet}`.toLowerCase();
  let score = 6.5;
  const matchedSkills: string[] = [];
  const matchedProjects: string[] = [];

  const skillChecks: [string, RegExp, number][] = [
    ["Next.js", /next\.?js/i, 0.8],
    ["React", /react/i, 0.6],
    ["Node.js", /node\.?js|express/i, 0.6],
    ["PostgreSQL", /postgres|prisma|sql/i, 0.5],
    ["MongoDB", /mongo|mern/i, 0.5],
    ["Python", /python|fastapi/i, 0.5],
    ["GenAI / LLM", /genai|generative ai|llm|gemini|openai|claude/i, 0.9],
    ["Agentic AI", /agentic|multi-agent|ai agent|rag|chatbot/i, 0.9],
    ["Fintech", /fintech|finance|wealth|bank/i, 0.5],
    ["Automation", /automation|workflow|scheduler/i, 0.4],
  ];

  for (const [label, regex, weight] of skillChecks) {
    if (regex.test(hay)) {
      score += weight;
      matchedSkills.push(label);
    }
  }

  if (/mumbai|navi mumbai|thane|matunga|bandra/i.test(location) || /mumbai/i.test(hay)) {
    score += 0.6;
  }
  if (/remote|work from home|wfh/i.test(location) || /remote/i.test(hay)) {
    score += 0.4;
  }
  if (/part-time|part time|student|fresher|0\s*year/i.test(hay)) {
    score += 0.4;
  }

  if (/next\.?js|postgres|prisma|fintech|workflow/i.test(hay)) matchedProjects.push("Finexa");
  if (/rag|react|socket|webrtc|ml|scikit|chatbot/i.test(hay)) matchedProjects.push("Sahaya.AI");
  if (/agent|llm|mongo|fintech|node/i.test(hay)) matchedProjects.push("FinSage");

  const capped = Math.min(9.8, Math.max(6.5, Math.round(score * 2) / 2));
  const topSkills = matchedSkills.slice(0, 3).join(", ") || "Full-Stack & Software Dev";
  const projText =
    matchedProjects.length > 0
      ? `Matches ${matchedProjects.slice(0, 2).join(" + ")}`
      : `Matches your ${profile.skills.slice(0, 3).join("/")} stack`;

  return {
    fitScore: capped,
    matchReason: `${topSkills} — ${projText}`,
    tags: matchedSkills.slice(0, 4),
  };
}

const FAKE_OR_SPAM_COMPANIES =
  /\b(codsoft|oasis infobyte|bharat intern|prodigy infotech|codealpha|technohacks|octanet|encryptix|vaultofcodes|internpe|cipherbyte|codeclause|motioncut|skillcraft|shadowfox|cognifyz|apexplanet|main flow|slash mark|unified mentor|zidio|ybi foundation|corizo|teachnook|coincent|rinex|verzeo|1stop|acmegrade|smartknower|personifwy|pantech|skillvertex|edureka|next24tech|systemtron|afame|growintern|banao technologies)\b/i;

export function isFakeOrSpamJob(
  title: string,
  company: string,
  snippet: string,
  stipend: string
): boolean {
  const hay = `${title} ${company} ${snippet} ${stipend}`.toLowerCase();

  // 1. Known pay-to-train / fake certificate internship mills that repost constantly
  if (FAKE_OR_SPAM_COMPANIES.test(`${company} ${title} ${snippet}`)) {
    return true;
  }

  // 2. Scam / ghost / pay-to-intern red flags
  if (
    /\b(certificate fee|security deposit|training cum internship|training-cum-internship|pay to join|registration fee|registration charge|course fee|bootcamp fee|guaranteed placement|guaranteed job|no interview.*direct|direct selection without interview|mass hiring \d{2,}|join whatsapp group|join telegram channel|refer and earn|earn up to ₹\s*\d{2,},?000\s*\/\s*week|stipend based on performance only|performance based only|unpaid.*certificate)\b/i.test(
      hay
    )
  ) {
    return true;
  }

  // 3. Clickbait / emoji-stuffed spammy titles with zero real role clarity
  if (/🔥{2,}|🚨{2,}|💰{2,}|100%\s*guaranteed|apply fast limited seats/i.test(title)) {
    return true;
  }

  return false;
}

export function isDisqualified(
  title: string,
  company: string,
  snippet: string,
  stipend: string,
  prefs = DEFAULT_PROFILE.preferences
): boolean {
  const titleLower = title.toLowerCase();
  const hay = `${title} ${company} ${snippet} ${stipend}`.toLowerCase();

  // 0. Always drop fake / spam / pay-to-train internship mills
  if (isFakeOrSpamJob(title, company, snippet, stipend)) {
    return true;
  }

  // 1. Strictly drop non-tech / finance / investment / sales / marketing / HR / ops roles
  if (
    /\b(investment research|equity research|market research|financial research|financial analyst|finance intern|investment banking|wealth management|portfolio management|chartered accountant|accounting|taxation|audit intern|brokerage|insurance|real estate|video editing|videography|content writing|copywriting|blog writing|sales intern|inside sales|hr intern|human resources|talent acquisition|recruitment intern|marketing intern|digital marketing|social media|seo intern|business development|bde|telecalling|customer support|operations intern|supply chain|logistics|wordpress|shopify|graphic design|data entry|anchoring|campus ambassador|fundraising|legal intern|law intern|psychology|counseling|teaching|tutoring|subject matter expert|public relations|event management)\b/i.test(
      titleLower
    )
  ) {
    return true;
  }

  // 2. Positive tech/engineering/AI relevance gate — MUST relate to Omkar's CS / AI / SWE resume
  const hasTechSignal =
    /\b(software|developer|development|engineer|engineering|sde|swe|full[\s-]?stack|front[\s-]?end|back[\s-]?end|react|next\.?js|node\.?js|mern|mean|python|java\b|typescript|javascript|ai\b|artificial intelligence|ai agent|agentic|multi-agent|genai|generative ai|llm|rag|machine learning|ml\b|deep learning|nlp|computer vision|data science|data analyst|fastapi|django|flask|web dev|web developer|app dev|mobile dev|cloud|devops|automation|backend|frontend|api|postgres|postgresql|supabase|mongodb|prisma|coding|programming|tech intern|technical intern)\b/i.test(
      `${titleLower} ${snippet.toLowerCase().slice(0, 200)}`
    );
  if (!hasTechSignal) {
    return true;
  }

  // 3. Drop paid training scams, courses & non-India-only posts
  if (
    /\b(training program|pay to join|registration fee|course fee|bootcamp fee|lahore|karachi|pakistan|us citizens? only|uk citizens? only|must be based in (the )?us)\b/i.test(
      hay
    )
  ) {
    return true;
  }

  // 4. Strictly 0 experience / student-friendly
  if (
    prefs.strictZeroExp &&
    /\b([2-9]\+?\s*years?|[2-9]\+?\s*yrs|senior\b|staff engineer|principal engineer|tech lead|engineering manager|director of)\b/i.test(
      titleLower
    )
  ) {
    return true;
  }

  // 5. Hide unpaid NGO volunteering
  if (
    prefs.hideUnpaidNgo &&
    /unpaid/i.test(hay) &&
    /(foundation|ngo|volunteering|charity|welfare)/i.test(hay)
  ) {
    return true;
  }

  return false;
}

export function sortJobs(jobs: JobCard[]): JobCard[] {
  return [...jobs].sort((a, b) => {
    const aMumbai = /mumbai/i.test(a.location) ? 1 : 0;
    const bMumbai = /mumbai/i.test(b.location) ? 1 : 0;
    if (b.fitScore !== a.fitScore) return b.fitScore - a.fitScore;
    return bMumbai - aMumbai;
  });
}
