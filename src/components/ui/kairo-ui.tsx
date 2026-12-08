"use client";

import React from "react";
import { Loader2 } from "lucide-react";

/**
 * Astryx-inspired Kairo UI Primitives
 * Consistent prop contract: `label` for controls/badges, `is*` booleans,
 * semantic token surfaces, 44px-friendly touch targets, and zero raw hex literals.
 */

export type ButtonVariant = "primary" | "secondary" | "ghost" | "forest";
export type ButtonSize = "sm" | "md" | "lg";

interface KairoButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  isLoading?: boolean;
  isDisabled?: boolean;
  isFullWidth?: boolean;
  leadingIcon?: React.ReactNode;
  trailingIcon?: React.ReactNode;
}

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary:
    "bg-[var(--cta-bg)] text-[var(--cta-ink)] border border-transparent hover:opacity-92 active:scale-[0.985]",
  secondary:
    "bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-strong)] hover:bg-[var(--bg-elevated)] active:scale-[0.985]",
  ghost:
    "bg-[var(--bg-elevated)] text-[var(--text-primary)] border border-[var(--border-hairline)] hover:bg-[var(--bg-pill)] active:scale-[0.985]",
  forest:
    "bg-[var(--bubble-user-bg)] text-[var(--bubble-user-ink)] border border-transparent hover:opacity-92 active:scale-[0.985]",
};

const BUTTON_SIZES: Record<ButtonSize, string> = {
  sm: "h-8 px-3 text-[12px] gap-1.5",
  md: "h-10 px-4 text-[13px] gap-2",
  lg: "h-12 px-5 text-[14px] gap-2",
};

export function KairoButton({
  label,
  variant = "primary",
  size = "md",
  isLoading = false,
  isDisabled = false,
  isFullWidth = false,
  leadingIcon,
  trailingIcon,
  className = "",
  type = "button",
  ...rest
}: KairoButtonProps) {
  return (
    <button
      type={type}
      disabled={isDisabled || isLoading}
      className={`inline-flex items-center justify-center rounded-full font-semibold whitespace-nowrap transition-colors duration-150 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
        BUTTON_VARIANTS[variant]
      } ${BUTTON_SIZES[size]} ${isFullWidth ? "w-full" : ""} ${className}`}
      {...rest}
    >
      {isLoading ? (
        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
      ) : (
        leadingIcon && <span className="shrink-0 flex items-center">{leadingIcon}</span>
      )}
      <span>{label}</span>
      {!isLoading && trailingIcon && (
        <span className="shrink-0 flex items-center">{trailingIcon}</span>
      )}
    </button>
  );
}

interface KairoIconButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  ariaLabel: string;
  icon: React.ReactNode;
  variant?: "surface" | "elevated" | "forest" | "primary";
  size?: "sm" | "md" | "lg";
  isDisabled?: boolean;
}

const ICON_VARIANTS: Record<NonNullable<KairoIconButtonProps["variant"]>, string> = {
  surface:
    "bg-[var(--bg-surface)] text-[var(--text-secondary)] border border-[var(--border-hairline)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)]",
  elevated:
    "bg-[var(--bg-elevated)] text-[var(--text-secondary)] border border-[var(--border-hairline)] hover:text-[var(--text-primary)]",
  forest: "bg-[var(--bubble-user-bg)] text-[var(--bubble-user-ink)] border border-transparent hover:opacity-92",
  primary: "bg-[var(--cta-bg)] text-[var(--cta-ink)] border border-transparent hover:opacity-92",
};

const ICON_SIZES: Record<NonNullable<KairoIconButtonProps["size"]>, string> = {
  sm: "w-8 h-8",
  md: "w-10 h-10",
  lg: "w-11 h-11",
};

export function KairoIconButton({
  ariaLabel,
  icon,
  variant = "surface",
  size = "md",
  isDisabled = false,
  className = "",
  type = "button",
  ...rest
}: KairoIconButtonProps) {
  return (
    <button
      type={type}
      aria-label={ariaLabel}
      disabled={isDisabled}
      className={`rounded-full inline-flex items-center justify-center shrink-0 transition-transform duration-150 active:scale-95 cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${ICON_VARIANTS[variant]} ${ICON_SIZES[size]} ${className}`}
      {...rest}
    >
      {icon}
    </button>
  );
}

export type BadgeTone = "neutral" | "accent" | "emerald" | "amber";

interface KairoBadgeProps {
  label: string;
  tone?: BadgeTone;
  isMono?: boolean;
  leadingIcon?: React.ReactNode;
  className?: string;
}

const BADGE_TONES: Record<BadgeTone, string> = {
  neutral: "bg-[var(--bg-pill)] text-[var(--text-secondary)] border border-transparent",
  accent: "bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-hairline)]",
  emerald: "bg-[var(--bg-surface)] text-[var(--accent-emerald)] border border-[var(--border-hairline)]",
  amber: "bg-[var(--bg-surface)] text-[var(--accent-amber)] border border-[var(--border-hairline)]",
};

export function KairoBadge({
  label,
  tone = "neutral",
  isMono = false,
  leadingIcon,
  className = "",
}: KairoBadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-medium whitespace-nowrap ${
        BADGE_TONES[tone]
      } ${isMono ? "font-mono-num" : ""} ${className}`}
    >
      {leadingIcon}
      <span>{label}</span>
    </span>
  );
}

interface SegmentedItem<T extends string> {
  value: T;
  label: string;
}

interface KairoSegmentedProps<T extends string> {
  items: readonly SegmentedItem<T>[];
  value: T;
  onChange: (next: T) => void;
  tone?: "forest" | "primary";
}

export function KairoSegmented<T extends string>({
  items,
  value,
  onChange,
  tone = "forest",
}: KairoSegmentedProps<T>) {
  const activeStyle =
    tone === "forest"
      ? "bg-[var(--bubble-user-bg)] text-[var(--bubble-user-ink)] font-semibold"
      : "bg-[var(--cta-bg)] text-[var(--cta-ink)] font-semibold";

  return (
    <div
      role="tablist"
      className="grid gap-1 bg-[var(--bg-elevated)] p-1 rounded-full border border-[var(--border-hairline)]"
      style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}
    >
      {items.map((item) => {
        const isSelected = item.value === value;
        return (
          <button
            key={item.value}
            type="button"
            role="tab"
            aria-selected={isSelected}
            onClick={() => onChange(item.value)}
            className={`py-1.5 px-1.5 rounded-full text-[11px] font-medium transition-colors duration-150 cursor-pointer truncate ${
              isSelected
                ? activeStyle
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
}

interface KairoSurfaceProps {
  children: React.ReactNode;
  className?: string;
}

export function KairoSurface({ children, className = "" }: KairoSurfaceProps) {
  return (
    <div
      className={`rounded-[16px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] ${className}`}
    >
      {children}
    </div>
  );
}

interface KairoSectionHeaderProps {
  title: string;
  meta?: string;
  action?: React.ReactNode;
}

export function KairoSectionHeader({ title, meta, action }: KairoSectionHeaderProps) {
  return (
    <div className="flex items-center justify-between gap-2 px-0.5">
      <div className="flex items-baseline gap-2 min-w-0">
        <h2 className="text-[13px] font-semibold text-[var(--text-primary)] truncate">{title}</h2>
        {meta && (
          <span className="text-[11px] text-[var(--text-muted)] font-mono-num shrink-0">
            {meta}
          </span>
        )}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
