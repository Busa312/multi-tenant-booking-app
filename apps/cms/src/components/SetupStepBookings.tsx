import { useI18n } from "../i18n/I18nContext.js";
import { BookingImport } from "./BookingImport.js";
import { Alert } from "./ui/index.js";

interface SetupStepBookingsProps {
  /** The names a file has to use: without services and a team there's nothing to import against. */
  ready: boolean;
  onImported: () => void;
}

/**
 * R420 step 5 (R720): bring the bookings already made into the calendar, for
 * a business moving from paper or another system. Everyone else skips it.
 */
export function SetupStepBookings({ ready, onImported }: SetupStepBookingsProps) {
  const { t } = useI18n();
  return (
    <>
      <p className="mb-4 text-base-content/70">{t("setup.bookingsIntro")}</p>
      {ready ? <BookingImport onImported={onImported} /> : <Alert variant="warning" flush>{t("bookingImport.needsSetup")}</Alert>}
    </>
  );
}
