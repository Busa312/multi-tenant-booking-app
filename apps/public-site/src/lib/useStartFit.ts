"use client";

import { useEffect, useState } from "react";
import type { StartFit } from "@booking/shared-types";
import { fetchStartFit, type StartFitRequest } from "./actions";

/**
 * R640: what still fits at the start chosen first, for the services picked so
 * far — re-asked on every change. The last answer stays while the next one
 * loads, so the list doesn't blank out on each tick; `pending` says it's stale.
 * Null request = not needed (another way of booking, or no start yet).
 */
export function useStartFit(request: StartFitRequest | null): { fit: StartFit | null; pending: boolean } {
  const [fit, setFit] = useState<StartFit | null>(null);
  const [pending, setPending] = useState(false);
  const key = request ? JSON.stringify(request) : null;

  useEffect(() => {
    if (!request) {
      setFit(null);
      setPending(false);
      return;
    }
    let cancelled = false;
    setPending(true);
    void fetchStartFit(request).then((result) => {
      if (cancelled) return;
      // A failed check keeps the last answer rather than guessing; the hold and the booking re-check (R250/R260)
      if (result.ok) setFit(result.fit);
      else setFit((last) => last ?? { fits: true, serviceIds: [], professionalIds: [] });
      setPending(false);
    });
    return () => {
      cancelled = true;
    };
    // Keyed by value: the request object is rebuilt every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return { fit, pending };
}
