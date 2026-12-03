import { useI18n } from "../i18n/I18nContext.js";
import { AppShell } from "../components/AppShell.js";
import { BookingSettingsForm } from "../components/BookingSettingsForm.js";

/**
 * What customers may do on the booking site and the texts they get: the
 * booking rules (R220, R280–R300, R440), reminder texts (R610) and home visits
 * (R630). Its own page so an owner finds them — they used to sit at the foot
 * of Hours & time off. Owner only.
 */
export function BookingSettingsPage() {
  const { t } = useI18n();
  return (
    <AppShell title={t("bookingSettings.title")} subtitle={t("bookingSettings.subtitle")}>
      <BookingSettingsForm />
    </AppShell>
  );
}
