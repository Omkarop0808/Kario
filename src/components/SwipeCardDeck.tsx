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
    if (dragX > 85) {
      triggerSwipe("right");
    } else if (dragX < -85) {
      triggerSwipe("left");
    } else {
      setDragX(0);
      setDragY(0);
    }
  };

  if (!topJob) {
    return (
      <div className="w-[88%] max-w-[322px] rounded-[20px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 text-left space-y-2.5 card-elevation">
        <div className="w-9 h-9 rounded-full bg-[var(--bg-elevated)] text-[var(--accent-emerald)] flex items-center justify-center">
          <Check className="w-4 h-4" strokeWidth={1.75} />
        </div>
        <div>
          <p className="text-[14px] font-medium text-[var(--text-primary)]">Deck cleared</p>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5">
            All matching roles reviewed. Tap Fetch today or ask Kairo below.
          </p>
        </div>
        {canUndo && onUndo && (
          <button
            type="button"
            onClick={onUndo}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[var(--bg-pill)] text-xs font-medium text-[var(--text-primary)] cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.5} />
            Undo last swipe
          </button>
        )}
      </div>
    );
  }

  const swipeProgress = Math.min(1, Math.abs(dragX) / 100);
  const rotation = flyOut === "right" ? 13 : flyOut === "left" ? -13 : dragX * 0.04;
  const translateX = flyOut === "right" ? 380 : flyOut === "left" ? -380 : dragX;

  return (
    <div className="select-none w-[89%] max-w-[324px]">
      <div className="relative h-[278px] w-full">
        {visibleJobs
          .slice()
          .reverse()
          .map((job, reversedIdx) => {
            const stackIdx = visibleJobs.length - 1 - reversedIdx;
            const isTop = stackIdx === 0;
            const isOpened = Boolean(openedIds[job.id]);
            const bannerBg = BANNER_VARS[job.id.charCodeAt(0) % BANNER_VARS.length];

            const scale = isTop ? 1 : 1 - stackIdx * 0.04 + swipeProgress * 0.03;
            const yOffset = isTop ? dragY : stackIdx * 10 - swipeProgress * 6;
            const opacity = isTop ? (flyOut ? 0 : 1) : 1 - stackIdx * 0.28;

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
                      : "transform 260ms cubic-bezier(0.22, 1, 0.36, 1), opacity 200ms ease",
                  touchAction: isTop ? "pan-y" : "none",
                }}
                className={`absolute inset-0 rounded-[20px] rounded-tl-[6px] border border-[var(--bubble-bot-border)] bg-[var(--bg-surface)] overflow-hidden flex flex-col card-elevation ${
                  isTop ? "cursor-grab active:cursor-grabbing" : "pointer-events-none"
                }`}
              >
                {isTop && dragX > 28 && (
                  <div
                    style={{ opacity: Math.min(1, (dragX - 28) / 55) }}
                    className="absolute top-3 left-3 z-30 px-2.5 py-0.5 rounded-full bg-[var(--accent-emerald)] text-[var(--accent-emerald-ink)] text-[11px] font-semibold"
                  >
                    Queue
                  </div>
                )}
                {isTop && dragX < -28 && (
                  <div
                    style={{ opacity: Math.min(1, (-dragX - 28) / 55) }}
                    className="absolute top-3 right-3 z-30 px-2.5 py-0.5 rounded-full bg-[var(--bg-surface)] border border-[var(--border-strong)] text-[var(--text-primary)] text-[11px] font-semibold"
                  >
                    Skip
                  </div>
                )}

                {/* Compact Studio Header Strip */}
                <div
                  className="h-[44px] w-full relative overflow-hidden shrink-0 px-3 flex items-center justify-between gap-2"
                  style={{ background: bannerBg }}
                >
                  <div className="flex items-center gap-1.5 min-w-0 relative z-10">
                    <span className="px-2 py-0.5 rounded-full bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[10.5px] font-medium text-[var(--text-primary)] truncate">
                      {job.platform}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[10px] text-[var(--text-secondary)] font-mono-num shrink-0">
                      {formatRelativeTime(job)}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 relative z-10 shrink-0">
                    {isOpened && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--bg-surface)] text-[10px] font-medium text-[var(--accent-emerald)]">
                        <CheckCircle2 className="w-3 h-3" strokeWidth={1.75} />
                        Opened
                      </span>
                    )}
                    <span className="font-mono-num px-2 py-0.5 rounded-full bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[10.5px] font-semibold text-[var(--accent-amber)]">
                      {job.fitScore.toFixed(1)}/10
                    </span>
                  </div>
                </div>

                {/* Tight Card Body — Zero Dead Space */}
                <div className="p-3 flex-1 flex flex-col justify-between gap-2">
                  <div className="space-y-2">
                    <div className="flex items-start gap-2.5">
                      <div className="w-9 h-9 rounded-xl bg-[var(--monogram-bg)] text-[var(--monogram-ink)] flex items-center justify-center font-semibold text-[11px] shrink-0">
                        {getInitials(job.company)}
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-[14px] font-semibold text-[var(--text-primary)] leading-snug line-clamp-2 break-words">
                          {job.title}
                        </h3>
                        <p className="text-[11.5px] text-[var(--text-secondary)] truncate">
                          {job.company}, {job.location}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="px-2 py-0.5 rounded-full bg-[var(--bg-pill)] text-[10.5px] font-medium text-[var(--text-primary)] font-mono-num">
                        {job.stipend}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-[var(--bg-pill)] text-[10.5px] text-[var(--text-secondary)]">
                        {job.experienceLevel.replace(/\s*·\s*/g, ", ")}
                      </span>
                    </div>

                    <p className="text-[11.5px] text-[var(--text-secondary)] leading-snug line-clamp-2">
                      {job.matchReason.replace(/\s*—\s*/g, ", ")}
                    </p>
                  </div>

                  {/* Flat Integrated Actions Row (No Nested Card) */}
                  <div className="pt-2 border-t border-[var(--border-hairline)] space-y-1.5">
                    <a
                      href={job.applyUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => onMarkOpened(job)}
                      className="w-full h-8 rounded-full bg-[var(--bg-elevated)] hover:bg-[var(--bg-pill)] px-3 flex items-center justify-between gap-2 text-[11.5px] font-medium text-[var(--text-primary)] transition-colors"
                    >
                      <span className="inline-flex items-center gap-1.5 truncate">
                        {isOpened ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-[var(--accent-emerald)] shrink-0" strokeWidth={1.75} />
                        ) : (
                          <ExternalLink className="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" strokeWidth={1.5} />
                        )}
                        {isOpened ? "Opened, apply again" : "Apply on their site"}
                      </span>
                      <ArrowUpRight className="w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0" strokeWidth={1.5} />
                    </a>

                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => onOpenReferrals(job)}
                        className="h-8 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-[11.5px] font-medium text-[var(--text-primary)] inline-flex items-center justify-center gap-1.5 hover:bg-[var(--bg-pill)] cursor-pointer"
                      >
                        <Users className="w-3.5 h-3.5 text-[var(--text-secondary)]" strokeWidth={1.5} />
                        Referrals
                      </button>

                      <button
                        type="button"
                        onClick={() => onReview(job)}
                        className="h-8 rounded-full bg-[var(--cta-bg)] text-[var(--cta-ink)] text-[11.5px] font-semibold inline-flex items-center justify-center gap-1.5 hover:opacity-90 cursor-pointer"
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

      {/* Left-Aligned Compact Swipe Controls */}
      <div className="flex items-center justify-between gap-2 mt-3 px-0.5">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => triggerSwipe("left")}
            aria-label="Skip role"
            className="w-9 h-9 rounded-full bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[var(--text-secondary)] flex items-center justify-center hover:text-[var(--text-primary)] active:scale-95 transition-transform cursor-pointer"
          >
            <X className="w-4 h-4" strokeWidth={1.5} />
          </button>

          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            aria-label="Undo swipe"
            className="w-8 h-8 rounded-full bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[var(--text-secondary)] flex items-center justify-center hover:text-[var(--text-primary)] disabled:opacity-35 active:scale-95 transition-transform cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.5} />
          </button>

          <button
            type="button"
            onClick={() => onSave(topJob)}
            aria-label="Save role"
            className="w-8 h-8 rounded-full bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[var(--text-secondary)] flex items-center justify-center hover:text-[var(--text-primary)] active:scale-95 transition-transform cursor-pointer"
          >
            <Bookmark className="w-3.5 h-3.5" strokeWidth={1.5} />
          </button>

          <button
            type="button"
            onClick={() => triggerSwipe("right")}
            aria-label="Queue to Applications"
            className="w-9 h-9 rounded-full bg-[var(--bubble-user-bg)] text-[var(--bubble-user-ink)] flex items-center justify-center hover:opacity-90 active:scale-95 transition-transform cursor-pointer"
          >
            <Check className="w-4 h-4" strokeWidth={2} />
          </button>
        </div>

        <span className="text-[11px] text-[var(--text-muted)] font-mono-num">
          {jobs.length} remaining
        </span>
      </div>
    </div>
  );
}
