import { useState } from "react";
import { localizedAddress } from "@booking/shared-types";
import type { LocationSummary } from "@booking/shared-types";
import { ApiError } from "@booking/api-client";
import { cachedApi } from "../lib/cache.js";
import { useI18n } from "../i18n/I18nContext.js";
import { useLocalizedName } from "../lib/useLocalizedName.js";
import { ConfirmModal, type ConfirmRequest } from "./ConfirmModal.js";
import { EditLocationModal } from "./EditLocationModal.js";
import { SetupRowActions } from "./SetupRowActions.js";
import { Alert, Button } from "./ui/index.js";

interface SetupStepLocationsProps {
  locations: LocationSummary[];
  locales: string[];
  onChanged: () => void;
}

/** R420 step 1: where the salon works. Skippable — a salon with no branches works from one place (R150). */
export function SetupStepLocations({ locations, locales, onChanged }: SetupStepLocationsProps) {
  const { t } = useI18n();
  const nameOf = useLocalizedName();
  const [editing, setEditing] = useState<LocationSummary | "new" | null>(null);
  const [confirmRequest, setConfirmRequest] = useState<ConfirmRequest | null>(null);
  const [error, setError] = useState<string | null>(null);

  function askDelete(location: LocationSummary) {
    setConfirmRequest({
      title: t("locations.delete"),
      message: t("locations.confirmDelete", { name: nameOf(location.name, location.nameI18n) }),
      confirmLabel: t("locations.delete"),
      danger: true,
      run: () => void remove(location),
    });
  }

  async function remove(location: LocationSummary) {
    setError(null);
    try {
      await cachedApi.deleteLocation(location.id);
      onChanged();
    } catch (err) {
      // R190: only a 409 means the branch has history
      setError(t(err instanceof ApiError && err.status === 409 ? "locations.errHasHistory" : "common.somethingWrong"));
    }
  }

  return (
    <>
      <p className="text-base-content/70">{t("setup.locationsIntro")}</p>
      {locations.length > 0 && (
        <ul className="mt-4 divide-y divide-base-300 border-y border-base-300">
          {locations.map((location) => {
            const name = nameOf(location.name, location.nameI18n);
            return (
              <li key={location.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2.5">
                <span className="min-w-0">
                  <span className="block font-semibold">{name}</span>
                  <span className="block text-sm text-base-content/70">{localizedAddress(location, nameOf)}</span>
                </span>
                <SetupRowActions
                  name={name}
                  editLabel={t("locations.edit")}
                  onEdit={() => setEditing(location)}
                  deleteLabel={t("locations.delete")}
                  onDelete={location.hasAppointmentHistory ? undefined : () => askDelete(location)}
                />
              </li>
            );
          })}
        </ul>
      )}
      {error && <Alert flush className="mt-4">{error}</Alert>}
      <Button className="mt-4" variant="secondary" icon="add" onClick={() => setEditing("new")}>
        {t("locations.add")}
      </Button>
      {editing && (
        <EditLocationModal
          target={editing}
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
