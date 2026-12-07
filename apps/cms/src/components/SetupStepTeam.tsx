import { useState } from "react";
import type { LocationSummary, ProfessionalSummary, ServiceSummary } from "@booking/shared-types";
import { ApiError } from "@booking/api-client";
import { cachedApi } from "../lib/cache.js";
import { useI18n } from "../i18n/I18nContext.js";
import { useLocalizedName } from "../lib/useLocalizedName.js";
import { ConfirmModal, type ConfirmRequest } from "./ConfirmModal.js";
import { EditProfessionalModal } from "./EditProfessionalModal.js";
import { InviteProfessionalModal } from "./InviteProfessionalModal.js";
import { SetupRowActions } from "./SetupRowActions.js";
import { Alert, Button } from "./ui/index.js";

interface SetupStepTeamProps {
  professionals: ProfessionalSummary[];
  services: ServiceSummary[];
  locations: LocationSummary[];
  locales: string[];
  onChanged: () => void;
}

/**
 * R420 step 4: who does the work, and which services each performs. A
 * service nobody performs can't be booked online (R240). Inviting someone to
 * sign in is optional.
 */
export function SetupStepTeam({ professionals, services, locations, locales, onChanged }: SetupStepTeamProps) {
  const { t } = useI18n();
  const nameOf = useLocalizedName();
  const [editing, setEditing] = useState<ProfessionalSummary | "new" | null>(null);
  const [inviting, setInviting] = useState<ProfessionalSummary | null>(null);
  const [confirmRequest, setConfirmRequest] = useState<ConfirmRequest | null>(null);
  const [error, setError] = useState<string | null>(null);
  const active = professionals.filter((professional) => professional.isActive);

  const servicesOf = (professional: ProfessionalSummary) =>
    professional.serviceIds
      .map((id) => services.find((service) => service.id === id))
      .filter((service): service is ServiceSummary => service !== undefined)
      .map((service) => nameOf(service.name, service.nameI18n))
      .join(", ");

  function askDelete(professional: ProfessionalSummary) {
    setConfirmRequest({
      title: t("professionals.delete"),
      message: t("professionals.confirmDelete", { name: nameOf(professional.name, professional.nameI18n) }),
      confirmLabel: t("professionals.delete"),
      danger: true,
      run: () => void remove(professional),
    });
  }

  async function remove(professional: ProfessionalSummary) {
    setError(null);
    try {
      await cachedApi.deleteProfessional(professional.id);
      onChanged();
    } catch (err) {
      // R80: a 409 means they have been booked since the list was loaded
      setError(t(err instanceof ApiError && err.status === 409 ? "professionals.errHasHistory" : "common.somethingWrong"));
    }
  }

  return (
    <>
      <p className="text-base-content/70">{t("setup.teamIntro")}</p>
      {active.length > 0 && (
        <ul className="mt-4 divide-y divide-base-300 border-y border-base-300">
          {active.map((professional) => {
            const name = nameOf(professional.name, professional.nameI18n);
            return (
              <li key={professional.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2.5">
                <span className="min-w-0">
                  <span className="block font-semibold">{name}</span>
                  <span className="block text-sm text-base-content/70">{servicesOf(professional) || t("setup.teamNoServices")}</span>
                </span>
                <SetupRowActions
                  name={name}
                  editLabel={t("professionals.edit")}
                  onEdit={() => setEditing(professional)}
                  deleteLabel={t("professionals.delete")}
                  onDelete={professional.hasAppointmentHistory ? undefined : () => askDelete(professional)}
                >
                  {professional.cmsLoginStatus === "none" && (
                    <Button size="sm" variant="ghost" icon="mail" onClick={() => setInviting(professional)}>
                      {t("professionals.invite")}
                    </Button>
                  )}
                </SetupRowActions>
              </li>
            );
          })}
        </ul>
      )}
      {error && <Alert flush className="mt-4">{error}</Alert>}
      <Button className="mt-4" variant={active.length > 0 ? "secondary" : "primary"} icon="person_add" onClick={() => setEditing("new")}>
        {t("professionals.add")}
      </Button>
      {editing && (
        <EditProfessionalModal
          target={editing}
          services={services}
          locales={locales}
          locations={locations}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            onChanged();
          }}
        />
      )}
      {inviting && (
        <InviteProfessionalModal
          professional={inviting}
          onClose={() => {
            setInviting(null);
            onChanged();
          }}
        />
      )}
      {confirmRequest && <ConfirmModal request={confirmRequest} onClose={() => setConfirmRequest(null)} />}
    </>
  );
}
