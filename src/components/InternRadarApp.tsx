"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { SignInButton, SignUpButton, UserButton, useUser } from "@clerk/nextjs";
import {
  Briefcase,
  Calendar,
  Check,
  EyeOff,
  FileText,
  Home,
  Loader2,
  Mail,
  Plus,
  Radar,
  RefreshCw,
  Search,
  Send,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Upload,
  User,
  UserCheck,
  X,
} from "lucide-react";
import { CandidateProfile, JobCard, TrackerStatus } from "@/lib/types";
import { SwipeCardDeck } from "./SwipeCardDeck";
import { ReviewEmailSheet } from "./ReviewEmailSheet";

interface InternRadarAppProps {
  initialJobs: JobCard[];
  initialProfile: CandidateProfile;
}

type MainTab = "home" | "applications" | "referrals" | "profile";
type SubStatusTab = "ready" | "progress" | "sent";
type FreshnessWindow = "all" | "24h" | "12h" | "justnow";

function normUrlKey(url: string): string {
  return url.trim().toLowerCase().replace(/\?.*$/, "").replace(/\/+$/, "");
}

function normJobKey(company: string, title: string): string {
  const clean = (s: string) =>
    s.toLowerCase().replace(/\(.*?\)/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  return `${clean(company)}::${clean(title)}`;
}

function getJobAgeHours(job: JobCard): number {
  const ts = Date.parse(job.postedAt || job.discoveredAt || "");
  if (Number.isNaN(ts)) return 999;
  return Math.max(0, (Date.now() - ts) / 3600_000);
}
type FeedFilter =
  | "All"
  | "AI / GenAI"
  | "SWE / Full-Stack"
  | "Mumbai"
  | "Remote"
  | "Internshala"
  | "LinkedIn Jobs"
  | "LinkedIn Hidden"
  | "Wellfound"
  | "Foundit"
  | "Remote Sites";

interface ChatBubble {
  id: string;
  sender: "user" | "bot";
  text: string;
}

const FEED_FILTERS: FeedFilter[] = [
  "All",
  "AI / GenAI",
  "SWE / Full-Stack",
  "Mumbai",
  "Remote",
  "Internshala",
  "LinkedIn Jobs",
  "LinkedIn Hidden",
  "Wellfound",
  "Foundit",
  "Remote Sites",
];

const MINI_THUMBS = [
  "linear-gradient(135deg, #d6d0c4 0%, #999387 100%)",
  "linear-gradient(135deg, #c5d1d4 0%, #7d8b91 100%)",
  "linear-gradient(135deg, #d9cec2 0%, #9b8c7c 100%)",
  "linear-gradient(135deg, #cbd4c8 0%, #7e8a7b 100%)",
];

export function InternRadarApp({ initialJobs, initialProfile }: InternRadarAppProps) {
  const { isLoaded, isSignedIn, user } = useUser();
  const [showSplash, setShowSplash] = useState(true);
  const [splashFade, setSplashFade] = useState(false);
  const [jobs, setJobs] = useState<JobCard[]>(initialJobs);

  useEffect(() => {
    const t1 = setTimeout(() => setSplashFade(true), 1180);
    const t2 = setTimeout(() => setShowSplash(false), 1520);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, []);
  const [profile, setProfile] = useState<CandidateProfile>(initialProfile);
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [activeTab, setActiveTab] = useState<MainTab>("home");

  // Home state
  const [filter, setFilter] = useState<FeedFilter>("All");
  const [freshWindow, setFreshWindow] = useState<FreshnessWindow>("all");
  const [dismissedKeys, setDismissedKeys] = useState<Record<string, boolean>>({});
  const [showFilters, setShowFilters] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const [search, setSearch] = useState("");
  const [showPlusMenu, setShowPlusMenu] = useState(false);
  const [chatInput, setChatInput] = useState("");
  const [chatLoading, setChatLoading] = useState(false);
  const [chatMessages, setChatMessages] = useState<ChatBubble[]>([]);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const [undoStack, setUndoStack] = useState<{ id: string; prevStatus: TrackerStatus }[]>([]);

  useEffect(() => {
    if (chatMessages.length > 0 || chatLoading) {
      chatEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
    }
  }, [chatMessages, chatLoading]);

  // Load permanently dismissed (crossed-out) jobs from localStorage + auto-scan once per new day
  useEffect(() => {
    try {
      const raw = localStorage.getItem("kairo_dismissed_v1");
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, boolean>;
        if (parsed && typeof parsed === "object") setDismissedKeys(parsed);
      }
    } catch {
      // ignore storage errors
    }

    try {
      const todayKey = new Date().toISOString().slice(0, 10);
      const lastDay = localStorage.getItem("kairo_last_daily_scan");
      if (lastDay !== todayKey) {
        localStorage.setItem("kairo_last_daily_scan", todayKey);
        fetch("/api/scan?window=24h", { method: "POST" })
          .then((r) => r.json())
          .then((data) => {
            if (data?.ok && Array.isArray(data.jobs)) {
              setJobs(data.jobs);
              if (data.addedCount > 0) {
                flashPill(`Auto-fetched ${data.addedCount} new roles from today`);
              }
            }
          })
          .catch(() => {
            // silent background auto-scan
          });
      }
    } catch {
      // ignore
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [openedIds, setOpenedIds] = useState<Record<string, boolean>>({});

  // Applications & Referrals state
  const [appSubTab, setAppSubTab] = useState<SubStatusTab>("ready");
  const [refSubTab, setRefSubTab] = useState<SubStatusTab>("ready");

  // Top live status pill & Review Sheet
  const [statusPill, setStatusPill] = useState<string>("0-Exp · Part-Time Ready");
  const [scanning, setScanning] = useState(false);
  const [uploadingResume, setUploadingResume] = useState(false);
  const resumeInputRef = useRef<HTMLInputElement | null>(null);
  const [reviewTarget, setReviewTarget] = useState<{
    job: JobCard;
    mode: "email" | "referral" | "autofill";
  } | null>(null);

  const handleResumeUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setShowPlusMenu(false);
    setUploadingResume(true);
    flashPill(`Uploading ${file.name}...`);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/resume", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (data?.ok) {
        if (data.profile) setProfile(data.profile);
        if (Array.isArray(data.jobs)) setJobs(data.jobs);
        flashPill(`Resume updated · ${data.jobs?.length || jobs.length} roles re-scored`);
        setChatMessages((prev) => [
          ...prev.slice(-5),
          {
            id: `b-${Date.now()}`,
            sender: "bot",
            text: `Uploaded ${data.fileName} and re-scored all ${data.jobs?.length || jobs.length} internships against your updated resume!`,
          },
        ]);
      } else {
        flashPill("Resume upload failed");
      }
    } catch {
      flashPill("Resume upload error");
    } finally {
      setUploadingResume(false);
      if (resumeInputRef.current) resumeInputRef.current.value = "";
    }
  };

  const flashPill = (msg: string) => {
    setStatusPill(msg);
  };

  const updateJobStatus = async (id: string, status: TrackerStatus, recordUndo = false) => {
    const existing = jobs.find((j) => j.id === id);
    if (recordUndo && existing) {
      setUndoStack((prev) => [...prev.slice(-10), { id, prevStatus: existing.status }]);
    }
    if (existing) {
      const uKey = normUrlKey(existing.applyUrl);
      const fpKey = normJobKey(existing.company, existing.title);
      if (status === "skipped") {
        setDismissedKeys((prev) => {
          const next = { ...prev, [uKey]: true, [fpKey]: true };
          try {
            localStorage.setItem("kairo_dismissed_v1", JSON.stringify(next));
          } catch {
            // ignore
          }
          return next;
        });
      } else if (existing.status === "skipped") {
        setDismissedKeys((prev) => {
          const next = { ...prev };
          delete next[uKey];
          delete next[fpKey];
          try {
            localStorage.setItem("kairo_dismissed_v1", JSON.stringify(next));
          } catch {
            // ignore
          }
          return next;
        });
      }
    }
    setJobs((prev) => prev.map((j) => (j.id === id ? { ...j, status } : j)));
    try {
      await fetch("/api/jobs", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, status }),
      });
    } catch {
      // keep optimistic update
    }
  };

  const handleUndo = () => {
    const last = undoStack[undoStack.length - 1];
    if (!last) return;
    setUndoStack((prev) => prev.slice(0, -1));
    updateJobStatus(last.id, last.prevStatus, false);
    flashPill("Restored previous card");
  };

  const handleScanNow = async (todayOnly = false) => {
    setScanning(true);
    setShowPlusMenu(false);
    flashPill(
      todayOnly
        ? "Fetching fresh roles from past 24 hours..."
        : "Scanning Internshala, LinkedIn, Foundit & Remote..."
    );
    try {
      const endpoint = todayOnly ? "/api/scan?force=1&window=24h" : "/api/scan?force=1";
      const res = await fetch(endpoint, { method: "POST" });
      const data = await res.json();
      if (data?.ok && Array.isArray(data.jobs)) {
        setJobs(data.jobs);
        if (todayOnly) setFreshWindow("24h");
        try {
          localStorage.setItem("kairo_last_daily_scan", new Date().toISOString().slice(0, 10));
        } catch {
          // ignore
        }
        flashPill(
          data.addedCount > 0
            ? `Added ${data.addedCount} new verified roles`
            : `All ${data.total} verified roles up to date`
        );
      } else {
        flashPill("Live scan complete");
      }
    } catch {
      flashPill("Scan complete (cached roles)");
    } finally {
      setScanning(false);
    }
  };

  const handleSaveProfile = async (next: CandidateProfile) => {
    setProfile(next);
    flashPill("Preferences saved");
    try {
      await fetch("/api/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(next),
      });
    } catch {
      // ignore
    }
  };

  const handleSendChat = async (promptText?: string) => {
    const text = (promptText ?? chatInput).trim();
    if (!text || chatLoading) return;
    setShowPlusMenu(false);
    setChatInput("");
    setChatLoading(true);

    const userMsg: ChatBubble = { id: `u-${Date.now()}`, sender: "user", text };
    const nextHistory = [...chatMessages.slice(-8), userMsg];
    setChatMessages(nextHistory);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: text, history: nextHistory.slice(-6) }),
      });
      const data = await res.json();
      const botMsg: ChatBubble = {
        id: `b-${Date.now() + 1}`,
        sender: "bot",
        text: data?.reply || "Updated your feed.",
      };
      setChatMessages((prev) => [...prev.slice(-11), botMsg]);

      if (data?.action?.type === "scan") {
        handleScanNow();
      } else if (data?.action?.type === "filter" && data.action.value) {
        setFilter(data.action.value as FeedFilter);
        flashPill(`Filtered: ${data.action.value}`);
      } else if (data?.action?.type === "review" && data.action.value) {
        const target = jobs.find((j) => j.id === data.action.value);
        if (target) setReviewTarget({ job: target, mode: "email" });
      }
    } catch {
      setChatMessages((prev) => [
        ...prev.slice(-6),
        { id: `b-${Date.now() + 1}`, sender: "bot", text: "Connection hiccup — try again." },
      ]);
    } finally {
      setChatLoading(false);
    }
  };

  // Permanently non-dismissed "new" pool (for accurate Fresh Today counts)
  const freshPool = useMemo(() => {
    return jobs.filter((job) => {
      if (job.status !== "new") return false;
      if (
        dismissedKeys[normUrlKey(job.applyUrl)] ||
        dismissedKeys[normJobKey(job.company, job.title)]
      ) {
        return false;
      }
      return true;
    });
  }, [jobs, dismissedKeys]);

  const freshCounts = useMemo(() => {
    let h24 = 0;
    let h12 = 0;
    let justNow = 0;
    for (const j of freshPool) {
      const hrs = getJobAgeHours(j);
      if (hrs <= 24) h24++;
      if (hrs <= 12) h12++;
      if (hrs <= 3) justNow++;
    }
    return { all: freshPool.length, h24, h12, justNow };
  }, [freshPool]);

  // Filtered active swipe deck (new roles not yet swiped & not permanently dismissed)
  const deckJobs = useMemo(() => {
    const filtered = freshPool.filter((job) => {
      if (freshWindow === "24h" && getJobAgeHours(job) > 24) return false;
      if (freshWindow === "12h" && getJobAgeHours(job) > 12) return false;
      if (freshWindow === "justnow" && getJobAgeHours(job) > 3) return false;

      if (search.trim()) {
        const q = search.toLowerCase();
        const hay = `${job.title} ${job.company} ${job.location} ${job.tags.join(" ")} ${job.matchReason}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (filter === "Mumbai") return /mumbai|thane|navi mumbai|matunga/i.test(job.location);
      if (filter === "Remote") return /remote|work from home|wfh/i.test(job.location);
      if (filter === "LinkedIn Jobs") return job.platform === "LinkedIn Jobs";
      if (filter === "LinkedIn Hidden") return job.platform === "LinkedIn Hidden";
      if (filter === "Internshala") return job.platform === "Internshala";
      if (filter === "Wellfound") return job.platform === "Wellfound";
      if (filter === "Foundit") return job.platform === "Foundit";
      if (filter === "Remote Sites")
        return ["Wellfound", "RemoteOK", "Remotive", "Company Careers"].includes(job.platform);
      if (filter === "AI / GenAI")
        return /ai|genai|llm|agent|rag|ml/i.test(`${job.title} ${job.tags.join(" ")}`);
      if (filter === "SWE / Full-Stack")
        return /full|mern|react|next|node|software|backend|frontend/i.test(
          `${job.title} ${job.tags.join(" ")}`
        );
      return true;
    });

    if (freshWindow !== "all") {
      return [...filtered].sort((a, b) => getJobAgeHours(a) - getJobAgeHours(b));
    }
    return filtered;
  }, [freshPool, freshWindow, filter, search]);

  // Applications buckets (Ready to send = saved + top queued, In progress = applied, Sent = emailed/interview)
  const appBuckets = useMemo(() => {
    const ready = jobs.filter((j) => j.status === "saved" || j.status === "applied");
    const progress = jobs.filter((j) => j.status === "applied");
    const sent = jobs.filter((j) => j.status === "emailed" || j.status === "interview");
    return { ready, progress, sent };
  }, [jobs]);

  // Referrals buckets (High-fit roles with outreach ready)
  const refBuckets = useMemo(() => {
    const ready = jobs.filter(
      (j) =>
        j.status === "applied" ||
        j.status === "saved" ||
        (j.status === "new" && j.fitScore >= 9.0)
    );
    const progress = jobs.filter((j) => j.status === "applied");
    const sent = jobs.filter((j) => j.status === "emailed" || j.status === "interview");
    return { ready: ready.slice(0, 6), progress, sent };
  }, [jobs]);

  const activeAppList = appBuckets[appSubTab];
  const activeRefList = refBuckets[refSubTab];

  // Mandatory Full-Screen Auth Gate — users must sign in or sign up before entering Home
  if (!showSplash && !isLoaded) {
    return (
      <div
        data-theme={theme}
        className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex items-center justify-center"
      >
        <div className="flex flex-col items-center gap-3">
          <img
            src="/icon.svg"
            alt="Kairo"
            className="w-12 h-12 rounded-2xl border border-[var(--border-hairline)]"
          />
          <Loader2 className="w-4 h-4 animate-spin text-[var(--cta-bg)]" />
        </div>
      </div>
    );
  }

  if (!showSplash && isLoaded && !isSignedIn) {
    return (
      <div
        data-theme={theme}
        className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex justify-center transition-colors duration-200"
      >
        <div className="w-full max-w-[440px] min-h-screen bg-[var(--bg-canvas)] sm:border-x sm:border-[var(--border-hairline)] flex flex-col justify-between relative overflow-hidden px-6 py-8">
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 surface-auth-glow" />

          {/* Top Bar with Brand + Theme Toggle */}
          <div className="relative z-10 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <img
                src="/icon.svg"
                alt="Kairo"
                className="w-9 h-9 rounded-xl border border-[var(--border-strong)]"
              />
              <span className="text-[17px] font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
                Kairo
              </span>
            </div>
            <button
              type="button"
              onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
              className="px-3 py-1.5 rounded-full bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              {theme === "dark" ? "Light mode" : "Dark mode"}
            </button>
          </div>

          {/* Center Hero & Features */}
          <div className="relative z-10 space-y-6 my-auto py-8">
            <div className="space-y-3">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[var(--bg-surface)] border border-[var(--border-strong)] text-xs font-medium text-[var(--cta-bg)]">
                Personal internship copilot
              </span>
              <h1 className="text-[30px] font-semibold tracking-[-0.03em] leading-[1.12] text-[var(--text-primary)]">
                Find live AI and SWE internships, reach real founders.
              </h1>
              <p className="text-[14px] leading-relaxed text-[var(--text-secondary)]">
                Sign in to sync your resume, track applications, and open direct LinkedIn referral profiles.
              </p>
            </div>

            <div className="space-y-2.5">
              {[
                {
                  icon: Radar,
                  title: "Fresh daily roles across 5 platforms",
                  desc: "Internshala, LinkedIn Jobs, Hidden Posts, Wellfound, Foundit and Remote boards.",
                },
                {
                  icon: UserCheck,
                  title: "Direct LinkedIn profiles for referrals",
                  desc: "Real HR, Founder, and CTO profiles with tailored cold DMs and emails.",
                },
                {
                  icon: Sparkles,
                  title: "Zero fake mills, zero repeats",
                  desc: "Crossed-out roles stay hidden permanently and pay-to-train scams are filtered out.",
                },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.title}
                    className="rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-3.5 flex items-start gap-3"
                  >
                    <div className="w-9 h-9 rounded-xl bg-[var(--bg-elevated)] text-[var(--cta-bg)] flex items-center justify-center shrink-0">
                      <Icon className="w-4 h-4" strokeWidth={1.75} />
                    </div>
                    <div className="min-w-0">
                      <p className="text-[13px] font-semibold text-[var(--text-primary)]">
                        {item.title}
                      </p>
                      <p className="text-[12px] text-[var(--text-secondary)] leading-snug mt-0.5">
                        {item.desc}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Bottom Auth Actions (Google & GitHub via Clerk) */}
          <div className="relative z-10 space-y-2.5 pt-2">
            <SignInButton mode="modal">
              <button
                type="button"
                className="w-full h-12 rounded-full bg-[var(--cta-bg)] text-[var(--cta-ink)] text-[14px] font-semibold whitespace-nowrap hover:opacity-92 transition-opacity cursor-pointer"
              >
                Sign in with Google or GitHub
              </button>
            </SignInButton>

            <SignUpButton mode="modal">
              <button
                type="button"
                className="w-full h-11 rounded-full bg-[var(--bg-surface)] border border-[var(--border-strong)] text-[var(--text-primary)] text-[13.5px] font-medium hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
              >
                Create a new account
              </button>
            </SignUpButton>

            <p className="text-center text-[11px] text-[var(--text-muted)] pt-1">
              Secured with Google and GitHub OAuth. Your resume and tracker stay private to your account.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      data-theme={theme}
      className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex justify-center transition-colors duration-200"
    >
      <div className="w-full max-w-[440px] min-h-screen bg-[var(--bg-canvas)] sm:border-x sm:border-[var(--border-hairline)] flex flex-col relative pb-28">
        {/* Kairo Launch Transition Splash Screen with Fading Background Watermark */}
        {showSplash && (
          <div
            className={`fixed inset-0 z-50 bg-[var(--bg-canvas)] flex flex-col items-center justify-center overflow-hidden transition-opacity duration-300 ${
              splashFade ? "opacity-0 pointer-events-none" : "opacity-100"
            }`}
          >
            {/* Atmospheric Background "Kairo" Watermark appearing & disappearing */}
            <span
              aria-hidden="true"
              className="animate-kairo-watermark select-none pointer-events-none absolute text-[88px] sm:text-[104px] font-semibold tracking-[-0.04em] text-[var(--text-primary)] leading-none"
            >
              Kairo
            </span>

            {/* Foreground Kairo Monogram + Wordmark */}
            <div className="animate-kairo-splash relative z-10 flex flex-col items-center gap-3.5">
              <img
                src="/icon.svg"
                alt="Kairo"
                className="w-20 h-20 rounded-[22px] border border-[var(--border-hairline)]"
              />
              <span className="text-[20px] font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
                Kairo
              </span>
            </div>
          </div>
        )}
        {/* Hidden Native Resume File Picker (Triggered from + Menu or Profile) */}
        <input
          ref={resumeInputRef}
          type="file"
          accept=".pdf,.txt,.md,application/pdf,text/plain"
          onChange={handleResumeUpload}
          className="hidden"
        />

        {/* ================= HOME TAB ================= */}
        {activeTab === "home" && (
          <>
            {/* Quiet Apple-Grade Floating Pill Top Bar */}
            <header className="sticky top-0 z-30 px-4 pt-3.5 pb-2.5 bg-[var(--bg-canvas)] border-b border-[var(--border-hairline)]">
              {showSearch ? (
                <div className="flex items-center gap-2">
                  <div className="flex-1 flex items-center gap-2 h-11 px-3.5 rounded-full bg-[var(--bg-surface)] border border-[var(--border-hairline)] focus-within:border-[var(--border-strong)] transition-colors">
                    <Search className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                    <input
                      type="text"
                      autoFocus
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Search roles, skills, Mumbai..."
                      className="w-full bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:outline-none border-0"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setShowSearch(false);
                      setSearch("");
                    }}
                    className="w-11 h-11 rounded-full bg-[var(--bg-surface)] border border-[var(--border-hairline)] flex items-center justify-center text-[var(--text-primary)] cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setShowSearch(true)}
                    aria-label="Search roles"
                    className="w-11 h-11 rounded-full bg-[var(--bg-surface)] border border-[var(--border-hairline)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer shrink-0"
                  >
                    <Search className="w-4 h-4" />
                  </button>

                  <div className="flex flex-col items-center min-w-0">
                    <button
                      type="button"
                      onClick={() => handleScanNow(false)}
                      disabled={scanning || uploadingResume}
                      className="inline-flex items-center gap-2 h-10 px-3.5 rounded-full bg-[var(--bg-surface)] border border-[var(--border-hairline)] max-w-[235px] cursor-pointer hover:border-[var(--border-strong)]"
                    >
                      <span className="w-5 h-5 rounded-full bg-emerald-500 text-zinc-950 flex items-center justify-center shrink-0">
                        {scanning || uploadingResume ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <Check className="w-3 h-3 stroke-[3]" />
                        )}
                      </span>
                      <span className="text-[12.5px] font-medium text-[var(--text-primary)] truncate">
                        {statusPill}
                      </span>
                    </button>
                    <span className="mt-1 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[var(--bg-elevated)] text-[11px] font-medium text-[var(--text-secondary)]">
                      <img src="/icon.svg" alt="Kairo" className="w-3.5 h-3.5 rounded-[4px]" />
                      Kairo
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowFilters((v) => !v)}
                    aria-label="Filter roles"
                    className={`w-11 h-11 rounded-full border flex items-center justify-center cursor-pointer shrink-0 transition-colors ${
                      showFilters || filter !== "All"
                        ? "bg-[var(--cta-bg)] text-[var(--cta-ink)] border-transparent"
                        : "bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    <SlidersHorizontal className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* Expandable Filter Chips */}
              {(showFilters || filter !== "All") && (
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-3 pb-0.5">
                  {FEED_FILTERS.map((f) => {
                    const active = filter === f;
                    return (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setFilter(f)}
                        className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-medium border transition-colors cursor-pointer ${
                          active
                            ? "bg-[var(--cta-bg)] text-[var(--cta-ink)] border-transparent font-semibold"
                            : "bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-hairline)] hover:text-[var(--text-primary)]"
                        }`}
                      >
                        {f}
                      </button>
                    );
                  })}
                </div>
              )}
            </header>

            {/* Main Swipe Stream */}
            <main className="flex-1 px-4 pt-2 pb-44 space-y-3.5">
              {/* History & Date Pill + Prominent Clerk Sign-In when Signed Out */}
              {isLoaded && !isSignedIn && (
                <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-2.5 flex items-center justify-between gap-2.5">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[var(--text-primary)] truncate">
                      Sign in with Google or GitHub
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)] truncate">
                      Save your private resume & applied tracker
                    </p>
                  </div>
                  <SignInButton mode="modal">
                    <button
                      type="button"
                      className="shrink-0 h-8 px-3.5 rounded-full bg-[var(--cta-bg)] text-[var(--cta-ink)] text-xs font-semibold hover:opacity-90 cursor-pointer"
                    >
                      Sign in
                    </button>
                  </SignInButton>
                </div>
              )}

              {/* Dedicated Fresh Today Bar (All, 24h, 12h, Just now + 1-tap Fetch Today) */}
              <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-2 space-y-1.5">
                <div className="flex items-center justify-between gap-2 px-1">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-xs font-medium text-[var(--text-primary)] truncate">
                      Fresh Today
                    </span>
                    <span className="text-[11px] text-[var(--accent-emerald)] font-mono-num">
                      {freshCounts.h24} in 24h
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={scanning}
                    onClick={() => handleScanNow(true)}
                    className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-[11px] font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)] disabled:opacity-50 cursor-pointer"
                  >
                    <RefreshCw className={`w-3 h-3 ${scanning ? "animate-spin" : ""}`} />
                    Fetch today
                  </button>
                </div>

                <div className="grid grid-cols-4 gap-1 bg-[var(--bg-elevated)] p-1 rounded-full">
                  {(
                    [
                      ["all", `All (${freshCounts.all})`],
                      ["24h", `24h (${freshCounts.h24})`],
                      ["12h", `12h (${freshCounts.h12})`],
                      ["justnow", `Just now (${freshCounts.justNow})`],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setFreshWindow(key)}
                      className={`py-1 rounded-full text-[10.5px] font-medium transition-colors cursor-pointer truncate px-1 ${
                        freshWindow === key
                          ? "bg-[var(--bubble-user-bg)] text-[var(--bubble-user-ink)] font-semibold"
                          : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Status Lead-in */}
              <p className="text-[12.5px] text-[var(--text-secondary)] px-0.5">
                <strong className="text-[var(--text-primary)]">{deckJobs.length} verified roles</strong>{" "}
                {freshWindow === "all"
                  ? "matched to your resume"
                  : freshWindow === "24h"
                    ? "from the past 24 hours"
                    : freshWindow === "12h"
                      ? "from the past 12 hours"
                      : "posted just now"}
                . {appBuckets.ready.length} queued in Applications.
              </p>

              {/* THE SWIPEABLE STACKED CARD DECK */}
              <SwipeCardDeck
                jobs={deckJobs}
                openedIds={openedIds}
                canUndo={undoStack.length > 0}
                onUndo={handleUndo}
                onMarkOpened={(job) => {
                  setOpenedIds((prev) => ({ ...prev, [job.id]: true }));
                  flashPill(`Opened ${job.company} · Card kept for Review`);
                }}
                onSwipeRight={(job) => {
                  updateJobStatus(job.id, "applied", true);
                  flashPill(`Tracked ${job.company} in Applications`);
                }}
                onSwipeLeft={(job) => {
                  updateJobStatus(job.id, "skipped", true);
                  flashPill(`Skipped ${job.company}`);
                }}
                onSave={(job) => {
                  updateJobStatus(job.id, "saved", true);
                  flashPill(`Saved ${job.company}`);
                }}
                onReview={(job) => setReviewTarget({ job, mode: "autofill" })}
                onOpenReferrals={(job) => setReviewTarget({ job, mode: "referral" })}
              />

              {/* WhatsApp-Style Chat Thread (Kairo Left · You Right in Deep Emerald) */}
              <section className="pt-2 space-y-2.5">
                <div className="flex items-center justify-between px-0.5">
                  <div className="flex items-center gap-1.5">
                    <img src="/icon.svg" alt="Kairo" className="w-4 h-4 rounded-[4px]" />
                    <span className="text-xs font-medium text-[var(--text-secondary)]">
                      Kairo chat
                    </span>
                  </div>
                  {chatMessages.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setChatMessages([])}
                      className="text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      Clear chat
                    </button>
                  )}
                </div>

                {chatMessages.length === 0 && !chatLoading ? (
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      "Top AI Agent roles",
                      "Best remote internships",
                      "Draft a referral DM",
                      "Scan all platforms now",
                    ].map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        onClick={() => handleSendChat(prompt)}
                        className="px-3 py-1.5 rounded-full bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[11.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)] transition-colors cursor-pointer"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="space-y-3">
                    {chatMessages.map((m) =>
                      m.sender === "user" ? (
                        <div key={m.id} className="flex flex-col items-end gap-0.5">
                          <span className="text-[10px] text-[var(--text-muted)] pr-1">You</span>
                          <div className="max-w-[78%] px-3.5 py-2 rounded-2xl rounded-br-[4px] bg-[var(--bubble-user-bg)] text-[var(--bubble-user-ink)] text-[13px] font-medium leading-relaxed whitespace-pre-line">
                            {m.text}
                          </div>
                        </div>
                      ) : (
                        <div key={m.id} className="flex items-end gap-2 justify-start">
                          <img
                            src="/icon.svg"
                            alt="Kairo"
                            className="w-6 h-6 rounded-full border border-[var(--border-hairline)] shrink-0 mb-0.5"
                          />
                          <div className="flex flex-col items-start gap-0.5 max-w-[82%] min-w-0">
                            <span className="text-[10px] text-[var(--text-muted)] pl-1">Kairo</span>
                            <div className="px-3.5 py-2.5 rounded-2xl rounded-bl-[4px] bg-[var(--bubble-bot-bg)] border border-[var(--bubble-bot-border)] text-[13px] text-[var(--text-primary)] leading-relaxed whitespace-pre-line">
                              {m.text}
                            </div>
                          </div>
                        </div>
                      )
                    )}
                    {chatLoading && (
                      <div className="flex items-end gap-2 justify-start">
                        <img
                          src="/icon.svg"
                          alt="Kairo"
                          className="w-6 h-6 rounded-full border border-[var(--border-hairline)] shrink-0 mb-0.5"
                        />
                        <div className="px-3.5 py-2 rounded-2xl rounded-bl-[4px] bg-[var(--bubble-bot-bg)] border border-[var(--bubble-bot-border)] text-xs text-[var(--text-secondary)] inline-flex items-center gap-2">
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--accent-emerald)]" />
                          Thinking…
                        </div>
                      </div>
                    )}
                    <div ref={chatEndRef} className="h-2" />
                  </div>
                )}
              </section>
            </main>

            {/* + Quick Action Popover with Real Change Resume Upload */}
            {showPlusMenu && (
              <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/60">
                <div className="fixed inset-0" onClick={() => setShowPlusMenu(false)} />
                <div className="relative z-10 w-full max-w-[440px] px-4 pb-36 space-y-2.5 animate-pop-in">
                  {[
                    {
                      icon: Upload,
                      label: profile.resumeFileName
                        ? `Change resume (${profile.resumeFileName})`
                        : "Change resume (upload PDF or TXT)",
                      action: () => resumeInputRef.current?.click(),
                    },
                    {
                      icon: RefreshCw,
                      label: "Scan live jobs now",
                      action: () => handleScanNow(),
                    },
                    {
                      icon: EyeOff,
                      label: "Show hidden LinkedIn posts",
                      action: () => handleSendChat("Show hidden LinkedIn jobs"),
                    },
                    {
                      icon: Briefcase,
                      label: "Show Mumbai roles only",
                      action: () => handleSendChat("Show Mumbai roles"),
                    },
                    {
                      icon: Send,
                      label: "How auto-fill works",
                      action: () => handleSendChat("How does auto-apply work?"),
                    },
                    {
                      icon: FileText,
                      label: "View resume and filters",
                      action: () => {
                        setShowPlusMenu(false);
                        setActiveTab("profile");
                      },
                    },
                  ].map((item, idx) => {
                    const Icon = item.icon;
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={item.action}
                        className="flex items-center gap-3.5 text-left group cursor-pointer"
                      >
                        <span className="w-11 h-11 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-hairline)] flex items-center justify-center text-[var(--text-primary)] group-hover:bg-[var(--bg-pill)]">
                          <Icon className="w-4 h-4" strokeWidth={1.5} />
                        </span>
                        <span className="text-[15px] font-medium text-white">{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Floating Chat Composer Above Pill Nav */}
            <div className="fixed bottom-[82px] left-1/2 -translate-x-1/2 w-full max-w-[440px] px-4 z-30">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSendChat();
                }}
                className="flex items-center gap-2"
              >
                <button
                  type="button"
                  onClick={() => setShowPlusMenu((v) => !v)}
                  aria-label="Quick actions and Change Resume"
                  className="w-11 h-11 rounded-full glass-pill flex items-center justify-center text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer shrink-0"
                >
                  {showPlusMenu ? <X className="w-4 h-4" /> : <Plus className="w-5 h-5" />}
                </button>
                <div className="flex-1 h-11 rounded-full glass-pill px-4 flex items-center gap-2 focus-within:border-[var(--border-strong)] transition-colors">
                  <input
                    type="text"
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder="Ask Kairo anything..."
                    className="w-full bg-transparent text-[13.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:outline-none border-0"
                  />
                  {chatInput.trim() && (
                    <button
                      type="submit"
                      className="w-7 h-7 rounded-full bg-[var(--cta-bg)] text-[var(--cta-ink)] flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </form>
            </div>
          </>
        )}

        {/* ================= APPLICATIONS TAB ================= */}
        {activeTab === "applications" && (
          <main className="flex-1 px-4 pt-6 pb-8 space-y-5">
            <h1 className="text-[28px] font-semibold tracking-[-0.025em]">Applications</h1>

            {/* Atmospheric Hero Status Card */}
            <div className="rounded-[24px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
              <div className="h-28 relative p-3.5 surface-hero-apps">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-black/55 text-xs font-medium text-white">
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  All caught up
                </span>
              </div>
              <div className="p-4">
                <h2 className="text-[16px] font-semibold">All your questions are answered</h2>
                <p className="text-[13px] text-[var(--text-secondary)] mt-1 leading-relaxed">
                  Review any pre-filled form or cold email below before sending. Nothing submits
                  without your approval.
                </p>
              </div>
            </div>

            {/* Segmented Pill Tabs */}
            <div className="grid grid-cols-3 gap-1 bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-1 rounded-2xl">
              {(
                [
                  ["ready", "Ready to send", appBuckets.ready.length],
                  ["progress", "In progress", appBuckets.progress.length],
                  ["sent", "Sent", appBuckets.sent.length],
                ] as const
              ).map(([id, label, count]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setAppSubTab(id)}
                  className={`py-2 rounded-xl text-xs font-medium transition-colors cursor-pointer ${
                    appSubTab === id
                      ? "bg-[var(--bg-pill)] text-[var(--text-primary)]"
                      : "text-[var(--text-secondary)]"
                  }`}
                >
                  {label} <span className="font-mono-num opacity-70">{count}</span>
                </button>
              ))}
            </div>

            {/* List Card Container */}
            <section className="rounded-[24px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-[15px] font-semibold">
                    {activeAppList.length} {appSubTab === "sent" ? "sent" : "ready to send"}
                  </h3>
                  <p className="text-xs text-[var(--text-muted)] mt-0.5">
                    Sent from {profile.email}
                  </p>
                </div>
                {activeAppList.length > 0 && appSubTab !== "sent" && (
                  <button
                    type="button"
                    onClick={() => setReviewTarget({ job: activeAppList[0], mode: "autofill" })}
                    className="h-9 px-4 rounded-full bg-[var(--cta-bg)] text-[var(--cta-ink)] text-xs font-semibold hover:opacity-90 cursor-pointer"
                  >
                    Review next
                  </button>
                )}
              </div>

              {activeAppList.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)] py-6 text-center">
                  Swipe right on any card in Home to queue applications here.
                </p>
              ) : (
                <div className="divide-y divide-[var(--border-hairline)]">
                  {activeAppList.map((job, idx) => (
                    <div key={job.id} className="py-3 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className="w-11 h-11 rounded-xl shrink-0 border border-white/10"
                          style={{ background: MINI_THUMBS[idx % MINI_THUMBS.length] }}
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <p className="text-[14px] font-semibold truncate">{job.title}</p>
                            <span className="shrink-0 px-2 py-0.5 rounded-full bg-[var(--bg-pill)] border border-[var(--border-hairline)] text-[10px] font-medium text-[var(--text-secondary)]">
                              {job.platform}
                            </span>
                          </div>
                          <p className="text-xs text-[var(--text-secondary)] truncate flex items-center gap-1 mt-0.5">
                            <Mail className="w-3 h-3 shrink-0" />
                            {job.company} · {job.location}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setReviewTarget({ job, mode: "autofill" })}
                        className="shrink-0 h-9 px-4 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-pill)] cursor-pointer"
                      >
                        Review
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </main>
        )}

        {/* ================= REFERRALS TAB ================= */}
        {activeTab === "referrals" && (
          <main className="flex-1 px-4 pt-6 pb-8 space-y-5">
            <h1 className="text-[28px] font-semibold tracking-[-0.025em]">Referrals</h1>

            <div className="rounded-[24px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden">
              <div className="h-28 relative p-3.5 surface-hero-refs">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-black/55 text-xs font-medium text-white">
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  All caught up
                </span>
              </div>
              <div className="p-4">
                <h2 className="text-[16px] font-semibold">Founder & HR outreach ready</h2>
                <p className="text-[13px] text-[var(--text-secondary)] mt-1 leading-relaxed">
                  Personalized cold emails and LinkedIn notes referencing Finexa, Sahaya.AI, and
                  FinSage.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-1 bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-1 rounded-2xl">
              {(
                [
                  ["ready", "Ready to send", refBuckets.ready.length],
                  ["progress", "In progress", refBuckets.progress.length],
                  ["sent", "Sent", refBuckets.sent.length],
                ] as const
              ).map(([id, label, count]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setRefSubTab(id)}
                  className={`py-2 rounded-xl text-xs font-medium transition-colors cursor-pointer ${
                    refSubTab === id
                      ? "bg-[var(--bg-pill)] text-[var(--text-primary)]"
                      : "text-[var(--text-secondary)]"
                  }`}
                >
                  {label} <span className="font-mono-num opacity-70">{count}</span>
                </button>
              ))}
            </div>

            <section className="rounded-[24px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-[15px] font-semibold">
                    {activeRefList.length} ready to send
                  </h3>
                  <p className="text-xs text-[var(--text-muted)] mt-0.5">
                    Tap Review to inspect contacts, cold email, or LinkedIn DM.
                  </p>
                </div>
                {activeRefList.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setReviewTarget({ job: activeRefList[0], mode: "referral" })}
                    className="h-9 px-4 rounded-full bg-[var(--cta-bg)] text-[var(--cta-ink)] text-xs font-semibold hover:opacity-90 cursor-pointer"
                  >
                    Open first
                  </button>
                )}
              </div>

              <div className="divide-y divide-[var(--border-hairline)]">
                {activeRefList.map((job) => (
                  <div key={job.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-11 h-11 rounded-full bg-[var(--bg-pill)] flex items-center justify-center text-xs font-semibold text-[var(--text-primary)] shrink-0">
                        {job.company.slice(0, 2).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <p className="text-[14px] font-semibold truncate">{job.company}</p>
                          <span className="shrink-0 px-2 py-0.5 rounded-full bg-[var(--bg-pill)] border border-[var(--border-hairline)] text-[10px] font-medium text-[var(--text-secondary)]">
                            {job.platform}
                          </span>
                        </div>
                        <p className="text-xs text-[var(--text-secondary)] truncate mt-0.5">
                          {job.recruiterEmail
                            ? `Email to ${job.recruiterEmail}`
                            : `LinkedIn note · ${job.title}`}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setReviewTarget({ job, mode: "email" })}
                      className="shrink-0 h-9 px-4 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-pill)] cursor-pointer"
                    >
                      Review
                    </button>
                  </div>
                ))}
              </div>
            </section>
          </main>
        )}

        {/* ================= PROFILE TAB ================= */}
        {activeTab === "profile" && (
          <main className="flex-1 px-4 pt-6 pb-8 space-y-5">
            <div className="flex items-center justify-between">
              <h1 className="text-[18px] font-semibold">Profile</h1>
              {isLoaded && isSignedIn ? (
                <UserButton />
              ) : (
                <SignInButton mode="modal">
                  <button
                    type="button"
                    className="h-9 px-4 rounded-full bg-[var(--cta-bg)] text-[var(--cta-ink)] text-xs font-semibold cursor-pointer"
                  >
                    Sign in
                  </button>
                </SignInButton>
              )}
            </div>

            {/* Atmospheric Identity Card */}
            <div className="rounded-[24px] border border-[var(--border-hairline)] p-5 h-44 flex flex-col justify-between relative overflow-hidden surface-hero-profile">
              <div className="flex items-center justify-end gap-1.5 text-white/90 font-semibold text-sm">
                <img src="/icon.svg" alt="Kairo" className="w-4 h-4 rounded-[4px]" />
                Kairo
              </div>
              <div className="flex items-end justify-between gap-3">
                <div>
                  <h2 className="text-[26px] font-semibold text-white leading-none">
                    {user?.firstName || "Omkar"}
                  </h2>
                  <p className="text-[11px] text-white/70 mt-1.5">
                    {user?.primaryEmailAddress?.emailAddress || "Fr. CRCE Mumbai · CGPA 8.05"}
                  </p>
                </div>
                <div className="text-right text-[12px] text-white/85 leading-snug font-medium">
                  <p>AI Engineering</p>
                  <p>Full-Stack Dev</p>
                  <p>Software Engineering</p>
                </div>
              </div>
            </div>

            {/* 2x2 Stats Bento Grid */}
            <section className="space-y-2.5">
              <h2 className="text-[18px] font-semibold">Your stats</h2>
              <div className="grid grid-cols-2 gap-2.5">
                {[
                  {
                    value: appBuckets.ready.length,
                    label: "Queued for apply",
                    icon: Send,
                  },
                  {
                    value: appBuckets.sent.length,
                    label: "Sent via Copilot",
                    icon: Sparkles,
                  },
                  {
                    value: deckJobs.length,
                    label: "Live roles in deck",
                    icon: Calendar,
                  },
                  {
                    value: jobs.filter((j) => j.platform === "LinkedIn Hidden").length,
                    label: "Hidden LinkedIn",
                    icon: UserCheck,
                  },
                ].map((stat, i) => {
                  const Icon = stat.icon;
                  return (
                    <div
                      key={i}
                      className="rounded-[22px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-4 flex flex-col justify-between h-32"
                    >
                      <div className="flex items-start justify-between">
                        <span className="font-mono-num text-[26px] font-semibold leading-none">
                          {stat.value}
                        </span>
                        <Icon className="w-4 h-4 text-[var(--text-muted)]" />
                      </div>
                      <p className="text-xs text-[var(--text-secondary)] leading-snug">
                        {stat.label}
                      </p>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* LOOK: Light / Dark Appearance Switcher */}
            <section className="space-y-2">
              <p className="text-xs font-medium text-[var(--text-muted)] px-1">
                Look
              </p>
              <div className="rounded-[22px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] px-4 py-3 flex items-center justify-between">
                <span className="text-[14px] font-medium">Appearance</span>
                <div className="inline-flex bg-[var(--bg-elevated)] p-1 rounded-full border border-[var(--border-hairline)]">
                  {(["light", "dark"] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setTheme(t)}
                      className={`px-3.5 py-1 rounded-full text-xs font-medium capitalize transition-colors cursor-pointer ${
                        theme === t
                          ? "bg-[var(--bg-pill)] text-[var(--text-primary)]"
                          : "text-[var(--text-muted)]"
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>
            </section>

            {/* PREFERENCES Grouped Card */}
            <section className="space-y-2">
              <p className="text-xs font-medium text-[var(--text-muted)] px-1">
                Preferences
              </p>
              <div className="rounded-[22px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] divide-y divide-[var(--border-hairline)]">
                {(
                  [
                    ["strictZeroExp", "Strictly 0 Experience", "Reject JDs asking for 1+ yr exp"],
                    ["partTimeOnly", "Part-Time & Flexible Only", "Student-friendly schedule"],
                    ["hideUnpaidNgo", "Hide Unpaid NGO Posts", "Paid internships prioritized"],
                    [
                      "includeHiddenLinkedIn",
                      "LinkedIn Hidden Posts",
                      "Past-7-day founder & recruiter posts",
                    ],
                  ] as const
                ).map(([key, title, subtitle]) => {
                  const checked = profile.preferences[key];
                  return (
                    <div
                      key={key}
                      className="px-4 py-3.5 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-[14px] font-medium">{title}</p>
                        <p className="text-xs text-[var(--text-muted)]">{subtitle}</p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={checked}
                        onClick={() =>
                          handleSaveProfile({
                            ...profile,
                            preferences: { ...profile.preferences, [key]: !checked },
                          })
                        }
                        className={`w-11 h-6 rounded-full p-0.5 transition-colors cursor-pointer shrink-0 ${
                          checked ? "bg-emerald-500" : "bg-[var(--bg-pill)]"
                        }`}
                      >
                        <span
                          className={`block w-5 h-5 rounded-full bg-white transition-transform ${
                            checked ? "translate-x-5" : "translate-x-0"
                          }`}
                        />
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Phone PWA Install Note */}
            <section className="rounded-[22px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-4 flex items-start gap-3">
              <Smartphone className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
              <div className="text-xs text-[var(--text-secondary)] leading-relaxed">
                <p className="font-semibold text-[var(--text-primary)] mb-0.5">
                  Pin to Phone Home Screen
                </p>
                Deploy to Vercel with <code>FIRECRAWL_API_KEY</code>, open on your phone, and tap{" "}
                <strong>Add to Home Screen</strong>. Daily 9:00 AM IST scans run automatically.
              </div>
            </section>
          </main>
        )}

        {/* ================= APPLE-GRADE FLOATING GLASS PILL NAV ================= */}
        <nav className="fixed bottom-3.5 left-1/2 -translate-x-1/2 w-[calc(100%-2rem)] max-w-[408px] z-30 glass-pill rounded-full px-2 py-1.5 dock-elevation">
          <div className="grid grid-cols-4 gap-1">
            {(
              [
                { id: "home" as const, label: "Home", icon: Home, badge: 0 },
                {
                  id: "applications" as const,
                  label: "Applications",
                  icon: Send,
                  badge: appBuckets.ready.length,
                },
                {
                  id: "referrals" as const,
                  label: "Referrals",
                  icon: Mail,
                  badge: refBuckets.ready.length,
                },
                { id: "profile" as const, label: "Profile", icon: User, badge: 0 },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`relative flex flex-col items-center justify-center gap-0.5 py-2 rounded-full transition-colors cursor-pointer ${
                    active
                      ? "bg-[var(--bg-pill)] text-[var(--text-primary)] font-semibold"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  <div className="relative">
                    <Icon className="w-[18px] h-[18px]" />
                    {item.badge > 0 && (
                      <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-[var(--bg-badge)] text-[11px] font-mono-num font-medium text-white flex items-center justify-center border border-[var(--border-hairline)]">
                        {item.badge}
                      </span>
                    )}
                  </div>
                  <span className="text-[10.5px] leading-tight">{item.label}</span>
                </button>
              );
            })}
          </div>
        </nav>

        {/* Slide-Up Review Email / Auto-Fill / Resume Sheet */}
        <ReviewEmailSheet
          job={reviewTarget?.job ?? null}
          mode={reviewTarget?.mode ?? "email"}
          resumeFileName={profile.resumeFileName}
          onClose={() => setReviewTarget(null)}
          onStatusChange={(id, status) => {
            updateJobStatus(id, status, false);
            flashPill(status === "emailed" ? "Marked as Sent" : "Opened Application Form");
          }}
        />
      </div>
    </div>
  );
}
