import { useState } from "react";
import type { ProfessionalSummary, ServiceSummary } from "@booking/shared-types";
import { ApiError } from "@booking/api-client";
import { cachedApi } from "../lib/cache.js";
import { priceLabel } from "../lib/priceLabel.js";
import { useI18n } from "../i18n/I18nContext.js";
import { useLocalizedName } from "../lib/useLocalizedName.js";
import { ConfirmModal, type ConfirmRequest } from "./ConfirmModal.js";
import { EditServiceModal } from "./EditServiceModal.js";
import { SetupRowActions } from "./SetupRowActions.js";
import { Alert, Button } from "./ui/index.js";

interface SetupStepServicesProps {
  services: ServiceSummary[];
  professionals: ProfessionalSummary[];
  locales: string[];
  onChanged: () => void;
}

/** R420 step 3: what the salon offers, how long it takes, what it costs. */
export function SetupStepServices({ services, professionals, locales, onChanged }: SetupStepServicesProps) {
  const { t } = useI18n();
  const nameOf = useLocalizedName();
  const [editing, setEditing] = useState<ServiceSummary | "new" | null>(null);
  const [confirmRequest, setConfirmRequest] = useState<ConfirmRequest | null>(null);
  const [error, setError] = useState<string | null>(null);
  const active = services.filter((service) => service.isActive);

  function askDelete(service: ServiceSummary) {
    setConfirmRequest({
      title: t("services.delete"),
      message: t("services.confirmDelete", { name: nameOf(service.name, service.nameI18n) }),
      confirmLabel: t("services.delete"),
      danger: true,
      run: () => void remove(service),
    });
  }

  async function remove(service: ServiceSummary) {
    setError(null);
    try {
      await cachedApi.deleteService(service.id);
      onChanged();
    } catch (err) {
      // R70: a 409 means the service has been booked since the list was loaded
      setError(t(err instanceof ApiError && err.status === 409 ? "services.errHasHistory" : "common.somethingWrong"));
    }
  }

  return (
    <>
      <p className="text-base-content/70">{t("setup.servicesIntro")}</p>
      {active.length > 0 && (
        <ul className="mt-4 divide-y divide-base-300 border-y border-base-300">
          {active.map((service) => {
            const name = nameOf(service.name, service.nameI18n);
            return (
              <li key={service.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2.5">
                <span className="min-w-0">
                  <span className="block font-semibold">{name}</span>
                  <span className="block text-sm text-base-content/70 tabular-nums">
                    {t("services.minutes", { count: service.durationMinutes })} · {priceLabel(t, service.price, service.priceFrom)}
                  </span>
                </span>
                {/* Edit opens without categories, so the form leaves the service's category as it is (R510) */}
                <SetupRowActions
                  name={name}
                  editLabel={t("services.edit")}
                  onEdit={() => setEditing(service)}
                  deleteLabel={t("services.delete")}
                  onDelete={service.hasAppointmentHistory ? undefined : () => askDelete(service)}
                />
              </li>
            );
          })}
        </ul>
      )}
      {error && <Alert flush className="mt-4">{error}</Alert>}
      <Button className="mt-4" variant={active.length > 0 ? "secondary" : "primary"} icon="add" onClick={() => setEditing("new")}>
        {t("services.add")}
      </Button>
      {editing && (
        <EditServiceModal
          target={editing}
          professionals={professionals}
          locales={locales}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            onChanged();
          }}
        />
      )}
      {confirmRequest && <ConfirmModal request={confirmRequest} onClose={() => setConfirmRequest(null)} />}
    </>
  );
}
