import type { ReactNode } from "react";
import { cx } from "../lib/cx.js";

export type StatChangeTone = "good" | "bad" | "neutral";

interface PeriodStatProps {
  title: string;
  value: string;
  /** What the value is made of, e.g. "3 of 40 finished". */
  detail?: ReactNode;
  /** How it compares with the period before. */
  change?: { text: string; tone: StatChangeTone };
}

const TONE: Record<StatChangeTone, string> = {
  good: "text-success",
  bad: "text-error",
  neutral: "text-base-content/70",
};

/** One daisyUI `stat` inside a `stats` group. */
export function PeriodStat({ title, value, detail, change }: PeriodStatProps) {
  return (
    <div className="stat">
      {/* daisyUI's stat title and description are 12px at 60%: written larger and darker here, to be read */}
      <div className="text-sm font-medium text-base-content/70">{title}</div>
      <div className="stat-value font-display font-bold tabular-nums">{value}</div>
      {detail && <div className="mt-1 text-sm text-base-content/70">{detail}</div>}
      {change && (
        <div className="mt-0.5 text-sm">
          <span className={cx("font-semibold", TONE[change.tone])}>{change.text}</span>
        </div>
      )}
    </div>
  );
}
