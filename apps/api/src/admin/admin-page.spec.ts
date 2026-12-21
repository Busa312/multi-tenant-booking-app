import { adminPageCsp, renderAdminPage } from "./admin-page.js";
import { suggestSubdomainScript } from "./subdomain-suggestion.js";
import { tenantFilterScript } from "./tenant-filter.js";

const config = { cmsUrl: "https://cms.example.ge", siteBaseDomain: "example.ge", siteProtocol: "https" as const, mailConfigured: true };

// R430
describe("admin page", () => {
  it("gives its only script and stylesheet the request's nonce, and the policy allows nothing else", () => {
    const html = renderAdminPage("abc123", config);

    const scripts = html.match(/<script[^>]*>/g) ?? [];
    const styles = html.match(/<style[^>]*>/g) ?? [];
    expect(scripts.length).toBeGreaterThan(0);
    expect([...scripts, ...styles].every((tag) => tag.includes('nonce="abc123"'))).toBe(true);
    expect(adminPageCsp("abc123")).toContain("script-src 'nonce-abc123'");
    expect(adminPageCsp("abc123")).toContain("default-src 'none'");
    expect(adminPageCsp("abc123")).toContain("frame-ancestors 'none'");
  });

  // The script is a string inside a template literal: an escape that goes wrong there only shows in a browser.
  it.each([true, false])("renders a script that parses (mail configured: %s)", (mailConfigured) => {
    const html = renderAdminPage("n", { ...config, mailConfigured });
    const script = html.slice(html.indexOf("<script nonce"), html.lastIndexOf("</script>")).replace(/^<script[^>]*>/, "");
    expect(() => new Function(script)).not.toThrow();
  });

  // R430
  it("offers both ways to give the owner a password, and a fresh link per salon", () => {
    const html = renderAdminPage("n", config);
    expect(html).toContain('id="f-access-link"');
    expect(html).toContain('id="f-access-password"');
    expect(html).toContain("/owner-link");
  });

  // One section at a time, and the long lists paged, so the page isn't one long scroll.
  it("puts each section on its own page, with the long lists paged", () => {
    const html = renderAdminPage("n", config);
    for (const page of ["salons", "new-salon", "contacts", "plans"]) {
      expect(html).toContain(`data-page="${page}"`);
      expect(html).toContain(`href="#${page}"`);
    }
    expect(html).toContain('id="tenants-pager"');
    expect(html).toContain('id="contacts-pager"');
  });

  // R430
  it("can search and filter the salons, by the rule in tenant-filter", () => {
    const html = renderAdminPage("n", config);
    for (const id of ["filter-search", "filter-state", "filter-setup", "filter-plan", "filter-clear"]) {
      expect(html).toContain(`id="${id}"`);
    }
    expect(html).toContain(tenantFilterScript);
  });

  // R580
  it("creates a salon from a contact request, and marks the request handled", () => {
    const html = renderAdminPage("n", config);
    expect(html).toContain("createFrom(request)");
    expect(html).toContain("requestDone(source)");
    expect(html).toContain(suggestSubdomainScript);
  });

  // R550
  it("lets plans be named in three languages, added and deleted", () => {
    const html = renderAdminPage("n", config);
    expect(html).toContain('id="plan-form"');
    expect(html).toContain('id="p-name-ka"');
    expect(html).toContain('id="p-name-ru"');
    expect(html).toContain('method: "DELETE"');
  });

  // R670
  it("asks for a code after the password, sets it up with a QR code, and has a security section", () => {
    const html = renderAdminPage("n", config);
    expect(html).toContain('id="mfa-form"');
    expect(html).toContain('id="mfa-qr"');
    expect(html).toContain('"login/mfa"');
    expect(html).toContain('id="recovery-codes"');
    expect(html).toContain('data-page="security"');
    expect(html).toContain('"mfa/recovery-codes"');
    // The QR code is a data: URL, which the policy must allow as an image.
    expect(adminPageCsp("n")).toContain("img-src 'self' data:");
  });

  // R660
  it("deletes a salon by its typed subdomain, and restores one", () => {
    const html = renderAdminPage("n", config);
    expect(html).toContain('"/delete"');
    expect(html).toContain('"/restore"');
  });

  it("uses no inline event handlers, which the policy would block", () => {
    expect(renderAdminPage("n", config)).not.toMatch(/\son[a-z]+=/);
  });

  it("can't be broken out of by what it's configured with", () => {
    const html = renderAdminPage("n", { ...config, cmsUrl: "</script><script>alert(1)</script>" });

    expect(html).not.toContain("</script><script>alert(1)");
    expect(html).toContain("\\u003c/script>");
  });
});
