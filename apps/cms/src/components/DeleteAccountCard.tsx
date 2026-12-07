import { useI18n } from "../i18n/I18nContext.js";
import { Button, Card, Eyebrow } from "./ui/index.js";

interface DeleteAccountCardProps {
  onDelete: () => void;
}

/** R660: the way out, last on the owner's account page. The modal behind it says what happens. */
export function DeleteAccountCard({ onDelete }: DeleteAccountCardProps) {
  const { t } = useI18n();

  return (
    <Card>
      <Eyebrow>{t("account.deleteTitle")}</Eyebrow>
      <p className="mt-1 text-sm text-base-content/70">{t("account.deleteHint")}</p>
      <div className="mt-4">
        <Button variant="secondary" danger icon="delete" onClick={onDelete}>
          {t("account.deleteButton")}
        </Button>
      </div>
    </Card>
  );
}
