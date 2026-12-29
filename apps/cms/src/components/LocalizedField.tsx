import { useState, type ChangeEvent } from "react";
import { useI18n } from "../i18n/I18nContext.js";
import { contentLocaleName } from "../lib/contentLocaleName.js";
import { addsForeignLetters, foreignLetters } from "../lib/contentScript.js";
import type { LocalizedFieldState } from "../lib/useLocalizedForm.js";
import { Field, Pill, TextInput, Textarea } from "./ui/index.js";

interface LocalizedFieldProps {
  label: string;
  id: string;
  /** From the form's `useLocalizedForm`: the text in the language in view. */
  field: LocalizedFieldState;
  multiline?: boolean;
  placeholder?: string;
  hint?: string;
}

/**
 * R160: one translatable field, showing the language chosen for the whole form
 * (ContentLocaleSelect), so every field moves together. R700: automatic text is
 * marked until the owner changes it, and only the language's own letters can be
 * typed.
 */
export function LocalizedField({ label, id, field, multiline, placeholder, hint }: LocalizedFieldProps) {
  const { t } = useI18n();
  // The language an edit was just refused in; a switch of language clears it by not matching.
  const [refusedIn, setRefusedIn] = useState<string | null>(null);
  const { locale, text } = field;
  const isTooLong = text.trim().length > field.maxLength;
  const wrongLetters = refusedIn === locale || foreignLetters(text, locale) > 0;

  function handleChange(event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) {
    const input = event.currentTarget;
    const next = input.value;
    if (addsForeignLetters(text, next, locale)) {
      setRefusedIn(locale);
      // React puts the old text back and the caret at its end; return it to where the typing was.
      const caret = Math.max(0, (input.selectionStart ?? next.length) - Math.max(0, next.length - text.length));
      requestAnimationFrame(() => input.setSelectionRange(caret, caret));
      return;
    }
    setRefusedIn(null);
    field.onChange(next);
  }

  const control = {
    id,
    value: text,
    onChange: handleChange,
    onBlur: () => {
      setRefusedIn(null);
      field.onBlur();
    },
    // The original stands in as the placeholder, so it can be translated without switching back.
    placeholder: field.original || placeholder,
    lang: locale,
    "aria-describedby": wrongLetters ? `${id}-letters` : isTooLong ? `${id}-length` : undefined,
    "aria-invalid": isTooLong || undefined,
  };

  return (
    <Field
      label={
        <span className="inline-flex flex-wrap items-center gap-2">
          {label}
          {field.isAuto && <Pill>{t("translation.auto")}</Pill>}
        </span>
      }
      htmlFor={id}
      hint={hint}
    >
      {multiline ? <Textarea {...control} rows={3} /> : <TextInput {...control} />}
      {wrongLetters && (
        <p id={`${id}-letters`} className="text-sm font-medium text-warning" role="status">
          {t(`translation.letters_${locale}`)}
        </p>
      )}
      {isTooLong && (
        <p id={`${id}-length`} className="text-sm font-medium text-warning" role="status">
          {t("translation.length", { count: text.trim().length, max: field.maxLength })}
        </p>
      )}
      {!field.isMain && !text && field.original && !field.isPending && (
        <p className="text-sm text-base-content/70">
          {t("common.translationFallback", { locale: contentLocaleName(field.mainLocale) })}
        </p>
      )}
    </Field>
  );
}
