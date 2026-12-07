import { useState } from "react";
import type { ServiceCategory, ServiceSummary } from "@booking/shared-types";
import { cachedApi } from "../lib/cache.js";
import { useI18n } from "../i18n/I18nContext.js";
import { useLocalizedName } from "../lib/useLocalizedName.js";
import { Modal } from "./Modal.js";
import { Alert, Button, Field, Select } from "./ui/index.js";

interface AddToCategoryModalProps {
  category: ServiceCategory;
  /** Every category, to say where each service is now. */
  categories: ServiceCategory[];
  /** The services in other categories (or none) — the ones that can be moved here. */
  movable: ServiceSummary[];
  /** Opens the new-service form, starting in this category. */
  onNew: () => void;
  onClose: () => void;
  onMoved: () => void;
}

/**
 * R510: a category's "Add" — a new service, or one that already exists moved
 * here from wherever it is now (it goes to the end of this category's list).
 */
export function AddToCategoryModal({ category, categories, movable, onNew, onClose, onMoved }: AddToCategoryModalProps) {
  const { t } = useI18n();
  const nameOf = useLocalizedName();
  const [serviceId, setServiceId] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const whereNow = (service: ServiceSummary) => {
    const current = categories.find((candidate) => candidate.id === service.categoryId);
    return current ? nameOf(current.name, current.nameI18n) : t("services.uncategorized");
  };

  async function move() {
    if (!serviceId) return;
    setError(null);
    setSaving(true);
    try {
      await cachedApi.updateService(serviceId, { categoryId: category.id });
      onMoved();
    } catch {
      setError(t("services.errMove"));
      setSaving(false);
    }
  }

  return (
    <Modal title={t("services.addToCategoryTitle", { name: nameOf(category.name, category.nameI18n) })} onClose={onClose}>
      <Button variant="secondary" icon="add" fullWidth disabled={saving} onClick={onNew}>
        {t("services.addNewHere")}
      </Button>

      <div className="mt-6 border-t border-base-300 pt-5">
        <Field label={t("services.moveHereLabel")} htmlFor="move-service">
          <Select
            id="move-service"
            value={serviceId}
            onChange={setServiceId}
            placeholder={t("services.pickService")}
            disabled={saving}
            options={movable.map((service) => ({
              value: service.id,
              label: `${nameOf(service.name, service.nameI18n)} · ${whereNow(service)}`,
            }))}
          />
        </Field>
        {error && <Alert>{error}</Alert>}
        <div className="flex justify-end">
          <Button icon="arrow_downward" disabled={!serviceId || saving} onClick={() => void move()}>
            {saving ? t("common.saving") : t("services.moveHere")}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
