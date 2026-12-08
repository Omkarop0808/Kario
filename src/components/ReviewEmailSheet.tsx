"use client";

import { useEffect, useState } from "react";
import {
  ArrowUpRight,
  Check,
  ClipboardCheck,
  Copy,
  FileText,
  Loader2,
  Pencil,
  Send,
  ShieldCheck,
  X,
} from "lucide-react";
import { JobCard, OutreachPack, TrackerStatus } from "@/lib/types";

interface ReviewEmailSheetProps {
  job: JobCard | null;
  mode?: "email" | "referral" | "autofill";
  resumeFileName?: string;
  onClose: () => void;
  onStatusChange: (id: string, status: TrackerStatus) => void;
}

export function ReviewEmailSheet({
  job,
  mode = "email",
  resumeFileName,
  onClose,
  onStatusChange,
}: ReviewEmailSheetProps) {
  const [activeMode, setActiveMode] = useState<"email" | "resume" | "autofill">(
    mode === "autofill" ? "autofill" : "email"
  );
  const [loading, setLoading] = useState(false);
  const [pack, setPack] = useState<OutreachPack | null>(null);
  const [subject, setSubject] = useState("");
  const [emailBody, setEmailBody] = useState("");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [autoFillDraft, setAutoFillDraft] = useState<OutreachPack["autoFill"] | null>(null);

  useEffect(() => {
    if (!job) {
      setPack(null);
      return;
    }
    setActiveMode(mode === "autofill" ? "autofill" : "email");
    setLoading(true);
    fetch("/api/outreach", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jobId: job.id, verifyLive: false }),
    })
      .then((r) => r.json())
      .then((data) => {
        if (data?.outreach) {
          setPack(data.outreach);
          setSubject(data.outreach.coldEmail.subject);
          setEmailBody(
            mode === "referral" ? data.outreach.linkedinDm : data.outreach.coldEmail.body
          );
          setAutoFillDraft(data.outreach.autoFill);
        }
      })
      .finally(() => setLoading(false));
  }, [job, mode]);

  if (!job) return null;

  const copyText = (key: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1600);
  };

  const primaryContact = pack?.contacts[0];
  const mailtoHref = `mailto:${encodeURIComponent(
    primaryContact?.email || job.recruiterEmail || ""
  )}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(emailBody)}`;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60">
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />

      <div className="relative z-10 w-full max-w-[440px] max-h-[90vh] rounded-t-[24px] bg-[var(--bg-surface)] border-t border-x border-[var(--border-hairline)] flex flex-col animate-sheet-up text-[var(--text-primary)]">
        <div className="pt-3 pb-3 px-5 border-b border-[var(--border-hairline)]">
          <div className="w-10 h-1 rounded-full bg-[var(--bg-pill)] mx-auto mb-3.5" />
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-[18px] font-semibold leading-tight text-[var(--text-primary)]">
                {mode === "referral" ? `Referrals at ${job.company}` : `Email to ${job.company}`}
              </h2>
              <p className="text-xs text-[var(--text-secondary)] mt-1">
                From omkarpatilop0826@gmail.com
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close review sheet"
              className="w-9 h-9 rounded-full bg-[var(--bg-elevated)] text-[var(--text-secondary)] flex items-center justify-center hover:text-[var(--text-primary)] cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" strokeWidth={1.5} />
            </button>
          </div>

          <div className="grid grid-cols-3 gap-1 bg-[var(--bg-elevated)] p-1 rounded-full mt-3.5">
            {(
              [
                ["email", "Contacts & DM"],
                ["autofill", "Auto-fill form"],
                ["resume", "Resume fixes"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setActiveMode(id)}
                className={`py-1.5 rounded-full text-xs font-medium transition-colors cursor-pointer ${
                  activeMode === id
                    ? "bg-[var(--bg-pill)] text-[var(--text-primary)]"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {loading || !pack ? (
            <div className="py-16 flex flex-col items-center justify-center gap-2.5 text-[var(--text-secondary)]">
              <Loader2 className="w-5 h-5 animate-spin text-[var(--text-primary)]" strokeWidth={1.5} />
              <p className="text-xs">Loading HR & founder contacts…</p>
            </div>
          ) : activeMode === "email" ? (
            <>
              <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] overflow-hidden">
                <div className="h-12 w-full" style={{ background: "var(--banner-1)" }} />
                <div className="p-3 flex items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-hairline)] flex items-center justify-center text-xs font-semibold text-[var(--text-primary)] shrink-0">
                      {job.company.slice(0, 1).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <p className="text-[13px] font-semibold text-[var(--text-primary)] truncate">
                        {job.title}
                      </p>
                      <p className="text-xs text-[var(--text-secondary)] truncate">
                        {job.company} ({job.platform})
                      </p>
                    </div>
                  </div>
                  <a
                    href={job.applyUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--bg-pill)] text-xs font-medium text-[var(--text-primary)]"
                  >
                    Open <ArrowUpRight className="w-3 h-3" strokeWidth={1.5} />
                  </a>
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-xs text-[var(--text-secondary)]">
                  Company contacts (HR priority, then Founder and CTO)
                </p>
                {pack.contacts.map((c, idx) => (
                  <div
                    key={idx}
                    className="rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] p-3 flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-9 h-9 rounded-full bg-[var(--bg-pill)] flex items-center justify-center text-xs font-medium text-[var(--text-primary)] shrink-0">
                        {c.name.slice(0, 2).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <p className="text-[13px] font-medium text-[var(--text-primary)] truncate">
                          {c.name}
                        </p>
                        <p className="text-xs text-[var(--text-secondary)] truncate">
                          {c.email ? `${c.role}, ${c.email}` : c.role}
                        </p>
                      </div>
                    </div>
                    <a
                      href={c.linkedinSearchUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--bg-pill)] text-xs font-medium text-[var(--text-primary)] hover:opacity-90"
                    >
                      {c.isDirectProfile ? (
                        <>
                          <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent-emerald)]" />
                          Profile
                        </>
                      ) : (
                        "Search"
                      )}
                      <ArrowUpRight className="w-3 h-3" strokeWidth={1.5} />
                    </a>
                  </div>
                ))}
              </div>

              <div className="space-y-1.5">
                <p className="text-xs text-[var(--text-secondary)]">
                  Message (tap to edit directly)
                </p>
                <div className="rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] p-3.5 space-y-2.5">
                  <input
                    type="text"
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    className="w-full bg-transparent text-[13px] font-semibold text-[var(--text-primary)] border-b border-[var(--border-hairline)] pb-2 focus:outline-none"
                  />
                  <textarea
                    rows={7}
                    value={emailBody}
                    onChange={(e) => setEmailBody(e.target.value)}
                    className="w-full bg-transparent text-[13px] text-[var(--text-secondary)] leading-relaxed focus:outline-none resize-none"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <p className="text-xs text-[var(--text-secondary)]">Attachment</p>
                <div className="rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] p-3 flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-[var(--bg-pill)] flex items-center justify-center text-[var(--text-secondary)]">
                    <FileText className="w-5 h-5" strokeWidth={1.5} />
                  </div>
                  <div>
                    <p className="text-[13px] font-medium text-[var(--text-primary)]">
                      {resumeFileName || "Omkar_Patil_Resume.pdf"}
                    </p>
                    <p className="text-xs text-[var(--text-muted)]">
                      Portfolio linked: portfolio-op-blue.vercel.app
                    </p>
                  </div>
                </div>
              </div>
            </>
          ) : activeMode === "autofill" && autoFillDraft ? (
            <div className="space-y-3">
              <div className="rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] p-3 flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-[var(--accent-emerald)] shrink-0 mt-0.5" strokeWidth={1.5} />
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  Review and edit any field below before opening the form. Nothing is submitted
                  automatically.
                </p>
              </div>

              {(
                [
                  ["fullName", "Full name"],
                  ["email", "Email"],
                  ["phone", "Phone"],
                  ["college", "College"],
                  ["degreeAndCgpa", "Degree and CGPA"],
                  ["portfolioUrl", "Portfolio URL"],
                  ["availability", "Availability"],
                ] as const
              ).map(([field, label]) => (
                <div key={field} className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-[var(--text-secondary)]">{label}</span>
                    <button
                      type="button"
                      onClick={() => copyText(field, autoFillDraft[field])}
                      className="text-xs text-[var(--text-primary)] inline-flex items-center gap-1 cursor-pointer"
                    >
                      {copiedKey === field ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      {copiedKey === field ? "Copied" : "Copy"}
                    </button>
                  </div>
                  <input
                    type="text"
                    value={autoFillDraft[field]}
                    onChange={(e) =>
                      setAutoFillDraft({ ...autoFillDraft, [field]: e.target.value })
                    }
                    className="w-full h-9 px-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)]"
                  />
                </div>
              ))}

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-[var(--text-secondary)]">Why should we hire you</span>
                  <button
                    type="button"
                    onClick={() => copyText("why", autoFillDraft.whyHireMe)}
                    className="text-xs text-[var(--text-primary)] inline-flex items-center gap-1 cursor-pointer"
                  >
                    {copiedKey === "why" ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    {copiedKey === "why" ? "Copied" : "Copy"}
                  </button>
                </div>
                <textarea
                  rows={4}
                  value={autoFillDraft.whyHireMe}
                  onChange={(e) =>
                    setAutoFillDraft({ ...autoFillDraft, whyHireMe: e.target.value })
                  }
                  className="w-full p-3 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] leading-relaxed"
                />
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              <p className="text-xs text-[var(--text-secondary)]">
                Role-specific resume adjustments from your verified projects
              </p>
              {pack.resumeFixes.map((fix, i) => (
                <div
                  key={i}
                  className="rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-hairline)] p-3.5 flex items-start gap-3"
                >
                  <span className="font-mono-num text-xs font-medium text-[var(--text-primary)] bg-[var(--bg-pill)] w-6 h-6 rounded-full flex items-center justify-center shrink-0">
                    {i + 1}
                  </span>
                  <p className="text-[13px] text-[var(--text-primary)] leading-relaxed">{fix}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="px-5 pt-3 pb-5 border-t border-[var(--border-hairline)] bg-[var(--bg-surface)]">
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() =>
                copyText(
                  "all",
                  activeMode === "autofill" && autoFillDraft
                    ? `Name: ${autoFillDraft.fullName}\nEmail: ${autoFillDraft.email}\nPhone: ${autoFillDraft.phone}\nPortfolio: ${autoFillDraft.portfolioUrl}\n\n${autoFillDraft.whyHireMe}`
                    : `Subject: ${subject}\n\n${emailBody}`
                )
              }
              className="h-11 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-sm font-medium text-[var(--text-primary)] flex items-center justify-center gap-2 hover:bg-[var(--bg-pill)] cursor-pointer"
            >
              {copiedKey === "all" ? (
                <>
                  <Check className="w-4 h-4 text-[var(--accent-emerald)]" />
                  Copied
                </>
              ) : (
                <>
                  {activeMode === "autofill" ? (
                    <ClipboardCheck className="w-4 h-4" strokeWidth={1.5} />
                  ) : (
                    <Pencil className="w-4 h-4" strokeWidth={1.5} />
                  )}
                  {activeMode === "autofill" ? "Copy fields" : "Copy draft"}
                </>
              )}
            </button>

            <a
              href={activeMode === "autofill" ? job.applyUrl : mailtoHref}
              target={activeMode === "autofill" ? "_blank" : undefined}
              rel={activeMode === "autofill" ? "noopener noreferrer" : undefined}
              onClick={() =>
                onStatusChange(job.id, activeMode === "autofill" ? "applied" : "emailed")
              }
              className="h-11 rounded-full bg-[var(--cta-bg)] text-[var(--cta-ink)] text-sm font-semibold flex items-center justify-center gap-2 hover:opacity-90 cursor-pointer"
            >
              <Send className="w-4 h-4" strokeWidth={1.75} />
              {activeMode === "autofill" ? "Open form" : "Send"}
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
