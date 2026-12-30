"use client";

import { useEffect, useId, useRef, useState } from "react";

interface ServiceDescriptionProps {
  text: string;
  moreLabel: string;
  lessLabel: string;
}

/**
 * A service's description, cut to two lines with "View more" after it — shown
 * only when there is more. The whole text is always in the page, so search
 * engines and screen readers get all of it.
 */
export function ServiceDescription({ text, moreLabel, lessLabel }: ServiceDescriptionProps) {
  const ref = useRef<HTMLParagraphElement>(null);
  const id = useId();
  const [expanded, setExpanded] = useState(false);
  const [isCut, setIsCut] = useState(false);

  // Measured, since it depends on the width; again on a resize, and when a closed category opens (R510).
  useEffect(() => {
    const paragraph = ref.current;
    if (!paragraph || expanded) return undefined;
    const measure = () => setIsCut(paragraph.scrollHeight > paragraph.clientHeight + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(paragraph);
    return () => observer.disconnect();
  }, [expanded, text]);

  return (
    <div className="mt-0.5 text-sm text-base-content/65">
      <p ref={ref} id={id} className={expanded ? "text-pretty" : "line-clamp-2"}>
        {text}
      </p>
      {(isCut || expanded) && (
        // Above the row's own link (ServiceCard), which covers everything else
        <button
          type="button"
          className="relative z-10 -my-1 cursor-pointer py-1.5 font-medium text-primary underline-offset-4 hover:underline"
          aria-expanded={expanded}
          aria-controls={id}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? lessLabel : moreLabel}
        </button>
      )}
    </div>
  );
}
