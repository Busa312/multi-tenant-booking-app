import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { languageOf } from "./text-script.js";
import { transliterateName } from "./transliterate.js";

const TRANSLATE_URL = "https://translation.googleapis.com/language/translate/v2";
const TRANSLATE_TIMEOUT_MS = 6_000;

interface GoogleAnswer {
  data?: { translations?: { translatedText?: unknown }[] };
  error?: { message?: unknown };
}

/**
 * R700: first drafts of a business's translations. Texts go to Google Cloud
 * Translation (Basic, v2) with its classic neural model, `nmt` — named in the
 * request so it can never become the LLM one. People's names are only spelled
 * in the other alphabet, here, and go nowhere.
 *
 * Without `GOOGLE_TRANSLATE_API_KEY` only names work, and the CMS leaves the
 * rest to be typed by hand. Never throws: a language that couldn't be
 * translated is missing from the answer.
 */
@Injectable()
export class TranslationService {
  private readonly logger = new Logger(TranslationService.name);
  private readonly key: string | null;

  constructor(config: ConfigService) {
    this.key = config.get<string>("GOOGLE_TRANSLATE_API_KEY")?.trim() || null;
  }

  /** Whether texts (not just names) can be translated. */
  get available(): boolean {
    return this.key !== null;
  }

  translateName(name: string, from: string, targets: readonly string[]): Record<string, string> {
    const spelled = targets.map((to) => [to, transliterateName(name, from, to)] as const);
    return Object.fromEntries(spelled.filter((answer): answer is [string, string] => answer[1] !== null));
  }

  async translateText(text: string, from: string, targets: readonly string[]): Promise<Record<string, string>> {
    // Older text may sit under the wrong language; its letters say what it really is.
    const written = languageOf(text, from);
    const answers = await Promise.all(
      targets.map(async (to) => [to, written === to ? text : await this.ask(text, written, to)] as const),
    );
    return Object.fromEntries(answers.filter((answer): answer is [string, string] => answer[1] !== null));
  }

  private async ask(text: string, source: string, target: string): Promise<string | null> {
    if (!this.key) return null;
    try {
      const response = await fetch(TRANSLATE_URL, {
        method: "POST",
        // The key goes in a header: a URL ends up in logs
        headers: { "Content-Type": "application/json", "X-Goog-Api-Key": this.key },
        body: JSON.stringify({ q: [text], source, target, format: "text", model: "nmt" }),
        signal: AbortSignal.timeout(TRANSLATE_TIMEOUT_MS),
      });
      const answer = (await response.json().catch(() => null)) as GoogleAnswer | null;
      if (!response.ok) {
        const reason = typeof answer?.error?.message === "string" ? ` — ${answer.error.message}` : "";
        this.logger.error(`translation ${source}>${target} refused: HTTP ${response.status}${reason}`);
        return null;
      }
      const translated = answer?.data?.translations?.[0]?.translatedText;
      return typeof translated === "string" && translated.trim() ? translated.trim() : null;
    } catch (err) {
      const reason = err instanceof Error ? (err.name === "TimeoutError" ? "timeout" : err.message) : String(err);
      this.logger.error(`translation ${source}>${target} failed: ${reason}`);
      return null;
    }
  }
}
