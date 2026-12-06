import { useEffect, useState } from "react";
import { localizedAddress } from "@booking/shared-types";
import type { LocationSummary } from "@booking/shared-types";
import { ApiError } from "@booking/api-client";
import { enabledLocalesOf } from "@booking/shared-types";
import { cachedApi } from "../lib/cache.js";
import { useI18n } from "../i18n/I18nContext.js";
import { useLocalizedName } from "../lib/useLocalizedName.js";
import { ConfirmModal, type ConfirmRequest } from "../components/ConfirmModal.js";
import { usePagination } from "../lib/usePagination.js";
import { AppShell } from "../components/AppShell.js";
import { EditLocationModal } from "../components/EditLocationModal.js";
import { PlanLimitAlert } from "../components/PlanLimitAlert.js";
import { locationLimitFromError } from "../lib/planLimit.js";
import { CardSkeleton } from "../components/CardSkeleton.js";
import {
  RowActions,
  type ActionMenuItem,
  Alert,
  Button,
  Pill,
  Pagination, Table,
  TableHead,
  TableRow,
  TableEmpty,
} from "../components/ui/index.js";
import { ROW_ACTIONS_COLUMN } from "../lib/tableColumns.js";

const COLUMNS = `minmax(0,1.2fr) minmax(0,1.6fr) minmax(0,1fr) 100px ${ROW_ACTIONS_COLUMN}`;
const TABLE_ROW = "46px";

interface PageData {
  locations: LocationSummary[];
  enabledLocales: string[];
}

// R150: the tenant's branches
// Rows per page; a pager appears only once there are more.
const PAGE_SIZE = 10;

export function LocationsPage() {
  const { t } = useI18n();
  // The question waiting on an answer, if any (see ConfirmModal).
  const [confirmRequest, setConfirmRequest] = useState<ConfirmRequest | null>(null);
  const nameOf = useLocalizedName();
  const [data, setData] = useState<PageData | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  // R540: reopening was refused because the plan's location limit is reached
  const [planLimit, setPlanLimit] = useState<number | null>(null);
  const [editTarget, setEditTarget] = useState<LocationSummary | "new" | null>(null);

  function load() {
    Promise.all([cachedApi.listLocations(), cachedApi.getTenant()])
      .then(([locations, tenant]) => {
        setData({ locations, enabledLocales: enabledLocalesOf(tenant.configJson.enabledLocales) });
      })
      .catch(() => setListError(t("locations.errLoad")));
  }

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(load, []);

  function handleSaved() {
    setEditTarget(null);
    load();
  }

  async function setActive(location: LocationSummary, isActive: boolean) {
    setListError(null);
    setPlanLimit(null);
    try {
      await cachedApi.updateLocation(location.id, { isActive });
      load();
    } catch (err) {
      const limit = locationLimitFromError(err);
      if (limit === null) setListError(t("locations.errSave"));
      else setPlanLimit(limit);
    }
  }

  function handleDelete(location: LocationSummary) {
    setConfirmRequest({
      title: t("locations.delete"),
      message: t("locations.confirmDelete", { name: nameOf(location.name, location.nameI18n) }),
      confirmLabel: t("locations.delete"),
      danger: true,
      run: () => void handleDeleteConfirmed(location),
    });
  }

  async function handleDeleteConfirmed(location: LocationSummary) {
    setListError(null);
    try {
      await cachedApi.deleteLocation(location.id);
      load();
    } catch (err) {
      // R190: the API answers 409 for a branch with history

      // R190: only a 409 means "has history" — a dead session or a 500 must not
      // be reported to the owner as an appointment-history conflict.
      const isConflict = err instanceof ApiError && err.status === 409;
      setListError(t(isConflict ? "locations.errHasHistory" : "common.somethingWrong"));
    }
  }

  function rowActions(location: LocationSummary): ActionMenuItem[] {
    return [
      location.isActive
        ? { label: t("locations.deactivate"), icon: "visibility_off", onSelect: () => setActive(location, false) }
        : { label: t("locations.reactivate"), icon: "visibility", onSelect: () => setActive(location, true) },
      ...(location.hasAppointmentHistory
        ? []
        : ([{ label: t("locations.delete"), icon: "delete", danger: true, onSelect: () => handleDelete(location) }] satisfies ActionMenuItem[])),
    ];
  }

  const pager = usePagination(data?.locations ?? [], PAGE_SIZE);

  return (
    <AppShell title={t("locations.title")} subtitle={t("locations.subtitle")}>
      <div>
        <div className="mb-5 flex flex-wrap items-center justify-end gap-3">
          <Button className="ml-auto" icon="add" disabled={!data} onClick={() => setEditTarget("new")}>
            {t("locations.add")}
          </Button>
        </div>

        {listError && <Alert>{listError}</Alert>}
        {planLimit !== null && <PlanLimitAlert limit={planLimit} />}

        {data?.locations.length === 0 && <Alert variant="warning">{t("locations.firstLocationNotice")}</Alert>}

        {data && data.locations.length > 0 && (
          <div className="overflow-x-auto">
            <Table className="min-w-[720px]">
              <TableHead columns={COLUMNS}>
                <div>{t("locations.colName")}</div>
                <div>{t("locations.colAddress")}</div>
                <div>{t("locations.colStaff")}</div>
                <div>{t("locations.colStatus")}</div>
                <div></div>
              </TableHead>
              {pager.pageItems.map((location) => (
                <TableRow key={location.id} columns={COLUMNS}>
                  <div className="font-semibold">{nameOf(location.name, location.nameI18n)}</div>
                  <div className="text-sm">
                    {localizedAddress(location, nameOf)}
                  </div>
                  <div className="text-sm">
                    {t("locations.staffCount", { count: location.professionalIds.length })}
                  </div>
                  <div>
                    <Pill tone={location.isActive ? "success" : "danger"}>
                      {t(location.isActive ? "locations.active" : "locations.inactive")}
                    </Pill>
                  </div>
                  <div className="flex justify-end">
                    <RowActions
                      editLabel={t("locations.edit")}
                      onEdit={() => setEditTarget(location)}
                      menuLabel={t("common.rowActions", { name: nameOf(location.name, location.nameI18n) })}
                      items={rowActions(location)}
                    />
                  </div>
                </TableRow>
              ))}
              {data.locations.length === 0 && <TableEmpty>{t("locations.empty")}</TableEmpty>}
            </Table>
            <Pagination {...pager} />
          </div>
        )}
        {!data && <CardSkeleton rows={4} rowHeight={TABLE_ROW} />}
      </div>

      {editTarget && data && (
        <EditLocationModal
          target={editTarget}
          locales={data.enabledLocales}
          onClose={() => setEditTarget(null)}
          onSaved={handleSaved}
        />
      )}
      {confirmRequest && <ConfirmModal request={confirmRequest} onClose={() => setConfirmRequest(null)} />}
    </AppShell>
  );
}
