import { useI18n } from "../i18n/I18nContext.js";
import { cx } from "../lib/cx.js";
import { formatWeekdayName } from "../lib/tenantTime.js";

interface DateInputProps {
  id?: string;
  /** "YYYY-MM-DD", or "" while empty. */
  value: string;
  onChange: (value: string) => void;
  size?: "md" | "sm";
  disabled?: boolean;
  /** Outlined in red: required and still empty. */
  invalid?: boolean;
  ariaLabel?: string;
}

/**
 * A date field with its weekday written beside it. The browser draws the date
 * in its own order (03/12/2026), which reads as March 12 to some and 3 December
 * to others; "Thursday" next to it settles which day it is.
 */
export function DateInput({ id, value, onChange, size = "md", disabled, invalid = false, ariaLabel }: DateInputProps) {
  const { lang } = useI18n();
  return (
    <div className="flex items-center gap-2">
      {/* A plain input, not TextInput: that one is full width, and this one must leave room for the weekday */}
      <input
        id={id}
        type="date"
        className={cx("input w-40 flex-none", size === "sm" && "input-sm", invalid && "input-error")}
        aria-label={ariaLabel}
        aria-invalid={invalid || undefined}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        required
      />
      {value && <span className="text-sm font-semibold whitespace-nowrap">{formatWeekdayName(value, lang)}</span>}
    </div>
  );
}
