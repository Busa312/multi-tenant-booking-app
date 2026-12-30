import { Logger } from "@nestjs/common";
import type { ConfigService } from "@nestjs/config";
import { TranslationService } from "./translation.service.js";

const serviceWith = (key?: string) =>
  new TranslationService({ get: () => key } as unknown as ConfigService);

const reply = (status: number, body: unknown) =>
  ({ ok: status >= 200 && status < 300, status, json: async () => body }) as Response;
const translated = (text: string) => reply(200, { data: { translations: [{ translatedText: text }] } });

// R700
describe("TranslationService", () => {
  let fetchMock: jest.SpyInstance;
  let errorLog: jest.SpyInstance;

  beforeEach(() => {
    fetchMock = jest.spyOn(global, "fetch");
    errorLog = jest.spyOn(Logger.prototype, "error").mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  it("asks for the neural model by name, as plain text, with the key out of the URL", async () => {
    fetchMock.mockResolvedValue(translated("მანიკური"));

    await expect(serviceWith("k-1").translateText("Manicure", "en", ["ka"])).resolves.toEqual({ ka: "მანიკური" });

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).not.toContain("k-1");
    expect((init.headers as Record<string, string>)["X-Goog-Api-Key"]).toBe("k-1");
    expect(JSON.parse(init.body as string)).toEqual({ q: ["Manicure"], source: "en", target: "ka", format: "text", model: "nmt" });
  });

  it("leaves out a language that failed and keeps the others, never logging the text", async () => {
    fetchMock.mockImplementation(async (_url: string, init: RequestInit) =>
      (JSON.parse(init.body as string) as { target: string }).target === "ka"
        ? translated("მანიკური")
        : reply(403, { error: { message: "quota exceeded" } }),
    );

    await expect(serviceWith("k-1").translateText("Manicure", "en", ["ka", "ru"])).resolves.toEqual({ ka: "მანიკური" });
    const logged = errorLog.mock.calls.map((call) => String(call[0])).join("\n");
    expect(logged).toContain("quota exceeded");
    expect(logged).not.toContain("Manicure");
  });

  it("doesn't throw when the network fails", async () => {
    fetchMock.mockRejectedValue(new Error("ECONNRESET"));
    await expect(serviceWith("k-1").translateText("Manicure", "en", ["ka"])).resolves.toEqual({});
  });

  it("translates from the language the letters show", async () => {
    fetchMock.mockResolvedValue(translated("Маникюр"));
    // Georgian text filed under English: Georgian is already there, Russian comes from Georgian
    await expect(serviceWith("k-1").translateText("მანიკური", "en", ["ka", "ru"])).resolves.toEqual({
      ka: "მანიკური",
      ru: "Маникюр",
    });
    expect(JSON.parse((fetchMock.mock.calls[0] as [string, RequestInit])[1].body as string)).toMatchObject({ source: "ka" });
  });

  it("leaves out a language it can't spell a name in", () => {
    expect(serviceWith().translateName("Νίκος", "en", ["ka", "ru"])).toEqual({});
  });

  it("without a key still spells names, and sends nothing anywhere", async () => {
    const service = serviceWith();
    expect(service.available).toBe(false);
    expect(service.translateName("ნინო", "ka", ["en", "ru"])).toEqual({ en: "Nino", ru: "Нино" });
    await expect(service.translateText("Manicure", "en", ["ka"])).resolves.toEqual({});
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
