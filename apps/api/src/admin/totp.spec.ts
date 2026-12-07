import { base32Decode, base32Encode, matchTotp, newTotpSecret, otpauthUrl, totpCode, totpStep } from "./totp";

// R670: the admin's second factor. RFC 6238's SHA-1 test secret, as base32.
const RFC_SECRET = base32Encode(Buffer.from("12345678901234567890", "ascii"));
const at = (seconds: number) => seconds * 1000;

describe("TOTP (R670)", () => {
  it("matches RFC 6238's SHA-1 test vectors (8 digits)", () => {
    expect(totpCode(RFC_SECRET, totpStep(at(59)), 8)).toBe("94287082");
    expect(totpCode(RFC_SECRET, totpStep(at(1111111109)), 8)).toBe("07081804");
    expect(totpCode(RFC_SECRET, totpStep(at(1111111111)), 8)).toBe("14050471");
    expect(totpCode(RFC_SECRET, totpStep(at(1234567890)), 8)).toBe("89005924");
    expect(totpCode(RFC_SECRET, totpStep(at(2000000000)), 8)).toBe("69279037");
    expect(totpCode(RFC_SECRET, totpStep(at(20000000000)), 8)).toBe("65353130");
  });

  it("gives the authenticator apps' 6 digits by default", () => {
    expect(totpCode(RFC_SECRET, totpStep(at(1111111109)))).toBe("081804");
  });

  it("round-trips base32, the form apps take a secret in", () => {
    const bytes = Buffer.from([0, 1, 2, 250, 251, 252, 253, 254, 255, 7]);
    expect(base32Decode(base32Encode(bytes))).toEqual(bytes);
    expect(base32Encode(Buffer.from("foobar"))).toBe("MZXW6YTBOI");
    expect(base32Decode("mzxw 6ytb-oi")).toEqual(Buffer.from("foobar"));
  });

  it("makes 160-bit secrets", () => {
    expect(base32Decode(newTotpSecret())).toHaveLength(20);
    expect(newTotpSecret()).not.toBe(newTotpSecret());
  });

  describe("matching a typed code", () => {
    const now = at(1111111111);
    const step = totpStep(now);

    it("accepts the current code, however it was spaced", () => {
      const code = totpCode(RFC_SECRET, step);
      expect(matchTotp(RFC_SECRET, code, now)).toBe(step);
      expect(matchTotp(RFC_SECRET, `${code.slice(0, 3)} ${code.slice(3)}`, now)).toBe(step);
    });

    it("allows one step of clock drift either way, not more", () => {
      expect(matchTotp(RFC_SECRET, totpCode(RFC_SECRET, step - 1), now)).toBe(step - 1);
      expect(matchTotp(RFC_SECRET, totpCode(RFC_SECRET, step + 1), now)).toBe(step + 1);
      expect(matchTotp(RFC_SECRET, totpCode(RFC_SECRET, step - 2), now)).toBeNull();
      expect(matchTotp(RFC_SECRET, totpCode(RFC_SECRET, step + 2), now)).toBeNull();
    });

    it("never accepts a code twice, nor an older one after a newer one", () => {
      const code = totpCode(RFC_SECRET, step);
      expect(matchTotp(RFC_SECRET, code, now, step)).toBeNull();
      expect(matchTotp(RFC_SECRET, totpCode(RFC_SECRET, step - 1), now, step)).toBeNull();
      expect(matchTotp(RFC_SECRET, totpCode(RFC_SECRET, step + 1), now, step)).toBe(step + 1);
    });

    it("refuses anything that isn't six digits", () => {
      for (const input of ["", "12345", "1234567", "abcdef", undefined, 123456, null]) {
        expect(matchTotp(RFC_SECRET, input, now)).toBeNull();
      }
    });
  });

  it("builds the otpauth link authenticator apps read from the QR code", () => {
    const url = new URL(otpauthUrl("JBSWY3DPEHPK3PXP", "Book-it admin", "admin@example.com"));
    expect(url.protocol).toBe("otpauth:");
    expect(url.host).toBe("totp");
    expect(decodeURIComponent(url.pathname)).toBe("/Book-it admin:admin@example.com");
    expect(url.searchParams.get("secret")).toBe("JBSWY3DPEHPK3PXP");
    expect(url.searchParams.get("issuer")).toBe("Book-it admin");
    expect(url.searchParams.get("digits")).toBe("6");
    expect(url.searchParams.get("period")).toBe("30");
  });
});
