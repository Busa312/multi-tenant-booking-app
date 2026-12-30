import { useI18n } from "../i18n/I18nContext.js";
import { legalUrl, type LegalDoc } from "../lib/legalLinks.js";
import { Checkbox } from "./ui/index.js";

interface LegalConsentProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
}

const isDoc = (part: string): part is LegalDoc => part === "terms" || part === "dpa" || part === "privacy";

/** R690/R730: accepting the terms when registering, each document one click away. */
export function LegalConsent({ checked, onChange }: LegalConsentProps) {
  const { t, lang, messages } = useI18n();
  // "I accept the {terms} and …": every other part is a document's name
  const parts = messages.register.consent.split(/\{(\w+)\}/);
  return (
    <Checkbox checked={checked} onChange={onChange}>
      <span>
        {parts.map((part, index) =>
          isDoc(part) ? (
            <a key={index} className="link" href={legalUrl(part, lang)} target="_blank" rel="noopener noreferrer">
              {t(`register.doc_${part}`)}
            </a>
          ) : (
            part
          ),
        )}
      </span>
    </Checkbox>
  );
}
