import type { LoginBusiness } from "@booking/shared-types";
import { useI18n } from "../i18n/I18nContext.js";
import { Button, Icon } from "./ui/index.js";

interface BusinessChoiceProps {
  businesses: LoginBusiness[];
  disabled: boolean;
  onChoose: (tenantId: string) => void;
  /** Back to the email and password. */
  onBack: () => void;
}

/** R710: the email and password fit several businesses — which one to open. */
export function BusinessChoice({ businesses, disabled, onChoose, onBack }: BusinessChoiceProps) {
  const { t } = useI18n();
  return (
    <>
      <ul className="mb-4 divide-y divide-base-300 rounded-box border border-base-300">
        {businesses.map((business, index) => (
          <li key={business.tenantId}>
            <button
              type="button"
              className="flex min-h-14 w-full cursor-pointer items-center gap-3 px-4 py-3 text-left hover:bg-base-200 disabled:cursor-default disabled:opacity-60"
              disabled={disabled}
              // The form that had the focus is gone: the keyboard continues at the first business.
              autoFocus={index === 0}
              onClick={() => onChoose(business.tenantId)}
            >
              <span className="min-w-0 flex-1">
                <span className="block font-semibold break-words">{business.name}</span>
                <span className="block truncate text-sm text-base-content/60">{business.subdomain}</span>
              </span>
              <Icon name="arrow_forward" size={19} />
            </button>
          </li>
        ))}
      </ul>
      <Button variant="ghost" fullWidth disabled={disabled} onClick={onBack}>
        {t("login.chooseBack")}
      </Button>
    </>
  );
}
