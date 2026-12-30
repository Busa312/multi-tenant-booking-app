import { useI18n } from "../i18n/I18nContext.js";
import { cx } from "../lib/cx.js";
import { Icon } from "./ui/index.js";
import { buttonClassName } from "./ui/buttonStyles.js";

interface ImportFilePickerProps {
  /** The chosen file's name, shown beside the button. */
  fileName: string | null;
  disabled: boolean;
  onPick: (file: File) => void;
}

/**
 * R720: choosing the spreadsheet. The browser's own file field is hidden under
 * the button, because it writes "Choose file" in the browser's language, not the CMS's.
 */
export function ImportFilePicker({ fileName, disabled, onPick }: ImportFilePickerProps) {
  const { t } = useI18n();
  return (
    <div className="flex flex-wrap items-center gap-3">
      <label
        className={buttonClassName(
          { variant: fileName ? "secondary" : "primary" },
          cx("has-focus-visible:outline-2 has-focus-visible:outline-offset-2", disabled && "btn-disabled"),
        )}
      >
        <Icon name="upload" size={19} />
        {t(fileName ? "bookingImport.chooseAnother" : "bookingImport.chooseFile")}
        <input
          type="file"
          className="sr-only"
          accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
          disabled={disabled}
          onChange={(event) => {
            const file = event.target.files?.[0];
            // Cleared, so choosing the same file again after fixing it counts as a change.
            event.target.value = "";
            if (file) onPick(file);
          }}
        />
      </label>
      {fileName && <span className="min-w-0 text-sm break-all text-base-content/70">{fileName}</span>}
    </div>
  );
}
