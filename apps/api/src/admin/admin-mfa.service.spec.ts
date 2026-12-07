import type { ConfigService } from "@nestjs/config";
import { AdminMfaService, RECOVERY_CODE_COUNT, adminEmailHash } from "./admin-mfa.service.js";
import { fakeAdminMfaPrisma } from "./admin-mfa.fake.js";
import { newTotpSecret, totpCode, totpStep } from "./totp.js";

const EMAIL = "admin@platform.test";
const NOW = Date.UTC(2026, 11, 7, 12, 0, 0);

function setup(jwtSecret = "test-jwt-secret", fake = fakeAdminMfaPrisma()) {
  const config = { getOrThrow: () => jwtSecret } as unknown as ConfigService;
  return { service: new AdminMfaService(config, fake.prisma), ...fake };
}

async function enrolled() {
  const context = setup();
  const secret = newTotpSecret();
  const codes = await context.service.enroll(EMAIL, secret, totpStep(NOW));
  return { ...context, secret, codes: codes ?? [] };
}

// R670: the platform admin's second factor
describe("AdminMfaService", () => {
  it("keeps the secret encrypted and the recovery codes only as hashes", async () => {
    const { rows, secret, codes } = await enrolled();

    const row = rows.get(adminEmailHash(EMAIL));
    expect(row?.secretEncrypted).not.toContain(secret);
    expect(codes).toHaveLength(RECOVERY_CODE_COUNT);
    for (const code of codes) expect(row?.recoveryCodeHashes.join(" ")).not.toContain(code.replace("-", ""));
  });

  it("sets 2FA up once: a second enrolment racing the first gets nothing", async () => {
    const { service } = await enrolled();

    await expect(service.enroll(EMAIL, newTotpSecret(), totpStep(NOW))).resolves.toBeNull();
  });

  it("accepts a code from the app once, never again — not even the code the setup used", async () => {
    const { service, secret } = await enrolled();
    const setupCode = totpCode(secret, totpStep(NOW));
    const next = NOW + 30_000;
    const nextCode = totpCode(secret, totpStep(next));

    await expect(service.check(EMAIL, setupCode, NOW)).resolves.toBeNull();
    await expect(service.check(EMAIL, nextCode, next)).resolves.toEqual({ kind: "totp" });
    await expect(service.check(EMAIL, nextCode, next)).resolves.toBeNull();
  });

  it("lets two requests with the same code race, and only one through", async () => {
    const { service, secret } = await enrolled();
    const later = NOW + 60_000;
    const code = totpCode(secret, totpStep(later));

    const results = await Promise.all([service.check(EMAIL, code, later), service.check(EMAIL, code, later)]);

    expect(results.filter((result) => result !== null)).toHaveLength(1);
  });

  it("uses up a recovery code, however it was typed", async () => {
    const { service, codes } = await enrolled();
    const code = codes[0] ?? "";

    await expect(service.check(EMAIL, ` ${code.toUpperCase()} `, NOW)).resolves.toEqual({ kind: "recovery", left: RECOVERY_CODE_COUNT - 1 });
    await expect(service.check(EMAIL, code, NOW)).resolves.toBeNull();
    await expect(service.status(EMAIL)).resolves.toMatchObject({ recoveryCodesLeft: RECOVERY_CODE_COUNT - 1 });
  });

  it("makes a new set of recovery codes, and the old ones stop working", async () => {
    const { service, codes } = await enrolled();

    const fresh = await service.regenerateRecoveryCodes(EMAIL);

    expect(fresh).toHaveLength(RECOVERY_CODE_COUNT);
    await expect(service.check(EMAIL, codes[1], NOW)).resolves.toBeNull();
    await expect(service.check(EMAIL, fresh[0], NOW)).resolves.toMatchObject({ kind: "recovery" });
  });

  it("refuses everything when 2FA isn't set up", async () => {
    const { service } = setup();

    await expect(service.status(EMAIL)).resolves.toBeNull();
    await expect(service.check(EMAIL, "123456", NOW)).resolves.toBeNull();
  });

  it("can't read the secret once JWT_SECRET has changed (the reset is to set it up again)", async () => {
    const first = await enrolled();
    const changed = setup("another-secret", { rows: first.rows, prisma: first.prisma });

    await expect(changed.service.check(EMAIL, totpCode(first.secret, totpStep(NOW + 30_000)), NOW + 30_000)).rejects.toThrow(
      "Unreadable admin 2FA secret",
    );
  });
});
