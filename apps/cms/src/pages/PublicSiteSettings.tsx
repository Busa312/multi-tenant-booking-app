import { useEffect, useState } from "react";
import type { Tenant } from "@booking/shared-types";
import { cachedApi } from "../lib/cache.js";
import { useI18n } from "../i18n/I18nContext.js";
import { AppShell } from "../components/AppShell.js";
import { CardSkeleton } from "../components/CardSkeleton.js";
import { PublicSiteForm } from "../components/PublicSiteForm.js";
import { Alert } from "../components/ui/index.js";

// R170: the title and description shown on the public site
export function PublicSiteSettingsPage() {
  const { t } = useI18n();
  const [tenant, setTenant] = useState<Tenant | null>(null);
  const [error, setError] = useState<string | null>(null);

  function load() {
    cachedApi
      .getTenant()
      .then(setTenant)
      .catch(() => setError(t("publicSite.errLoad")));
  }

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(load, []);

  return (
    <AppShell title={t("publicSite.title")} subtitle={t("publicSite.subtitle")}>
      {error && <Alert>{error}</Alert>}
      {!tenant && !error && <CardSkeleton rows={2} rowHeight="86px" />}
      {tenant && <PublicSiteForm tenant={tenant} />}
    </AppShell>
  );
}
