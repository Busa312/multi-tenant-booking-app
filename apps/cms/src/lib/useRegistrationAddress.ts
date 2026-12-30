import { useEffect, useState } from "react";
import type { RegistrationAddress } from "@booking/shared-types";
import { cmsApiClient } from "./api.js";

const TYPING_PAUSE_MS = 400;

export interface RegistrationAddressField {
  address: string;
  /** null while it isn't known: nothing typed yet, or still being checked. */
  state: RegistrationAddress["state"] | null;
  edit: (typed: string) => void;
  /** The address to register: the one made from the name as it is now, even when the form is sent before it arrived. */
  settle: () => Promise<string>;
}

/**
 * R730: the booking site's address. It follows the business's name — always a
 * free one — until the owner writes their own, which is then only checked.
 * Emptying it hands it back to the name.
 */
export function useRegistrationAddress(businessName: string): RegistrationAddressField {
  const [address, setAddress] = useState("");
  const [state, setState] = useState<RegistrationAddress["state"] | null>(null);
  const [own, setOwn] = useState(false);
  // The name the shown address was made from; it can't be changed later, so it's never sent for another name
  const [madeFrom, setMadeFrom] = useState("");
  const name = businessName.trim();
  const query = own ? address : name;
  const current = own || madeFrom === name;

  function take(suggested: RegistrationAddress, from: string) {
    setAddress(suggested.address);
    setMadeFrom(from);
    // A name nothing can be made of isn't the owner's mistake: they just write an address.
    setState(suggested.address ? suggested.state : null);
  }

  useEffect(() => {
    if (!query) {
      if (!own) {
        setAddress("");
        setMadeFrom("");
      }
      setState(null);
      return undefined;
    }
    let stale = false;
    const timer = setTimeout(() => {
      cmsApiClient
        .registrationAddress(own ? { address: query } : { name: query })
        .then((answer) => {
          if (stale) return;
          if (own) setState(answer.state);
          else take(answer, query);
        })
        // Only a convenience: registering checks the address again.
        .catch(() => undefined);
    }, TYPING_PAUSE_MS);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [own, query]);

  return {
    address,
    state: current ? state : null,
    edit: (typed) => {
      const next = typed.toLowerCase().replace(/\s+/g, "-");
      setAddress(next);
      setOwn(next !== "");
      setMadeFrom("");
      setState(null);
    },
    settle: async () => {
      if (current) return address;
      const suggested = await cmsApiClient.registrationAddress({ name });
      take(suggested, name);
      return suggested.address;
    },
  };
}
