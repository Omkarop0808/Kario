"use client";

import { useRef, useState } from "react";
import {
  ArrowUpRight,
  Bookmark,
  Check,
  CheckCircle2,
  ExternalLink,
  FileText,
  RotateCcw,
  Users,
  X,
} from "lucide-react";
import { JobCard } from "@/lib/types";

interface SwipeCardDeckProps {
  jobs: JobCard[];
  openedIds: Record<string, boolean>;
  onMarkOpened: (job: JobCard) => void;
  onSwipeRight: (job: JobCard) => void;
  onSwipeLeft: (job: JobCard) => void;
  onSave: (job: JobCard) => void;
  onReview: (job: JobCard) => void;
  onOpenReferrals: (job: JobCard) => void;
  onUndo?: () => void;
  canUndo: boolean;
}

const BANNER_VARS = ["var(--banner-0)", "var(--banner-1)", "var(--banner-2)", "var(--banner-3)"];

function formatRelativeTime(job: JobCard): string {
  const ts = Date.parse(job.postedAt || job.discoveredAt || "");
  if (Number.isNaN(ts)) return job.freshnessLabel || "Live";
  const mins = Math.max(0, Math.floor((Date.now() - ts) / 60_000));
  if (mins < 60) return "Just now";
  const hrs = Math.floor(mins / 60);
  if (hrs <= 3) return "Just now";
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return days === 1 ? "1d ago" : `${days}d ago`;
}

function getInitials(name: string): string {
  const words = name.replace(/[^a-zA-Z0-9\s]/g, "").trim().split(/\s+/);
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  return name.slice(0, 2).toUpperCase();
}

