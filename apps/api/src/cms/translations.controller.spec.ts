import { BadRequestException, HttpException } from "@nestjs/common";
import type { TranslateRequest } from "@booking/shared-types";
import type { RateLimitService } from "../rate-limit/rate-limit.service.js";
import type { TenantContextService } from "../tenant/tenant-context.service.js";
import type { TranslationService } from "../translation/translation.service.js";
import { TranslationsController } from "./translations.controller.js";

function setup(allowed = true) {
  const translation = {
    available: true,
    translateText: jest.fn().mockResolvedValue({ ka: "მანიკური" }),
    translateName: jest.fn().mockReturnValue({ ka: "ნინო" }),
  };
  const rateLimit = { hit: jest.fn().mockResolvedValue({ allowed, retryAfterSeconds: 60 }) };
  const controller = new TranslationsController(
    translation as unknown as TranslationService,
    rateLimit as unknown as RateLimitService,
    { current: { tenantId: "t1" } } as unknown as TenantContextService,
  );
  return { controller, translation, rateLimit };
}

const request: TranslateRequest = { text: " Manicure ", kind: "text", from: "en", to: ["ka", "en", "ka"] };

// R700
describe("TranslationsController", () => {
  it("translates into the other languages asked for, each once", async () => {
    const { controller, translation } = setup();
    await expect(controller.translate(request)).resolves.toEqual({ translations: { ka: "მანიკური" } });
    expect(translation.translateText).toHaveBeenCalledWith("Manicure", "en", ["ka"]);
  });

  it("counts paid translations per business, and stops at the limit", async () => {
    const { controller, translation, rateLimit } = setup(false);
    await expect(controller.translate(request)).rejects.toMatchObject({ status: 429 } as Partial<HttpException>);
    expect(rateLimit.hit).toHaveBeenCalledWith("translate:t1", expect.any(Number), 86_400);
    expect(translation.translateText).not.toHaveBeenCalled();
  });

  it("spells names without counting them: they cost nothing", async () => {
    const { controller, rateLimit } = setup(false);
    await expect(controller.translate({ ...request, text: "Nino", kind: "name" })).resolves.toEqual({ translations: { ka: "ნინო" } });
    expect(rateLimit.hit).not.toHaveBeenCalled();
  });

  it.each([
    { ...request, text: " " },
    { ...request, text: "x".repeat(2001) },
    { ...request, from: "de" },
    { ...request, to: ["de"] },
    { ...request, to: [] },
    { ...request, kind: "other" as never },
  ])("refuses a malformed request", async (body) => {
    await expect(setup().controller.translate(body)).rejects.toBeInstanceOf(BadRequestException);
  });
});
