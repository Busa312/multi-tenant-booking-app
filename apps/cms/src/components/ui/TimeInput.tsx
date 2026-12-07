import { useEffect, useState } from "react";
import { cx } from "../../lib/cx.js";
import { parseTime24 } from "../../lib/time24.js";

interface TimeInputProps {
  /** "HH:MM" on a 24-hour clock, or "" while empty or unfinished. */
  value: string;
  onChange: (value: string) => void;
  id?: string;
  "aria-label"?: string;
  "aria-invalid"?: boolean;
  disabled?: boolean;
  required?: boolean;
  /** Sets the width too: the field has none of its own, so callers never stack two. */
  className?: string;
}

/**
 * A time of day, always on the 24-hour clock.
 *
 * Replaces `<input type="time">`, which follows the browser's locale and shows
 * AM/PM in an en-US browser. This is a plain field with a number pad on phones:
 * what's typed is kept as typed, `onChange` gets "HH:MM" once it reads as a
 * time (`parseTime24`) and "" until then, and leaving the field tidies it to
 * "HH:MM".
 */
export function TimeInput({ value, onChange, className, ...rest }: TimeInputProps) {
  const [text, setText] = useState(value);

  // Follow changes made from outside (a slot picked, "copy to all days"),
  // without clobbering a half-typed time that hasn't produced a value yet.
  useEffect(() => {
    setText((current) => ((parseTime24(current) ?? "") === value ? current : value));
  }, [value]);

  return (
    <input
      {...rest}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      maxLength={5}
      placeholder="--:--"
      className={cx("input min-w-0 tabular-nums", className)}
      value={text}
      onChange={(e) => {
        const next = e.target.value.replace(/[^\d:.]/g, "");
        setText(next);
        onChange(parseTime24(next) ?? "");
      }}
      onBlur={() => {
        const parsed = parseTime24(text);
        if (parsed) setText(parsed);
      }}
    />
  );
}