export function SwipeCardDeck({
  jobs,
  openedIds,
  onMarkOpened,
  onSwipeRight,
  onSwipeLeft,
  onSave,
  onReview,
  onOpenReferrals,
  onUndo,
  canUndo,
}: SwipeCardDeckProps) {
  const [dragX, setDragX] = useState(0);
  const [dragY, setDragY] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [flyOut, setFlyOut] = useState<"left" | "right" | null>(null);
  const startRef = useRef<{ x: number; y: number } | null>(null);

  const visibleJobs = jobs.slice(0, 3);
  const topJob = visibleJobs[0];

  const triggerSwipe = (dir: "left" | "right") => {
    if (!topJob || flyOut) return;
    setFlyOut(dir);
    setTimeout(() => {
      if (dir === "right") onSwipeRight(topJob);
      else onSwipeLeft(topJob);
      setFlyOut(null);
      setDragX(0);
      setDragY(0);
    }, 220);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("a, button")) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    startRef.current = { x: e.clientX, y: e.clientY };
    setIsDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging || !startRef.current) return;
    setDragX(e.clientX - startRef.current.x);
    setDragY((e.clientY - startRef.current.y) * 0.2);
  };

  const handlePointerUp = () => {
    if (!isDragging) return;
    setIsDragging(false);
    startRef.current = null;
    if (dragX > 90) {
      triggerSwipe("right");
    } else if (dragX < -90) {
      triggerSwipe("left");
    } else {
      setDragX(0);
      setDragY(0);
    }
  };

  if (!topJob) {
    return (
      <div className="rounded-[24px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-8 text-center space-y-3 card-elevation">
        <div className="w-11 h-11 rounded-full bg-[var(--bg-elevated)] text-[var(--accent-emerald)] flex items-center justify-center mx-auto">
          <Check className="w-5 h-5" strokeWidth={1.75} />
        </div>
        <div>
          <p className="text-[15px] font-medium text-[var(--text-primary)]">Deck cleared</p>
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            All matching roles reviewed. Ask Kairo below or tap the status bar to scan.
          </p>
        </div>
        {canUndo && onUndo && (
          <button
            type="button"
            onClick={onUndo}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[var(--bg-pill)] text-xs font-medium text-[var(--text-primary)] cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.5} />
            Undo last swipe
          </button>
        )}
      </div>
    );
  }

  const swipeProgress = Math.min(1, Math.abs(dragX) / 110);
  const rotation = flyOut === "right" ? 15 : flyOut === "left" ? -15 : dragX * 0.042;
  const translateX = flyOut === "right" ? 420 : flyOut === "left" ? -420 : dragX;

  return (
    <div className="select-none">
      <div className="relative h-[364px] w-full">
        {visibleJobs
          .slice()
          .reverse()
          .map((job, reversedIdx) => {
            const stackIdx = visibleJobs.length - 1 - reversedIdx;
            const isTop = stackIdx === 0;
            const isOpened = Boolean(openedIds[job.id]);
            const bannerBg = BANNER_VARS[job.id.charCodeAt(0) % BANNER_VARS.length];

            const scale = isTop ? 1 : 1 - stackIdx * 0.045 + swipeProgress * 0.035;
            const yOffset = isTop ? dragY : stackIdx * 15 - swipeProgress * 9;
            const opacity = isTop ? (flyOut ? 0 : 1) : 1 - stackIdx * 0.24;

            return (
              <div
                key={job.id}
                onPointerDown={isTop ? handlePointerDown : undefined}
                onPointerMove={isTop ? handlePointerMove : undefined}
                onPointerUp={isTop ? handlePointerUp : undefined}
                onPointerCancel={isTop ? handlePointerUp : undefined}
                style={{
                  transform: `translate3d(${isTop ? translateX : 0}px, ${yOffset}px, 0) scale(${scale}) rotate(${isTop ? rotation : 0}deg)`,
                  opacity,
                  zIndex: 30 - stackIdx * 10,
                  transition:
                    isDragging && isTop
                      ? "none"
                      : "transform 280ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms ease",
                  touchAction: isTop ? "pan-y" : "none",
                }}
                className={`absolute inset-0 rounded-[24px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] overflow-hidden flex flex-col card-elevation ${
                  isTop ? "cursor-grab active:cursor-grabbing" : "pointer-events-none"
                }`}
              >
                {isTop && dragX > 32 && (
                  <div
                    style={{ opacity: Math.min(1, (dragX - 32) / 60) }}
                    className="absolute top-4 left-4 z-30 px-3 py-1 rounded-full bg-[var(--accent-emerald)] text-[var(--accent-emerald-ink)] text-xs font-semibold"
                  >
                    Queue to apply
                  </div>
                )}
                {isTop && dragX < -32 && (
                  <div
                    style={{ opacity: Math.min(1, (-dragX - 32) / 60) }}
                    className="absolute top-4 right-4 z-30 px-3 py-1 rounded-full bg-[var(--bg-surface)] border border-[var(--border-strong)] text-[var(--text-primary)] text-xs font-semibold"
                  >
                    Skip role
                  </div>
                )}

                {/* Calm Architectural Studio Window Header */}
                <div
                  className="h-[68px] w-full relative overflow-hidden shrink-0"
                  style={{ background: bannerBg }}
                >
                  <div className="absolute inset-0 grid grid-cols-4 opacity-20">
                    <div className="border-r border-current" />
                    <div className="border-r border-current" />
                    <div className="border-r border-current" />
                  </div>
                  <div className="absolute inset-0 surface-card-fade" />

                  <div className="absolute top-3 left-4 right-4 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[11px] font-medium text-[var(--text-primary)] truncate">
                        {job.platform}
                      </span>
                      <span className="inline-flex items-center px-2 py-1 rounded-full bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[10.5px] font-medium text-[var(--text-secondary)] font-mono-num shrink-0">
                        {formatRelativeTime(job)}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {isOpened && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[11px] font-medium text-[var(--accent-emerald)]">
                          <CheckCircle2 className="w-3 h-3" strokeWidth={1.75} />
                          Opened
                        </span>
                      )}
                      <span className="font-mono-num px-2.5 py-1 rounded-full bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[11px] font-medium text-[var(--text-primary)]">
                        {job.fitScore.toFixed(1)}/10
                      </span>
                    </div>
                  </div>
                </div>

                {/* Card Body */}
                <div className="p-3.5 flex-1 flex flex-col justify-between">
                  <div>
                    <div className="flex items-start gap-2.5">
                      <div className="w-10 h-10 rounded-xl bg-[var(--monogram-bg)] text-[var(--monogram-ink)] flex items-center justify-center font-semibold text-xs shrink-0">
                        {getInitials(job.company)}
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-[15.5px] font-semibold text-[var(--text-primary)] leading-snug line-clamp-2 break-words">
                          {job.title}
                        </h3>
                        <p className="text-[12.5px] text-[var(--text-secondary)] mt-0.5 truncate">
                          {job.company}, {job.location}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 mt-2.5">
                      <span className="px-2.5 py-0.5 rounded-full bg-[var(--bg-pill)] text-[11.5px] font-medium text-[var(--text-primary)] font-mono-num">
                        {job.stipend}
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full bg-[var(--bg-pill)] text-[11.5px] text-[var(--text-secondary)]">
                        {job.experienceLevel}
                      </span>
                      {job.duration && (
                        <span className="px-2.5 py-0.5 rounded-full bg-[var(--bg-pill)] text-[11.5px] text-[var(--text-secondary)]">
                          {job.duration}
                        </span>
                      )}
                    </div>

                    <p className="text-[12.5px] text-[var(--text-secondary)] leading-relaxed mt-2.5 line-clamp-2">
                      Matched to your resume: {job.matchReason.toLowerCase()}.
                    </p>
                  </div>

                  {/* Nested Action Controls: Persistent Apply Link + Referrals + Auto-Fill */}
                  <div className="mt-2.5 space-y-2">
                    <a
                      href={job.applyUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => onMarkOpened(job)}
                      className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 py-2 flex items-center justify-between gap-2 group hover:border-[var(--border-strong)] transition-colors"
                    >
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        <div className="w-7 h-7 rounded-full bg-[var(--bg-pill)] flex items-center justify-center shrink-0 text-[var(--text-secondary)] group-hover:text-[var(--text-primary)]">
                          {isOpened ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-[var(--accent-emerald)]" strokeWidth={1.75} />
                          ) : (
                            <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.5} />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="text-[12.5px] font-medium text-[var(--text-primary)] flex items-center gap-1">
                            {isOpened ? "Opened, open again" : "Apply on their site"}
                            <ArrowUpRight className="w-3.5 h-3.5 text-[var(--text-secondary)]" strokeWidth={1.5} />
                          </p>
                          <p className="text-[10.5px] text-[var(--text-muted)] truncate">
                            {isOpened
                              ? "Card stays here for referrals and review"
                              : "Direct verified link, card stays visible"}
                          </p>
                        </div>
                      </div>
                    </a>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenReferrals(job)}
                        className="h-8 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-xs font-medium text-[var(--text-primary)] inline-flex items-center justify-center gap-1.5 hover:bg-[var(--bg-pill)] cursor-pointer"
                      >
                        <Users className="w-3.5 h-3.5 text-[var(--text-secondary)]" strokeWidth={1.5} />
                        Referrals
                      </button>

                      <button
                        type="button"
                        onClick={() => onReview(job)}
                        className="h-8 rounded-full bg-[var(--cta-bg)] text-[var(--cta-ink)] text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:opacity-90 cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5" strokeWidth={1.75} />
                        Auto-fill
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
      </div>

      {/* Tactile Swipe Controls Bar */}
      <div className="flex items-center justify-center gap-3.5 mt-3.5">
        <button
          type="button"
          onClick={() => triggerSwipe("left")}
          aria-label="Skip role"
          className="w-10 h-10 rounded-full bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[var(--text-secondary)] flex items-center justify-center hover:text-[var(--text-primary)] active:scale-95 transition-transform cursor-pointer"
        >
          <X className="w-4 h-4" strokeWidth={1.5} />
        </button>

        <button
          type="button"
          onClick={onUndo}
          disabled={!canUndo}
          aria-label="Undo swipe"
          className="w-9 h-9 rounded-full bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[var(--text-secondary)] flex items-center justify-center hover:text-[var(--text-primary)] disabled:opacity-35 active:scale-95 transition-transform cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.5} />
        </button>

        <button
          type="button"
          onClick={() => onSave(topJob)}
          aria-label="Save role"
          className="w-9 h-9 rounded-full bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[var(--text-secondary)] flex items-center justify-center hover:text-[var(--text-primary)] active:scale-95 transition-transform cursor-pointer"
        >
          <Bookmark className="w-3.5 h-3.5" strokeWidth={1.5} />
        </button>

        <button
          type="button"
          onClick={() => triggerSwipe("right")}
          aria-label="Queue to Applications"
          className="w-10 h-10 rounded-full bg-[var(--cta-bg)] text-[var(--cta-ink)] flex items-center justify-center hover:opacity-90 active:scale-95 transition-transform cursor-pointer"
        >
          <Check className="w-4 h-4" strokeWidth={2} />
        </button>
      </div>

      <div className="flex items-center justify-center gap-3 mt-2 text-[10.5px] text-[var(--text-muted)] font-mono-num">
        <span>Left to skip</span>
        <span>Right to queue</span>
        <span>{jobs.length} remaining</span>
      </div>
    </div>
  );
}
