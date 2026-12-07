import type { ServiceSummary } from "@booking/shared-types";
import { useI18n } from "../i18n/I18nContext.js";
import { usePagination } from "../lib/usePagination.js";
import { ServiceTableRow } from "./ServiceTableRow.js";
import { ActionMenu, type ActionMenuItem, Button, Pagination, Table, TableEmpty, TableHead } from "./ui/index.js";
import { ROW_ACTIONS_COLUMN } from "../lib/tableColumns.js";

interface ServiceCategorySectionProps {
  /** The category's name, or the heading of the uncategorized services. */
  title: string;
  services: ServiceSummary[];
  /** R510: rename/delete — absent for the uncategorized group, which isn't a category. */
  categoryActions?: ActionMenuItem[];
  /** R510: absent at the top (or bottom) of the list, and for the uncategorized group. */
  onMoveUp?: () => void;
  onMoveDown?: () => void;
  professionalNames: (service: ServiceSummary) => string[];
  serviceActions: (service: ServiceSummary) => ActionMenuItem[];
  /** R510: adds a service to this category — a new one, or one moved in; absent for the uncategorized group. */
  onAddToCategory?: () => void;
  /** The visible Edit on each row. */
  onEditService: (service: ServiceSummary) => void;
  /** Moves the service at `index` (in this category) one place. */
  onMoveService: (index: number, direction: -1 | 1) => void;
  busy: boolean;
}

// Five columns, so the whole row — Edit included — fits a laptop screen: the
// price carries the duration under it, and "Inactive" sits by the name (only
// when it applies). The name and "Performed by" keep room for a name pill;
// narrower than that, the table scrolls sideways rather than squeezing them.
const COLUMNS = `72px minmax(130px,1.3fr) 110px minmax(140px,1.4fr) ${ROW_ACTIONS_COLUMN}`;
// Rows per page within one category; a pager appears only once there are more.
const PAGE_SIZE = 15;

/** R510: one heading of the price list on the Services page — the category, its order, and its services in theirs. */
export function ServiceCategorySection({
  title,
  services,
  categoryActions,
  onMoveUp,
  onMoveDown,
  professionalNames,
  serviceActions,
  onAddToCategory,
  onEditService,
  onMoveService,
  busy,
}: ServiceCategorySectionProps) {
  const { t } = useI18n();
  const pager = usePagination(services, PAGE_SIZE);
  const isCategory = categoryActions !== undefined;

  return (
    <section className="mb-6" aria-label={title}>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <h2 className="min-w-0 font-display text-xl leading-tight font-bold">
          {title} <span className="text-sm font-normal text-base-content/70 tabular-nums">· {services.length}</span>
        </h2>
        {isCategory && (
          <div className="flex">
            <Button
              variant="ghost"
              size="sm"
              iconOnly
              icon="arrow_upward"
              aria-label={t("services.moveCategoryUp", { name: title })}
              title={t("services.moveCategoryUp", { name: title })}
              disabled={busy || !onMoveUp}
              onClick={onMoveUp}
            />
            <Button
              variant="ghost"
              size="sm"
              iconOnly
              icon="arrow_downward"
              aria-label={t("services.moveCategoryDown", { name: title })}
              title={t("services.moveCategoryDown", { name: title })}
              disabled={busy || !onMoveDown}
              onClick={onMoveDown}
            />
          </div>
        )}
        <div className="ml-auto flex items-center gap-1">
          {/* Named for what it does — distinct from the page's own "Add service" */}
          {onAddToCategory && (
            <Button variant="ghost" size="sm" icon="add" disabled={busy} onClick={onAddToCategory}>
              {t("services.addToCategory")}
            </Button>
          )}
          {categoryActions && <ActionMenu ariaLabel={t("common.rowActions", { name: title })} items={categoryActions} />}
        </div>
      </div>

      <div className="overflow-x-auto">
        <Table className="min-w-[720px]">
          <TableHead columns={COLUMNS}>
            {/* Its own grid cell; only the label inside is visually hidden. */}
            <div>
              <span className="sr-only">{t("services.colOrder")}</span>
            </div>
            <div>{t("services.colName")}</div>
            <div>{t("services.colPriceDuration")}</div>
            <div>{t("services.colProfessionals")}</div>
            <div></div>
          </TableHead>
          {pager.pageItems.map((service) => {
            const index = services.indexOf(service);
            return (
              <ServiceTableRow
                key={service.id}
                service={service}
                columns={COLUMNS}
                professionalNames={professionalNames(service)}
                actions={serviceActions(service)}
                onEdit={() => onEditService(service)}
                onMoveUp={index > 0 ? () => onMoveService(index, -1) : undefined}
                onMoveDown={index < services.length - 1 ? () => onMoveService(index, 1) : undefined}
                busy={busy}
              />
            );
          })}
          {services.length === 0 && <TableEmpty>{t(isCategory ? "services.categoryEmpty" : "services.empty")}</TableEmpty>}
        </Table>
        <Pagination {...pager} />
      </div>
    </section>
  );
}
