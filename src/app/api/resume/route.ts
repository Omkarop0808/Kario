import fs from "fs";
import path from "path";
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { loadJobs, loadProfile, saveJobs, saveProfile } from "@/lib/storage";
import { scoreOpportunity, sortJobs } from "@/lib/profile";
import { checkRateLimit, getClientKey } from "@/lib/guard";

const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB hard cap
const ALLOWED_EXTS = new Set([".pdf", ".txt", ".md"]);

const KNOWN_SKILLS = [
  "React", "Next.js", "Node.js", "Express", "FastAPI", "TypeScript", "JavaScript",
  "Python", "Java", "C++", "Go", "Rust", "SQL", "PostgreSQL", "MongoDB", "Supabase",
  "Firebase", "Prisma", "Docker", "Kubernetes", "AWS", "GCP", "Tailwind CSS",
  "GraphQL", "Redis", "Socket.io", "WebRTC", "Generative AI", "Gemini API", "OpenAI",
  "LangChain", "RAG Pipelines", "Multi-Agent Systems", "Prompt Engineering",
  "Scikit-learn", "PyTorch", "TensorFlow", "Git", "Vercel",
];

function getResumesDir(): string {
  const localDir = path.join(process.cwd(), "data", "resumes");
  try {
    if (!fs.existsSync(localDir)) fs.mkdirSync(localDir, { recursive: true });
    return localDir;
  } catch {
    const tmpDir = path.join("/tmp", "intern-radar-resumes");
    if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true });
    return tmpDir;
  }
}

export async function POST(req: NextRequest) {
  const client = getClientKey(req.headers);
  const rl = checkRateLimit(`resume:${client}`, 6, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { ok: false, error: "Too many uploads. Please wait a minute." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  try {
    const formData = await req.formData();
    const file = formData.get("file");
    if (!file || !(file instanceof File)) {
      return NextResponse.json({ ok: false, error: "No resume file provided" }, { status: 400 });
    }

    if (file.size === 0 || file.size > MAX_FILE_BYTES) {
      return NextResponse.json(
        { ok: false, error: "File must be between 1 byte and 5 MB." },
        { status: 400 }
      );
    }

    const baseName = path.basename(file.name);
    const ext = path.extname(baseName).toLowerCase();
    if (!ALLOWED_EXTS.has(ext)) {
      return NextResponse.json(
        { ok: false, error: "Only .pdf, .txt, and .md resume files are allowed." },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    // Magic-byte verification for PDFs
    if (ext === ".pdf" && !buffer.subarray(0, 5).toString("ascii").startsWith("%PDF-")) {
      return NextResponse.json(
        { ok: false, error: "Invalid PDF file header." },
        { status: 400 }
      );
    }

    const safeName = baseName.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 80);
    const savePath = path.join(getResumesDir(), safeName);
    try {
      fs.writeFileSync(savePath, buffer);
    } catch {
      // ignore read-only fs errors
    }

    const rawText = buffer.toString("latin1").replace(/[^\x20-\x7E\n]/g, " ");
    const detectedSkills = KNOWN_SKILLS.filter((skill) => {
      const escaped = skill.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      return new RegExp(`\\b${escaped}\\b`, "i").test(rawText);
    });

    const { userId } = await auth();
    const currentProfile = await loadProfile(userId);
    const mergedSkills =
      detectedSkills.length >= 3
        ? Array.from(new Set([...detectedSkills, ...currentProfile.skills])).slice(0, 28)
        : currentProfile.skills;

    const updatedProfile = {
      ...currentProfile,
      skills: mergedSkills,
      resumeFileName: safeName,
      resumeUpdatedAt: new Date().toISOString(),
    };
    await saveProfile(updatedProfile, userId);

    const jobs = await loadJobs(userId);
    const rescored = sortJobs(
      jobs.map((job) => {
        const { fitScore, matchReason, tags } = scoreOpportunity(
          job.title,
          job.company,
          job.location,
          job.snippet || "",
          updatedProfile
        );
        return { ...job, fitScore, matchReason, tags: tags.length > 0 ? tags : job.tags };
      })
    );
    await saveJobs(rescored, userId);

    return NextResponse.json({
      ok: true,
      fileName: safeName,
      sizeBytes: buffer.length,
      detectedSkillsCount: detectedSkills.length,
      profile: updatedProfile,
      jobs: rescored,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Resume upload failed" },
      { status: 500 }
    );
  }
}
