import type { ReactNode } from "react";
import { cx } from "../../lib/cx.js";

export type PillTone = "neutral" | "warning" | "success" | "danger";

interface PillProps {
  tone?: PillTone;
  children: ReactNode;
  /** The full text on hover — for a name that may be cut short. */
  title?: string;
  className?: string;
}

const TONES: Record<PillTone, string> = {
  neutral: "bg-base-200 text-base-content/70 border-base-300",
  warning: "badge-warning badge-soft",
  success: "badge-success badge-soft",
  danger: "badge-error badge-soft",
};

// Status chip. Never wider than the cell it sits in: a long name is cut
// short with "…" rather than running into the next column.
export function Pill({ tone = "neutral", children, title, className }: PillProps) {
  return (
    <span
      className={cx("badge badge-sm max-w-full min-w-0 gap-1 font-semibold whitespace-nowrap", TONES[tone], className)}
      title={title}
    >
      {/* Plain text can be cut short; an icon-and-text badge keeps its own layout */}
      {typeof children === "string" ? <span className="truncate">{children}</span> : children}
    </span>
  );
}
