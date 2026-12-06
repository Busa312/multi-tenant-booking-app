import type { SubscriptionOverview } from "@booking/shared-types";
import { useI18n } from "../i18n/I18nContext.js";
import { Button, Card, Eyebrow, Icon } from "./ui/index.js";

interface PaymentMethodCardProps {
  overview: SubscriptionOverview;
  busy: boolean;
  onUpdateCard: () => void;
  onRemoveCard: () => void;
}

/**
 * R470: the saved card, as Flitt masked it. Replacing it is a refunded 1 ₾
 * check on Flitt's page — the platform never sees a card number. Removing it
 * forgets the card; paid time is kept.
 */
export function PaymentMethodCard({ overview, busy, onUpdateCard, onRemoveCard }: PaymentMethodCardProps) {
  const { t } = useI18n();
  const canUpdate =
    overview.billingAvailable && overview.paidThrough !== null && (overview.status === "active" || overview.status === "past_due");

  return (
    <Card>
      <Eyebrow>{t("subscription.paymentTitle")}</Eyebrow>
      {overview.card ? (
        <div className="mt-1 flex items-center gap-2 font-semibold">
          <Icon name="credit_card" />
          <span className="min-w-0 break-all tabular-nums">
            {t("subscription.cardLine", { brand: overview.card.brand ?? "", masked: overview.card.masked })}
          </span>
        </div>
      ) : (
        <p className="mt-1 text-sm text-base-content/70">{t("subscription.noCard")}</p>
      )}
      {(canUpdate || overview.card) && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {canUpdate && (
            <Button variant="secondary" icon="credit_card" disabled={busy} onClick={onUpdateCard}>
              {t(overview.card ? "subscription.updateCard" : "subscription.addCard")}
            </Button>
          )}
          {overview.card && (
            <Button variant="ghost" size="sm" disabled={busy} onClick={onRemoveCard}>
              {t("subscription.removeCard")}
            </Button>
          )}
        </div>
      )}
      {canUpdate && <p className="mt-2 text-sm text-base-content/70">{t("subscription.updateCardHint")}</p>}
    </Card>
  );
}
