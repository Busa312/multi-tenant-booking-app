import { useNavigate, useSearchParams } from "react-router-dom";
import { ONBOARDING_STEPS, type OnboardingStepId } from "@booking/shared-types";
import { SETUP_RETURN_PARAM } from "./setupSteps.js";

/**
 * R420: a settings page opened from a setup step (`fromSetupStep`) sends the
 * owner back to that step once they've saved, rather than leaving them to find
 * the way back. Opened any other way, the page stays put.
 *
 * Returns the function to call after a successful save; it reports whether it
 * navigated, so the page can skip its own "Saved" message.
 */
export function useBackToSetup(): () => boolean {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const asked = searchParams.get(SETUP_RETURN_PARAM);
  const step = ONBOARDING_STEPS.find((id): id is OnboardingStepId => id === asked);

  return () => {
    if (!step) return false;
    navigate(`/setup?step=${step}`);
    return true;
  };
}
