/**
 * Reads a typed 24-hour time into "HH:MM", or null when it isn't one yet.
 *
 * The CMS never uses `<input type="time">`: browsers draw it in the visitor's
 * locale, so an en-US browser shows AM/PM no matter what the page says. The
 * typed field (`TimeInput`) takes what people actually type — "9:30", "09.30",
 * "930", "0930" — and only a time with minutes counts, so "9" on its way to
 * "9:30" is still unfinished rather than nine o'clock.
 */
export function parseTime24(text: string): string | null {
  const trimmed = text.trim();
  const match = /^(\d{1,2})[:.](\d{2})$/.exec(trimmed) ?? /^(\d{1,2})(\d{2})$/.exec(trimmed);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) return null;
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}
