/**
 * Brings a form control into view and focuses it — the first field still to
 * fill in, when a form can't be sent. Works inside a scrolling modal body.
 */
export function revealField(id: string): void {
  const element = document.getElementById(id);
  if (!element) return;
  const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  element.scrollIntoView({ block: "center", behavior: reduce ? "auto" : "smooth" });
  element.focus({ preventScroll: true });
}
