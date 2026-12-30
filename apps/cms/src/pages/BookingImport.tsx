import { useEffect, useState } from "react";
import { useI18n } from "../i18n/I18nContext.js";
import { cachedApi } from "../lib/cache.js";
import { AppShell } from "../components/AppShell.js";
import { BookingImport } from "../components/BookingImport.js";
import { CardSkeleton } from "../components/CardSkeleton.js";
import { Alert, ButtonLink, Card } from "../components/ui/index.js";

/** R720: the owner brings their upcoming bookings in from Excel or CSV. */
export function BookingImportPage() {
  const { t } = useI18n();
  // Without services and a team there are no names for the file to use.
  const [ready, setReady] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([cachedApi.listServices(), cachedApi.listProfessionals()])
      .then(([services, professionals]) =>
        setReady(services.some((service) => service.isActive) && professionals.some((professional) => professional.isActive)),
      )
      .catch(() => setError(t("common.somethingWrong")));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <AppShell title={t("bookingImport.title")} subtitle={t("bookingImport.subtitle")}>
      <div className="max-w-4xl">
        <ButtonLink className="mb-4" to="/bookings" variant="ghost" size="sm" icon="chevron_left">
          {t("bookingImport.back")}
        </ButtonLink>
        {error && <Alert>{error}</Alert>}
        {ready === null && !error && <CardSkeleton rows={3} rowHeight="44px" />}
        {ready === false && (
          <Card>
            <Alert variant="warning">{t("bookingImport.needsSetup")}</Alert>
            <div className="flex flex-wrap gap-2">
              <ButtonLink to="/services" variant="secondary" icon="design_services">
                {t("nav.services")}
              </ButtonLink>
              <ButtonLink to="/professionals" variant="secondary" icon="diversity_3">
                {t("nav.professionals")}
              </ButtonLink>
            </div>
          </Card>
        )}
        {ready && (
          <Card>
            <BookingImport />
          </Card>
        )}
      </div>
    </AppShell>
  );
}
