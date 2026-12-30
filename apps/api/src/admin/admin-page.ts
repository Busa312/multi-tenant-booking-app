import { suggestSubdomainScript } from "./subdomain-suggestion.js";
import { tenantFilterScript } from "./tenant-filter.js";

/**
 * R430: the platform admin page — one self-contained document, no build step
 * and no dependencies. Its only script and stylesheet carry the request's
 * nonce, and the Content-Security-Policy sent with it allows nothing else, so
 * no injected markup can run. Everything a salon or the API supplies is put on
 * the page with textContent, never as HTML.
 */

export interface AdminPageConfig {
  /** Where salon owners sign in, for the hand-off note. */
  cmsUrl: string | null;
  /** e.g. "platform.ge": a salon's booking site is https://<subdomain>.<this>. */
  siteBaseDomain: string | null;
  siteProtocol: "https" | "http";
  /** R430: whether set-password links are emailed, or handed back to pass on. */
  mailConfigured: boolean;
}

/** The policy the page is sent with; `nonce` must be the one rendered into it. */
export function adminPageCsp(nonce: string): string {
  return [
    "default-src 'none'",
    `script-src 'nonce-${nonce}'`,
    `style-src 'nonce-${nonce}'`,
    "connect-src 'self'",
    "img-src 'self' data:",
    "form-action 'none'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
  ].join("; ");
}

/** JSON that can sit inside a <script> element without ending it. */
const scriptJson = (value: unknown) => JSON.stringify(value).replace(/</g, "\\u003c");

export function renderAdminPage(nonce: string, config: AdminPageConfig): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Book-it admin</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 28 28'%3E%3Crect width='28' height='28' rx='8' fill='%2315181b'/%3E%3Cpath d='m8.5 14.5 3.5 3.5 7.5-8' fill='none' stroke='%23fff' stroke-width='2.5' stroke-linecap='round' stroke-linejoin='round'/%3E%3Ccircle cx='22.5' cy='5.5' r='3.5' fill='%23ffe45c'/%3E%3C/svg%3E">
<style nonce="${nonce}">
/* The CMS's look and colors (apps/cms/src/theme.css): ink on cool paper, hairlines, flat. The accent only marks where you are. */
:root { --ink:#15181b; --on-ink:#fff; --paper:#f2f3f0; --card:#fff; --rule:#d9dcd5; --muted:#5f666d; --accent:#ffe45c; --on-accent:#15181b; --error:#c0362c; --on-error:#fff; --ok:#2e7d4f; --warn:#8a5a10; --info:#2f6690; color-scheme: light; }
@media (prefers-color-scheme: dark) {
  :root { --ink:#e9eae6; --on-ink:#131518; --paper:#131518; --card:#1c1f23; --rule:#32373d; --muted:#a3aab1; --error:#ef8478; --on-error:#131518; --ok:#7cc496; --warn:#e0b05a; --info:#7fb2d6; color-scheme: dark; }
}
* { box-sizing: border-box; }
body { margin:0; font: 15px/1.5 system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans Georgian", sans-serif; background:var(--paper); color:var(--ink); -webkit-font-smoothing:antialiased; }
:focus-visible { outline:2px solid var(--ink); outline-offset:2px; }

/* Frame: a sidebar beside the page; on a narrow screen, a bar above it. */
.side { position:fixed; inset:0 auto 0 0; width:232px; display:flex; flex-direction:column; border-right:1px solid var(--rule); background:var(--paper); overflow-y:auto; }
.brand { display:flex; align-items:center; gap:10px; font-size:18px; font-weight:700; letter-spacing:-.01em; }
.brand svg { width:28px; height:28px; flex:none; }
.brand .tile { fill:var(--ink); } .brand .tick { stroke:var(--on-ink); } .brand .dot { fill:var(--accent); stroke:var(--paper); }
.brand span { color:var(--muted); font-weight:500; }
.side .brand { padding:20px 20px 18px; }
nav.tabs { display:grid; gap:2px; padding:0 12px; }
nav.tabs a { display:flex; align-items:center; gap:11px; padding:9px 12px; border-radius:6px; color:var(--muted); text-decoration:none; font-weight:500; white-space:nowrap; }
nav.tabs a:hover { color:var(--ink); background:var(--rule); }
nav.tabs a[aria-current=page] { background:var(--accent); color:var(--on-accent); font-weight:600; }
nav.tabs svg { width:18px; height:18px; flex:none; fill:none; stroke:currentColor; stroke-width:1.75; stroke-linecap:round; stroke-linejoin:round; }
nav.tabs .count { margin-left:auto; min-width:20px; padding:0 6px; border-radius:10px; background:var(--ink); color:var(--on-ink); font-size:12px; font-weight:600; line-height:20px; text-align:center; }
.account { margin-top:auto; padding:16px 24px 20px; font-size:13px; }
.account .who { display:block; color:var(--muted); overflow-wrap:anywhere; margin-bottom:4px; }
main { max-width:1180px; margin:0 auto; padding:32px 32px 64px; }
body.in main { margin-left:232px; margin-right:auto; }
#app, .page { display:grid; gap:20px; }
/* Grid items may shrink below their content, so a wide table scrolls inside its card instead of widening the page. */
#app > *, .page > * { min-width:0; }

/* Text */
h1 { font-size:28px; line-height:1.2; letter-spacing:-.02em; margin:0; } h2 { font-size:18px; line-height:1.3; margin:0 0 4px; } h3 { font-size:14px; margin:0 0 8px; }
.head p { color:var(--muted); margin:6px 0 0; max-width:72ch; }
p.hint { color:var(--muted); margin:0 0 16px; font-size:14px; max-width:72ch; }
.error { color:var(--error); font-size:14px; margin:12px 0 0; }
pre { background:var(--paper); border:1px solid var(--rule); border-radius:6px; padding:12px; white-space:pre-wrap; overflow-wrap:anywhere; font-size:14px; margin:0 0 12px; }
code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size:13px; background:var(--paper); border:1px solid var(--rule); border-radius:4px; padding:1px 5px; word-break:break-all; }

/* Surfaces */
.card { background:var(--card); border:1px solid var(--rule); border-radius:8px; padding:24px; }
.card.list { padding:0; }
.login { max-width:400px; margin:0 auto; padding:28px; }
.login h1 { font-size:24px; margin-bottom:4px; }
.login .actions { justify-content:space-between; } .login .actions button[type=submit]:only-child { flex:1; }
#welcome { justify-content:center; margin:10vh 0 24px; }
.done { border-color:var(--ok); }
.notice { border-color:var(--warn); padding:14px 20px; }
.notice .row { justify-content:space-between; align-items:center; }

/* Forms */
.grid { display:grid; gap:16px; grid-template-columns: repeat(auto-fit, minmax(min(260px, 100%), 1fr)); align-items:end; }
.narrow { max-width:760px; }
label { display:flex; flex-direction:column; gap:6px; font-size:14px; font-weight:600; }
label small { font-weight:400; font-size:13px; color:var(--muted); }
input, select { font:inherit; font-weight:400; padding:8px 11px; border:1px solid var(--rule); border-radius:6px; background:var(--card); color:var(--ink); min-width:0; min-height:40px; }
input::placeholder { color:var(--muted); opacity:1; }
input:hover, select:hover { border-color:var(--muted); }
input:focus, select:focus { outline:2px solid var(--ink); outline-offset:0; }
input[type=checkbox], input[type=radio] { width:17px; height:17px; min-height:0; margin:0; padding:0; accent-color:var(--ink); flex:none; }
input[type=file] { padding:7px; }
input[type=file]::file-selector-button { font:inherit; font-size:14px; font-weight:600; margin-right:12px; padding:3px 10px; border:1px solid var(--rule); border-radius:4px; background:var(--paper); color:var(--ink); cursor:pointer; }
fieldset { border:0; padding:0; margin:20px 0 0; display:grid; gap:10px; min-width:0; }
fieldset p.hint { margin:0; }
legend { font-size:14px; font-weight:600; padding:0; margin-bottom:8px; }
label.choice { flex-direction:row; align-items:center; gap:9px; font-weight:500; }
.row { display:flex; gap:8px; } .row input { flex:1; }
.wrap { flex-wrap:wrap; }
.actions { display:flex; justify-content:flex-end; align-items:center; gap:12px; margin-top:20px; }

/* Buttons */
button { font:inherit; font-size:14px; font-weight:600; min-height:40px; padding:7px 16px; border-radius:6px; border:1px solid var(--ink); background:var(--ink); color:var(--on-ink); cursor:pointer; }
button:hover:not(:disabled) { opacity:.88; }
button.secondary { background:var(--card); color:var(--ink); border-color:var(--rule); }
button.secondary:hover:not(:disabled) { border-color:var(--ink); opacity:1; }
button.link { background:none; border:0; color:var(--muted); text-decoration:underline; text-underline-offset:3px; padding:0; min-height:0; font-weight:500; }
button.link:hover:not(:disabled) { color:var(--ink); opacity:1; }
button.danger { background:var(--card); color:var(--error); border-color:var(--rule); }
button.danger:hover:not(:disabled) { border-color:var(--error); opacity:1; }
button.danger.armed { background:var(--error); color:var(--on-error); border-color:var(--error); }
button:disabled { opacity:.45; cursor:default; }
.small button, button.small { min-height:34px; padding:4px 12px; font-size:13px; }

/* Tables */
.scroll { overflow-x:auto; }
table { width:100%; border-collapse:collapse; font-size:14px; }
th, td { text-align:left; padding:12px; border-bottom:1px solid var(--rule); vertical-align:top; }
th { padding-top:0; padding-bottom:8px; font-size:13px; color:var(--muted); font-weight:500; white-space:nowrap; }
th:first-child, td:first-child { padding-left:0; } th:last-child, td:last-child { padding-right:0; }
tbody tr:last-child > td { border-bottom:0; }
td small { display:block; color:var(--muted); font-size:13px; margin-top:3px; }
td a { color:var(--ink); text-underline-offset:3px; }
.msg { max-width:340px; white-space:pre-wrap; overflow-wrap:anywhere; }
.pager { display:flex; align-items:center; justify-content:flex-end; gap:14px; margin-top:16px; font-size:14px; color:var(--muted); }
.pill { --tone:var(--muted); display:inline-block; margin:0; padding:1px 9px; border-radius:4px; font-size:13px; font-weight:600; white-space:nowrap; color:var(--tone); background:color-mix(in srgb, var(--tone) 12%, var(--card)); }
.pill.finished, .pill.active, .pill.free, .pill.ready, .pill.imported { --tone:var(--ok); }
.pill.trial { --tone:var(--info); }
.pill.in_progress, .pill.past_due, .pill.clash { --tone:var(--warn); }
.pill.lapsed, .pill.deleted, .pill.error { --tone:var(--error); margin:0; font-size:13px; color:var(--tone); }

/* Salons: search and filters, then one compact row each, its actions behind Manage. */
.filters { display:grid; gap:14px; padding:16px 20px; border-bottom:1px solid var(--rule); }
.filters .fields { display:grid; grid-template-columns:minmax(0, 1fr) auto auto; gap:10px; }
.search { position:relative; }
.search svg { position:absolute; left:12px; top:11px; width:18px; height:18px; fill:none; stroke:var(--muted); stroke-width:1.75; stroke-linecap:round; pointer-events:none; }
.search input { width:100%; padding-left:38px; }
.chips { display:flex; flex-wrap:wrap; gap:6px; }
.chips button { min-height:34px; padding:4px 12px; font-size:13px; font-weight:500; background:none; color:var(--ink); border-color:var(--rule); }
.chips button span { margin-left:6px; color:var(--muted); font-variant-numeric:tabular-nums; }
.chips button:hover { border-color:var(--ink); opacity:1; }
.chips button[aria-pressed=true] { background:var(--ink); color:var(--on-ink); border-color:var(--ink); }
.chips button[aria-pressed=true] span { color:inherit; }
.found { display:flex; align-items:center; gap:12px; min-height:21px; font-size:14px; color:var(--muted); }
.found p { margin:0; }
/* Fixed columns: opening a Manage row must not shift the rows around it. */
.salons { table-layout:fixed; }
.salons th { padding-top:12px; white-space:normal; vertical-align:bottom; }
.salons th:nth-child(3) { width:150px; } .salons th:nth-child(4) { width:92px; } .salons th:nth-child(5) { width:122px; } .salons th:nth-child(6) { width:112px; }
.salons th:first-child, .salons td:first-child { padding-left:20px; } .salons th:last-child, .salons td:last-child { padding-right:20px; text-align:right; }
.salons .name { font-weight:600; overflow-wrap:anywhere; }
.salons .name a { font-weight:400; color:var(--muted); } .salons .name a:hover { color:var(--ink); }
.salons .num, .salons .date { white-space:nowrap; font-variant-numeric:tabular-nums; }
.salons tr.deleted .name { color:var(--muted); }
/* The last salon's own (closed) Manage row comes after it. */
.salons tr:nth-last-child(2):not(.open) > td { border-bottom:0; }
.salons tr.open > td { border-bottom-color:transparent; }
.salons tr.open > td, .salons tr.manage > td { background:var(--paper); }
.salons tr.manage > td { text-align:left; padding:4px 20px 24px; }
.manage-grid { display:grid; grid-template-columns:repeat(auto-fit, minmax(min(280px, 100%), 1fr)); gap:24px 32px; }
.manage-grid small { display:block; color:var(--muted); font-size:13px; margin:8px 0 0; max-width:48ch; overflow-wrap:anywhere; }
.manage-grid small.bad { color:var(--error); }
.manage-grid .row input { flex:0 1 180px; min-height:34px; padding:4px 10px; font-size:14px; }
.empty { padding:40px 20px; text-align:center; color:var(--muted); }
.empty p { margin:0; }
.card.list .pager { margin:0; padding:14px 20px; border-top:1px solid var(--rule); }
.card.list > .error { margin:0; padding:14px 20px; border-bottom:1px solid var(--rule); }

/* Contact requests */
.source { display:flex; justify-content:space-between; align-items:flex-start; gap:16px; margin-bottom:20px; padding:12px 16px; border:1px solid var(--rule); border-radius:6px; background:var(--paper); font-size:14px; }
.source p { margin:2px 0 0; color:var(--muted); overflow-wrap:anywhere; }
.source .msg { max-width:60ch; }
.source button { flex:none; }
.contacts .do { display:grid; gap:6px; }
.contacts tr.handled td, .contacts tr.handled a { color:var(--muted); }
.contacts td:first-child { min-width:150px; }
.contacts td:last-child { white-space:nowrap; }
.contacts .reach a { display:block; width:fit-content; }
.contacts .msg { min-width:200px; }

/* Plans */
.plans td { vertical-align:middle; }
.plans input { min-height:36px; padding:5px 10px; }
.plans input[type=text], .plans input[type=number] { width:100px; }
.plans input[type=checkbox] { display:block; min-height:0; padding:0; }
.plans .names { display:grid; gap:6px; }
.plans .names input[type=text] { width:220px; }
.plans .names input:first-child { font-weight:600; }
.plans .actions-cell { white-space:nowrap; }
.plans .actions-cell button + button { margin-left:6px; }
.plans .note { max-width:220px; margin-top:6px; white-space:normal; }
.plans .note.warn { color:var(--warn); }
.plans .note.bad { color:var(--error); }
.flags { display:flex; gap:12px 24px; flex-wrap:wrap; margin:18px 0 8px; }

/* Import, security */
.import-steps { margin:0 0 20px; padding-left:20px; max-width:72ch; }
.import-steps li + li { margin-top:4px; }
.import-file { margin-top:20px; max-width:440px; }
#import-summary { font-weight:600; margin:24px 0 16px; }
#import-override-row { margin-top:16px; }
.mfa-qr { display:block; width:200px; height:200px; margin:0 auto 12px; image-rendering:pixelated; background:#fff; }
h2 + form { margin-top:16px; }
#security h2:not(:first-child) { margin-top:28px; }
#security form.row { max-width:420px; margin-bottom:16px; }
#security-codes { margin-top:16px; }

@media (min-width: 1141px) {
  .manage-grid.four { grid-template-columns:minmax(0, 2fr) repeat(3, minmax(0, 1.1fr)); }
}
@media (max-width: 1140px) {
  .side { position:static; width:auto; flex-direction:row; flex-wrap:wrap; align-items:center; border-right:0; border-bottom:1px solid var(--rule); overflow:visible; }
  .side .brand { padding:14px 16px; }
  .account { margin:0 0 0 auto; padding:14px 16px; }
  .account .who { display:none; }
  nav.tabs { order:3; width:100%; display:flex; padding:0 12px 10px; overflow-x:auto; }
  nav.tabs a { padding:8px 11px; gap:8px; }
  nav.tabs .count { margin-left:0; }
  main, body.in main { margin:0 auto; padding:24px 16px 56px; }
  input, select { font-size:16px; }
}
/* On a phone a salon is a block, not a row wider than the screen. */
@media (max-width: 860px) {
  .card { padding:18px 16px; }
  .filters { padding:16px; }
  .filters .fields { grid-template-columns:1fr 1fr; }
  .search { grid-column:1 / -1; }
  .salons, .salons tbody { display:block; }
  .salons thead { display:none; }
  .salons tr { display:grid; grid-template-columns:minmax(0, 1fr) auto; gap:10px 12px; padding:16px; border-bottom:1px solid var(--rule); }
  .salons tr:last-child { border-bottom:0; }
  .salons tr > td, .salons tr > td:first-child, .salons tr > td:last-child { display:block; padding:0; border:0; }
  .salons tr > .do { grid-area:1 / 2; }
  .salons tr > .setup { text-align:right; }
  .salons tr > .num::before, .salons tr > .date::before { content:attr(data-label) " "; color:var(--muted); }
  .salons tr > .date { text-align:right; }
  .salons tr.open { border-bottom:0; }
  .salons tr.open, .salons tr.manage { background:var(--paper); }
  .salons tr.manage { display:block; padding-top:4px; }
  .manage-grid .small button, .chips button { min-height:40px; }
}
[hidden] { display:none !important; }
</style>
</head>
<body>
<div class="side" id="side" hidden>
  <div class="brand"><svg viewBox="0 0 28 28" aria-hidden="true"><rect class="tile" width="28" height="28" rx="8"/><path class="tick" d="m8.5 14.5 3.5 3.5 7.5-8" fill="none" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/><circle class="dot" cx="22.5" cy="5.5" r="3.5" stroke-width="1.5"/></svg><div>Book-it <span>Admin</span></div></div>
  <nav class="tabs" id="tabs" aria-label="Admin sections">
    <a href="#salons" data-tab="salons"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10v10h16V10M3 10l2-6h14l2 6zM10 20v-6h4v6"/></svg>Salons</a>
    <a href="#new-salon" data-tab="new-salon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>New salon</a>
    <a href="#contacts" data-tab="contacts"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5h18v14H3zM3 6l9 7 9-7"/></svg>Contact requests<span class="count" id="contacts-count" hidden></span></a>
    <a href="#plans" data-tab="plans"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5h18v14H3zM3 10h18M7 15h4"/></svg>Plans</a>
    <a href="#security" data-tab="security"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l8 3v6c0 4.5-3.2 7.5-8 9-4.8-1.5-8-4.5-8-9V6zM9 12l2 2 4-4"/></svg>Security</a>
  </nav>
  <div class="account">
    <span class="who" id="who"></span>
    <button class="link" id="signout" type="button">Sign out</button>
  </div>
</div>
<main>
  <div class="brand" id="welcome" hidden><svg viewBox="0 0 28 28" aria-hidden="true"><rect class="tile" width="28" height="28" rx="8"/><path class="tick" d="m8.5 14.5 3.5 3.5 7.5-8" fill="none" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/><circle class="dot" cx="22.5" cy="5.5" r="3.5" stroke-width="1.5"/></svg><div>Book-it <span>Admin</span></div></div>
  <section class="card login" id="login" hidden>
    <h1>Sign in</h1>
    <p class="hint">Platform staff only.</p>
    <form id="login-form" novalidate>
      <div class="grid">
        <label>Email <input id="login-email" type="email" autocomplete="username" required></label>
        <label>Password <input id="login-password" type="password" autocomplete="current-password" required></label>
      </div>
      <p class="error" id="login-error" role="alert" hidden></p>
      <div class="actions"><button type="submit" id="login-submit">Sign in</button></div>
    </form>
  </section>

  <!-- R670: the second step, after the password -->
  <section class="card login" id="mfa" hidden>
    <h1 id="mfa-title">Two-step sign-in</h1>
    <div id="mfa-enroll" hidden>
      <p class="hint">The admin page now needs a code from an authenticator app as well as the password (Google Authenticator, 1Password, Authy or similar). Scan this with the app, then type the 6-digit code it shows.</p>
      <img class="mfa-qr" id="mfa-qr" alt="QR code to scan with the authenticator app">
      <p class="hint">Can't scan it? Add this key in the app by hand: <code id="mfa-secret"></code></p>
    </div>
    <p class="hint" id="mfa-verify-hint" hidden>Type the 6-digit code from your authenticator app, or one of your recovery codes.</p>
    <form id="mfa-form" novalidate>
      <label>Code <input id="mfa-code" autocomplete="one-time-code" autocapitalize="none" spellcheck="false" maxlength="20" required></label>
      <p class="error" id="mfa-error" role="alert" hidden></p>
      <div class="actions"><button class="link" type="button" id="mfa-back">Start over</button><button type="submit" id="mfa-submit">Sign in</button></div>
    </form>
  </section>

  <section class="card login" id="recovery" hidden>
    <h1>Save your recovery codes</h1>
    <p class="hint">If you lose your phone, each of these signs you in once in place of a code from the app. Keep them somewhere safe, apart from your password. They won't be shown again.</p>
    <pre id="recovery-codes"></pre>
    <div class="actions"><button class="secondary" type="button" id="recovery-copy">Copy</button><button type="button" id="recovery-done">I've saved them</button></div>
  </section>

  <section id="app" hidden>
   <div class="card notice" id="notice" hidden>
    <div class="row"><span id="notice-text"></span><button class="link" type="button" id="notice-close">Dismiss</button></div>
   </div>

   <div class="page" data-page="security" id="security" hidden>
    <div class="head"><h1>Security</h1></div>
    <div class="card narrow">
      <h2>Two-step sign-in</h2>
      <p class="hint" id="security-status">Loading…</p>
      <h2>New recovery codes</h2>
      <p class="hint">Makes a new set of 10 and stops the old ones working. Type a current code from the authenticator app to confirm (a recovery code won't do).</p>
      <form class="row" id="security-form" novalidate>
        <input id="security-code" inputmode="numeric" autocomplete="one-time-code" maxlength="7" placeholder="6-digit code" aria-label="Code from the authenticator app">
        <button type="submit" id="security-submit">Make new codes</button>
      </form>
      <p class="error" id="security-error" role="alert" hidden></p>
      <div id="security-codes" hidden>
        <p class="hint">Your new recovery codes. Save them now; they won't be shown again.</p>
        <pre id="security-codes-list"></pre>
        <button class="secondary" type="button" id="security-copy">Copy</button>
      </div>
      <h2>Lost the phone and the recovery codes?</h2>
      <p class="hint">Reset two-step sign-in from the database: run <code>DELETE FROM admin_mfa;</code> on this environment's database. The next sign-in sets it up again with a new QR code.</p>
    </div>
   </div>
   <div class="page" data-page="new-salon" hidden>
    <div class="head">
      <h1>New salon</h1>
      <p>Creates the salon and its owner. The owner signs in to the CMS and is guided through the setup.</p>
    </div>
    <div class="card done narrow" id="created" hidden>
      <h2>Salon created</h2>
      <p class="hint" id="created-hint"></p>
      <pre id="handoff"></pre>
      <div class="row"><button class="secondary" type="button" id="copy-handoff">Copy</button><button class="link" type="button" id="close-created">Close</button></div>
    </div>

    <div class="card narrow">
      <!-- R580: the contact request this salon is being made from -->
      <div class="source" id="source" hidden>
        <div><strong id="source-title"></strong><p id="source-details"></p><p class="msg" id="source-message"></p></div>
        <button class="link" type="button" id="source-clear">Start empty</button>
      </div>
      <form id="create-form" novalidate>
        <div class="grid">
          <label>Salon name <input id="f-name" required maxlength="120" autocomplete="off"></label>
          <label>Subdomain <small id="f-subdomain-hint">Lowercase letters, digits and hyphens</small>
            <input id="f-subdomain" required maxlength="63" pattern="[a-z0-9]([a-z0-9-]*[a-z0-9])?" autocomplete="off" spellcheck="false">
          </label>
          <label>Time zone <input id="f-timezone" required value="Asia/Tbilisi" list="zones" autocomplete="off" spellcheck="false"></label>
          <label>Owner email <input id="f-email" type="email" required autocomplete="off"></label>
        </div>
        <fieldset>
          <legend>Owner's password</legend>
          <label class="choice"><input type="radio" name="owner-access" id="f-access-link" value="link"> Email them a link to set it themselves</label>
          <label class="choice"><input type="radio" name="owner-access" id="f-access-password" value="password"> Set it now</label>
          <p class="hint" id="f-link-hint"></p>
          <label id="f-password-label" hidden>Password <small>At least 10 characters</small>
            <span class="row"><input id="f-password" minlength="10" autocomplete="new-password" spellcheck="false"><button class="secondary" type="button" id="generate">Generate</button></span>
          </label>
        </fieldset>
        <datalist id="zones"><option value="Asia/Tbilisi"><option value="Europe/Istanbul"><option value="Europe/Kyiv"><option value="Europe/Berlin"><option value="Europe/London"><option value="Asia/Yerevan"><option value="Asia/Baku"></datalist>
        <p class="error" id="create-error" role="alert" hidden></p>
        <div class="actions"><button type="submit" id="create-submit">Create salon</button></div>
      </form>
    </div>
   </div>

   <div class="page" data-page="contacts" hidden>
    <div class="head">
      <h1>Contact requests</h1>
      <p id="contacts-hint">Businesses asking to get started, from the marketing site's contact page. Newest first.</p>
    </div>
    <div class="card">
      <div class="scroll">
        <table class="contacts">
          <thead><tr><th>Received</th><th>Name</th><th>Business</th><th>Contact</th><th>Message</th><th>Language</th><th></th></tr></thead>
          <tbody id="contacts"></tbody>
        </table>
      </div>
      <p class="hint" id="contacts-empty" hidden>No requests yet.</p>
      <div class="pager" id="contacts-pager" hidden></div>
      <p class="error" id="contacts-error" role="alert" hidden></p>
    </div>
   </div>

   <div class="page" data-page="plans" hidden>
    <div class="head">
      <h1>Plans</h1>
      <p>What owners see and pay. A change applies at once to every salon on the plan; a new price is charged from each salon's next renewal.</p>
    </div>
    <div class="card">
      <p class="hint">Leave locations empty for no limit. A plan that isn't offered can't be chosen, but salons already on it keep it. An empty Georgian or Russian name shows the English one. Only a plan no salon has ever been on or paid for can be deleted; otherwise stop offering it.</p>
      <div class="scroll">
        <table class="plans">
          <thead><tr><th>Name</th><th>Price ₾ / month</th><th>Locations</th><th>Priority support</th><th>Offered</th><th>Paying salons</th><th></th></tr></thead>
          <tbody id="plans"></tbody>
        </table>
      </div>
      <p class="error" id="plans-error" role="alert" hidden></p>
    </div>
    <div class="card">
      <h2>Add a plan</h2>
      <form id="plan-form" novalidate>
        <div class="grid">
          <label>Name in English <input id="p-name" required maxlength="60" autocomplete="off"></label>
          <label>Name in Georgian (optional) <input id="p-name-ka" maxlength="60" autocomplete="off" lang="ka"></label>
          <label>Name in Russian (optional) <input id="p-name-ru" maxlength="60" autocomplete="off" lang="ru"></label>
          <label>Price ₾ / month <input id="p-price" required inputmode="decimal" autocomplete="off"></label>
          <label>Locations <input id="p-locations" type="number" min="1" step="1" placeholder="No limit"></label>
        </div>
        <div class="flags">
          <label class="choice"><input type="checkbox" id="p-priority"> Priority support</label>
          <label class="choice"><input type="checkbox" id="p-offered"> Offered: owners can choose it now</label>
        </div>
        <p class="hint" id="p-offered-hint">Leave "Offered" unticked to check the plan here before owners and the marketing site see it.</p>
        <p class="error" id="plan-form-error" role="alert" hidden></p>
        <div class="actions"><button type="submit" id="plan-form-submit">Add plan</button></div>
      </form>
    </div>
   </div>

   <div class="page" data-page="import" hidden>
    <div class="head">
      <button class="link" type="button" id="import-back">Back to salons</button>
      <h1 id="import-title">Import bookings</h1>
    </div>
    <div class="card">
      <p class="hint">A salon's upcoming bookings from a spreadsheet, entered as if staff had booked them in the CMS: duration and price from the salon's services, reminders as usual. Past rows and bookings already in the calendar are skipped, so a file can be imported again after fixing a few rows.</p>
      <ol class="import-steps">
        <li>Download the salon's template: its services, team and branches are in the dropdowns. Send it to the salon, or copy their own sheet into it.</li>
        <li>Choose the filled-in file (.xlsx, or CSV UTF-8) and check it: every row is tried, nothing is saved.</li>
        <li>Fix what the check found, or leave those rows out, then import.</li>
      </ol>
      <div class="row"><button class="secondary" type="button" id="import-template">Download template</button></div>
      <label class="import-file">File <input type="file" id="import-file" accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"></label>
      <p class="error" id="import-error" role="alert" hidden></p>
      <div class="actions"><button type="button" id="import-check" disabled>Check file</button></div>
      <div id="import-result" hidden>
        <p id="import-summary"></p>
        <div class="scroll">
          <table class="import-rows">
            <thead><tr><th>Row</th><th>Result</th><th>When</th><th>Customer</th><th>Services</th><th>Professional</th><th>Details</th></tr></thead>
            <tbody id="import-rows"></tbody>
          </table>
        </div>
        <div class="pager" id="import-pager" hidden></div>
        <label class="choice" id="import-override-row"><input type="checkbox" id="import-override"> Book the clashing rows anyway, over the clash (as staff may)</label>
        <div class="actions"><button type="button" id="import-commit">Import</button></div>
        <p class="hint" id="import-commit-hint">Rows marked Problem or Already there are left out.</p>
      </div>
    </div>
   </div>

   <div class="page" data-page="salons" hidden>
    <div class="head"><h1>Salons</h1></div>
    <div class="card list">
      <form class="filters" id="filters" role="search" aria-label="Find a salon">
        <div class="fields">
          <div class="search">
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></svg>
            <input type="search" id="filter-search" placeholder="Search by name or subdomain" aria-label="Search by name or subdomain" autocomplete="off" spellcheck="false">
          </div>
          <select id="filter-setup" aria-label="Setup">
            <option value="">Any setup</option>
            <option value="in_progress">Setup in progress</option>
            <option value="finished">Setup finished</option>
            <option value="hidden">Setup hidden by owner</option>
          </select>
          <select id="filter-plan" aria-label="Plan paid for"><option value="">Any plan</option></select>
        </div>
        <div class="chips" id="filter-state" role="group" aria-label="Status"></div>
        <div class="found"><p id="filter-found" role="status"></p><button class="link" type="button" id="filter-clear" hidden>Clear filters</button></div>
      </form>
      <p class="error" id="tenants-error" role="alert" hidden></p>
      <table class="salons">
        <thead><tr><th>Salon</th><th>Subscription</th><th>Setup</th><th>Texts this month</th><th>Created</th><th></th></tr></thead>
        <tbody id="tenants"></tbody>
      </table>
      <div class="empty" id="tenants-empty" hidden><p id="tenants-empty-text"></p></div>
      <div class="pager" id="tenants-pager" hidden></div>
    </div>
   </div>
  </section>
</main>
<script nonce="${nonce}">
"use strict";
const CONFIG = ${scriptJson(config)};
const $ = (id) => document.getElementById(id);
// The anti-CSRF header on every call; a content type only with a body (an empty JSON body is refused).
const CSRF = { "x-requested-with": "booking-cms" };
const SETUP = { in_progress: "In progress", hidden: "Hidden by owner", finished: "Finished" };
// R480: subscription statuses and plans, as the admin reads them
const STATUS = { free: "Free", trial: "Trial", active: "Active", past_due: "Payment due", lapsed: "Booking paused" };
// R550: the plans as last loaded (they name themselves), and the salons (to count who pays for each)
let plans = [];
let tenantsSeen = [];
let contactsSeen = [];
// Long lists are paged rather than scrolled.
const PAGE_SIZE = 20;
const pages = { tenants: 1, contacts: 1, import: 1 };
// R430: what the salon list is narrowed to, and the salon whose actions are open
const NO_FILTER = { search: "", state: "", setup: "", planId: "" };
let filter = { ...NO_FILTER };
let managed = null;
${tenantFilterScript}
${suggestSubdomainScript}
const PAGES = ["salons", "new-salon", "contacts", "plans", "import", "security"];

async function api(path, options) {
  const headers = options && options.body !== undefined ? { ...CSRF, "content-type": "application/json" } : CSRF;
  const response = await fetch("/admin/api/" + path, { credentials: "same-origin", ...options, headers });
  const body = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) {
    const message = body && (Array.isArray(body.message) ? body.message.join(", ") : body.message);
    const error = new Error(response.status === 429 ? "Too many attempts. Try again later." : message || "Something went wrong (" + response.status + ")");
    error.status = response.status;
    throw error;
  }
  return body;
}

/** 3 Jan 2027: the same for every admin, whatever order their browser writes dates in. */
function day(iso) {
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

function siteUrl(subdomain) {
  return CONFIG.siteBaseDomain ? CONFIG.siteProtocol + "://" + subdomain + "." + CONFIG.siteBaseDomain : null;
}

function show(error, message) {
  error.textContent = message || "";
  error.hidden = !message;
}

// One section at a time, picked by the address's #fragment, so a reload stays put.
function showPage() {
  const wanted = location.hash.slice(1);
  // The import page is for one salon, chosen on the salons page; a reload goes back there.
  const page = PAGES.includes(wanted) && (wanted !== "import" || importTenant) ? wanted : "salons";
  for (const section of document.querySelectorAll("[data-page]")) section.hidden = section.dataset.page !== page;
  for (const tab of document.querySelectorAll("[data-tab]")) {
    // Importing is something done to a salon, so it stays under Salons.
    if (tab.dataset.tab === (page === "import" ? "salons" : page)) tab.setAttribute("aria-current", "page"); else tab.removeAttribute("aria-current");
  }
}
window.addEventListener("hashchange", showPage);

/** The rows of \`items\` on page \`key\`, with the pager under the table showing where they are. */
function paged(key, items, pagerId, noun, rerender) {
  const count = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
  pages[key] = Math.min(Math.max(1, pages[key]), count);
  const pager = $(pagerId);
  pager.hidden = items.length <= PAGE_SIZE;
  const button = (label, page) => {
    const b = document.createElement("button");
    b.type = "button"; b.className = "secondary small"; b.textContent = label;
    b.disabled = page < 1 || page > count;
    b.addEventListener("click", () => { pages[key] = page; rerender(); pager.scrollIntoView({ block: "nearest" }); });
    return b;
  };
  const where = document.createElement("span");
  where.textContent = "Page " + pages[key] + " of " + count + " · " + items.length + " " + noun;
  pager.replaceChildren(button("Previous", pages[key] - 1), where, button("Next", pages[key] + 1));
  return items.slice((pages[key] - 1) * PAGE_SIZE, pages[key] * PAGE_SIZE);
}

function planLabel(id) {
  const plan = plans.find((candidate) => candidate.id === id);
  return plan ? plan.name : id;
}

function signedIn(session) {
  $("login").hidden = true;
  $("mfa").hidden = true;
  $("recovery").hidden = true;
  $("welcome").hidden = true;
  $("app").hidden = false;
  $("side").hidden = false;
  document.body.className = "in";
  showPage();
  $("who").textContent = session.email;
  loadTenants();
  loadPlans();
  loadContacts();
  loadSecurity();
}

function signedOut() {
  $("mfa").hidden = true;
  $("recovery").hidden = true;
  $("mfa-qr").removeAttribute("src");
  $("recovery-codes").textContent = "";
  $("security-codes-list").textContent = "";
  $("security-codes").hidden = true;
  $("notice").hidden = true;
  $("app").hidden = true;
  $("side").hidden = true;
  document.body.className = "";
  $("welcome").hidden = false;
  $("login").hidden = false;
  $("login-email").focus();
}

async function loadTenants() {
  show($("tenants-error"));
  try {
    tenantsSeen = await api("tenants");
    // Only the counts: a plan edit in progress must survive a salon list reload.
    for (const td of document.querySelectorAll("[data-paying]")) td.textContent = String(payingOn(td.dataset.paying));
    renderTenants();
  } catch (error) {
    if (error.status === 401) { signedOut(); return; }
    show($("tenants-error"), error.message);
  }
}

// The plans to filter by, rebuilt only when they change so an open menu isn't disturbed.
function renderPlanFilter() {
  const select = $("filter-plan");
  const options = [["", "Any plan"], ...plans.map((plan) => [plan.id, "On " + plan.name])];
  const key = JSON.stringify(options);
  if (select.dataset.key === key) return;
  select.dataset.key = key;
  select.replaceChildren(...options.map(([value, text]) => new Option(text, value)));
  if (!options.some(([value]) => value === filter.planId)) filter.planId = "";
  select.value = filter.planId;
}

// Each status with how many salons it would show, given the search and the other filters.
function renderStateFilter() {
  const others = tenantsSeen.filter((tenant) => matchesTenantFilter(tenant, { ...filter, state: "" }));
  const focused = document.activeElement && document.activeElement.dataset.state;
  const chips = [["", "All"], ...Object.entries(STATUS), ["deleted", "Deleted"]].map(([state, label]) => {
    const chip = document.createElement("button");
    chip.type = "button"; chip.textContent = label; chip.dataset.state = state;
    chip.setAttribute("aria-pressed", String(filter.state === state));
    const count = document.createElement("span");
    count.textContent = String(state ? others.filter((tenant) => tenantState(tenant) === state).length : others.length);
    chip.appendChild(count);
    chip.addEventListener("click", () => setFilter({ state }));
    return chip;
  });
  $("filter-state").replaceChildren(...chips);
  if (focused !== undefined) { const chip = chips.find((c) => c.dataset.state === focused); if (chip) chip.focus(); }
}

function setFilter(change) {
  filter = { ...filter, ...change };
  pages.tenants = 1;
  managed = null;
  renderTenants();
}
$("filters").addEventListener("submit", (event) => event.preventDefault());
$("filter-search").addEventListener("input", () => setFilter({ search: $("filter-search").value }));
$("filter-setup").addEventListener("change", () => setFilter({ setup: $("filter-setup").value }));
$("filter-plan").addEventListener("change", () => setFilter({ planId: $("filter-plan").value }));
$("filter-clear").addEventListener("click", () => {
  $("filter-search").value = ""; $("filter-setup").value = ""; $("filter-plan").value = "";
  setFilter(NO_FILTER);
  $("filter-search").focus();
});

function renderTenants() {
  renderPlanFilter();
  renderStateFilter();
  const total = tenantsSeen.length;
  const tenants = tenantsSeen.filter((tenant) => matchesTenantFilter(tenant, filter));
  const narrowed = Boolean(filter.search.trim() || filter.state || filter.setup || filter.planId);
  $("filter-clear").hidden = !narrowed;
  $("filter-found").textContent = narrowed ? tenants.length + " of " + total + " salons" : total + (total === 1 ? " salon" : " salons") + ", newest first";
  $("tenants").replaceChildren(...paged("tenants", tenants, "tenants-pager", tenants.length === 1 ? "salon" : "salons", renderTenants).flatMap(tenantRows));
  document.querySelector(".salons").hidden = tenants.length === 0;
  $("tenants-empty").hidden = tenants.length > 0;
  $("tenants-empty-text").textContent = total ? "No salon matches these filters." : "No salons yet. Create the first one under New salon.";
}

/** A salon's row, and under it the row its Manage button opens. */
function tenantRows(tenant) {
  const row = document.createElement("tr");
  if (tenant.deletion) row.className = "deleted";
  const cell = (className, text, label) => {
    const td = document.createElement("td");
    td.className = className; td.textContent = text;
    if (label) td.dataset.label = label;
    row.appendChild(td);
    return td;
  };
  const name = cell("name", tenant.name);
  const site = document.createElement("small");
  const url = siteUrl(tenant.subdomain);
  if (url) {
    const link = document.createElement("a");
    link.href = url; link.target = "_blank"; link.rel = "noopener noreferrer"; link.textContent = url.replace(/^https?:\\/\\//, "");
    site.appendChild(link);
  } else {
    site.textContent = tenant.subdomain;
  }
  name.appendChild(site);
  // R730
  if (tenant.selfRegistration) {
    const own = document.createElement("small");
    const { phone, termsVersion } = tenant.selfRegistration;
    own.textContent = ["Registered itself", phone, termsVersion && "accepted terms of " + termsVersion].filter(Boolean).join(" · ");
    name.appendChild(own);
  }
  row.appendChild(statusCell(tenant));
  const setup = document.createElement("span");
  setup.className = "pill " + tenant.setup;
  setup.textContent = SETUP[tenant.setup] || tenant.setup;
  cell("setup", "").appendChild(setup);
  // R500: what the salon's texts cost the platform
  cell("num", String(tenant.subscription.smsThisMonth), "Texts this month:");
  cell("date", day(tenant.createdAt), "Created");

  const panel = document.createElement("tr");
  panel.className = "manage";
  panel.id = "manage-" + tenant.id;
  const toggle = document.createElement("button");
  toggle.type = "button"; toggle.className = "secondary small"; toggle.id = "toggle-" + tenant.id;
  toggle.setAttribute("aria-controls", panel.id);
  toggle.setAttribute("aria-label", "Manage " + tenant.name);
  cell("do", "").appendChild(toggle);
  const open = managed === tenant.id;
  toggle.textContent = open ? "Close" : "Manage";
  toggle.setAttribute("aria-expanded", String(open));
  row.classList.toggle("open", open);
  panel.hidden = !open;
  if (open) panel.appendChild(managePanel(tenant));
  toggle.addEventListener("click", () => {
    managed = open ? null : tenant.id;
    renderTenants();
    $(toggle.id).focus();
  });
  return [row, panel];
}

/** R480/R660: where the salon stands — its subscription, or that it was deleted. */
function statusCell(tenant) {
  const td = document.createElement("td");
  const sub = tenant.subscription;
  const state = tenantState(tenant);
  const pill = document.createElement("span");
  pill.className = "pill " + state;
  pill.textContent = state === "deleted" ? "Deleted" : STATUS[state] || state;
  const detail = document.createElement("small");
  const until = day(sub.accessUntil);
  detail.textContent = tenant.deletion ? "Erased for good on " + day(tenant.deletion.eraseAt)
    : sub.status === "free" ? "Never charged"
    : sub.status === "trial" ? "Until " + until
    : !sub.paidThrough ? "Trial ended " + until
    : planLabel(sub.planId) + (sub.cancelAtPeriodEnd ? " · cancelled, ends " : " · paid until ") + until;
  td.append(pill, detail);
  return td;
}

/** Everything that can be done to one salon; an error shows here, next to what was pressed. */
function managePanel(tenant) {
  const td = document.createElement("td");
  td.colSpan = 6;
  const grid = document.createElement("div");
  grid.className = "manage-grid";
  const error = document.createElement("p");
  error.className = "error"; error.setAttribute("role", "alert"); error.hidden = true;
  const fail = (message) => show(error, message);
  const group = (title, content) => {
    const box = document.createElement("div");
    const heading = document.createElement("h3");
    heading.textContent = title;
    box.append(heading, content);
    grid.appendChild(box);
  };
  if (tenant.deletion) {
    // R660: a deleted salon takes nothing but a restore.
    group("Restore", deletionControls(tenant, fail));
  } else {
    grid.classList.add("four");
    group("Subscription", subscriptionControls(tenant, fail));
    group("Owner's sign-in", ownerControls(tenant));
    const bring = document.createElement("div");
    bring.className = "small";
    const button = document.createElement("button");
    button.type = "button"; button.className = "secondary"; button.textContent = "Import bookings";
    button.addEventListener("click", () => openImport(tenant));
    const zone = document.createElement("small");
    zone.textContent = "From a spreadsheet. The salon's time zone is " + tenant.timezone + ".";
    bring.append(button, zone);
    group("Bookings", bring);
    group("Delete", deletionControls(tenant, fail));
  }
  td.append(grid, error);
  return td;
}

/** After a change: the fresh list, with the keyboard back on the salon it was made to. */
async function tenantChanged(tenant) {
  await loadTenants();
  const toggle = $("toggle-" + tenant.id);
  if (toggle) toggle.focus();
}

// R660: a deleted salon says until when it can be restored; a live one can be deleted by typing its subdomain.
function deletionControls(tenant, fail) {
  const box = document.createElement("div");
  box.className = "small";
  const note = document.createElement("small");
  const row = document.createElement("div");
  row.className = "row wrap";
  if (tenant.deletion) {
    const by = tenant.deletion.requestedBy === "admin" ? "the admin" : "the owner";
    note.textContent = "Deleted by " + by + " on " + day(tenant.deletion.requestedAt)
      + ". Offline; erased for good on " + day(tenant.deletion.eraseAt) + " unless restored.";
    const restore = document.createElement("button");
    restore.type = "button"; restore.className = "secondary"; restore.textContent = "Restore";
    let confirming = false;
    restore.addEventListener("click", async () => {
      if (!confirming) {
        confirming = true;
        restore.textContent = "Confirm: bring it back online";
        note.textContent += " Logins work again; the owner adds a card again, since it was removed.";
        return;
      }
      restore.disabled = true;
      try {
        await api("tenants/" + encodeURIComponent(tenant.id) + "/restore", { method: "POST" });
        tenantChanged(tenant);
      } catch (error) {
        if (error.status === 401) { signedOut(); return; }
        restore.disabled = false;
        fail(error.message);
      }
    });
    row.appendChild(restore);
    box.append(row, note);
    return box;
  }
  const open = document.createElement("button");
  open.type = "button"; open.className = "danger"; open.textContent = "Delete salon";
  const typed = document.createElement("input");
  typed.placeholder = tenant.subdomain; typed.autocomplete = "off"; typed.spellcheck = false; typed.hidden = true;
  typed.setAttribute("aria-label", "Type " + tenant.subdomain + " to confirm");
  const confirm = document.createElement("button");
  confirm.type = "button"; confirm.className = "danger armed"; confirm.textContent = "Delete"; confirm.hidden = true; confirm.disabled = true;
  note.hidden = true;
  open.addEventListener("click", () => {
    open.hidden = true; typed.hidden = false; confirm.hidden = false; note.hidden = false;
    note.textContent = "Type " + tenant.subdomain + " to confirm. The booking site goes offline and every login stops working at once; the card is removed. Erased for good after 30 days unless restored.";
    typed.focus();
  });
  typed.addEventListener("input", () => { confirm.disabled = typed.value.trim().toLowerCase() !== tenant.subdomain; });
  confirm.addEventListener("click", async () => {
    confirm.disabled = true;
    try {
      await api("tenants/" + encodeURIComponent(tenant.id) + "/delete", { method: "POST", body: JSON.stringify({ subdomain: typed.value }) });
      tenantChanged(tenant);
    } catch (error) {
      if (error.status === 401) { signedOut(); return; }
      confirm.disabled = false;
      fail(error.message);
    }
  });
  row.append(open, typed, confirm);
  box.append(row, note);
  return box;
}

// R430/R480: free use, free time and the subscription itself.
function subscriptionControls(tenant, fail) {
  const sub = tenant.subscription;
  const until = day(sub.accessUntil);
  const actions = document.createElement("div");
  actions.className = "row wrap small";
  // confirmLabel: a second click is needed, the first only asks (as for the owner's password link).
  const button = (label, body, confirmLabel) => {
    const b = document.createElement("button");
    b.type = "button"; b.className = "secondary"; b.textContent = label;
    let confirming = false;
    b.addEventListener("click", async () => {
      if (confirmLabel && !confirming) {
        confirming = true;
        b.textContent = confirmLabel;
        return;
      }
      b.disabled = true;
      try {
        await api("tenants/" + encodeURIComponent(tenant.id) + "/subscription", { method: "POST", body: JSON.stringify(body) });
        tenantChanged(tenant);
      } catch (error) {
        if (error.status === 401) { signedOut(); return; }
        b.disabled = false;
        confirming = false;
        b.textContent = label;
        fail(error.message);
      }
    });
    actions.appendChild(b);
  };
  button(sub.free ? "End free use" : "Make free", { free: !sub.free });
  // R480: free time, added to the trial or to the paid months, whichever ends the access
  if (!sub.free) {
    button("+2 weeks free", { freePeriod: "2_weeks" });
    button("+1 month free", { freePeriod: "1_month" });
    button("+2 months free", { freePeriod: "2_months" });
  }
  if (sub.status === "trial") button("End trial now", { endTrial: true });
  // R470: cancelling as the owner would — no renewal; it ends with the paid month, and can be undone until then
  if (sub.status === "active") {
    if (sub.cancelAtPeriodEnd) button("Resume subscription", { cancelAtPeriodEnd: false });
    else button("Cancel subscription", { cancelAtPeriodEnd: true }, "Confirm: cancel, ends " + until);
  }
  return actions;
}

// R650: a salon's upcoming bookings from a spreadsheet — its template, a check that saves nothing, then the import
let importTenant = null;
let importFile = null;
let importResult = null;
const OUTCOME = { ready: "Ready", imported: "Imported", duplicate: "Already there", clash: "Clash", error: "Problem" };
// Problems first, so they're what the admin sees; each group in the file's order.
const OUTCOME_ORDER = { error: 0, clash: 1, duplicate: 2, ready: 3, imported: 3 };
// The request body's limit is 1 MiB, and base64 adds a third.
const MAX_IMPORT_BYTES = 700 * 1024;

function openImport(tenant) {
  importTenant = tenant;
  importFile = null;
  importResult = null;
  $("import-title").textContent = "Import bookings · " + tenant.name;
  $("import-file").value = "";
  $("import-override").checked = false;
  show($("import-error"));
  renderImport();
  location.hash = "#import";
  showPage();
}

function renderImport() {
  $("import-check").disabled = !importFile;
  const result = importResult;
  $("import-result").hidden = !result;
  if (!result) return;
  const counts = result.counts;
  const parts = [result.committed ? counts.imported + " imported" : counts.ready + " ready"];
  if (counts.clash) parts.push(counts.clash + (result.committed ? " not imported: clash" : " with a clash"));
  if (counts.duplicate) parts.push(counts.duplicate + " already in the calendar");
  if (counts.error) parts.push(counts.error + (counts.error === 1 ? " problem" : " problems"));
  $("import-summary").textContent = (result.committed ? "Done: " : "Checked " + result.rows.length + " rows: ") + parts.join(" · ") + ".";
  const importable = counts.ready + ($("import-override").checked ? counts.clash : 0);
  $("import-override-row").hidden = result.committed || counts.clash === 0;
  $("import-commit").hidden = result.committed;
  $("import-commit-hint").hidden = result.committed;
  $("import-commit").disabled = importable === 0;
  $("import-commit").textContent = "Import " + importable + (importable === 1 ? " booking" : " bookings");
  const rows = result.rows.slice().sort((a, b) => OUTCOME_ORDER[a.outcome] - OUTCOME_ORDER[b.outcome] || a.row - b.row);
  $("import-rows").replaceChildren(...paged("import", rows, "import-pager", "rows", renderImport).map((item) => {
    const row = document.createElement("tr");
    const cell = (text) => { const td = document.createElement("td"); td.textContent = text; row.appendChild(td); return td; };
    cell(String(item.row));
    const pill = document.createElement("span");
    pill.className = "pill " + item.outcome;
    pill.textContent = OUTCOME[item.outcome] || item.outcome;
    cell("").appendChild(pill);
    cell([item.date, item.time].filter(Boolean).join(" "));
    cell(item.customer);
    cell(item.services.join(", "));
    cell(item.professional || "Whoever is free");
    cell(item.message || "").className = "msg";
    return row;
  }));
}

async function runImport(commit) {
  const button = commit ? $("import-commit") : $("import-check");
  button.disabled = true;
  show($("import-error"));
  try {
    importResult = await api("tenants/" + encodeURIComponent(importTenant.id) + "/import", {
      method: "POST",
      // The check never books over a clash, so every clash is shown; the choice applies to the import.
      body: JSON.stringify({ fileName: importFile.name, data: importFile.data, commit, bookOverClashes: commit && $("import-override").checked }),
    });
    pages.import = 1;
  } catch (error) {
    if (error.status === 401) { signedOut(); return; }
    show($("import-error"), error.message);
  } finally {
    button.disabled = false;
    renderImport();
  }
}

$("import-file").addEventListener("change", () => {
  importFile = null;
  importResult = null;
  show($("import-error"));
  renderImport();
  const file = $("import-file").files[0];
  if (!file) return;
  if (file.size > MAX_IMPORT_BYTES) { show($("import-error"), "The file is bigger than 700 KB. Split it into smaller files."); return; }
  const reader = new FileReader();
  reader.onload = () => {
    const url = String(reader.result);
    importFile = { name: file.name, data: url.slice(url.indexOf(",") + 1) };
    renderImport();
  };
  reader.onerror = () => show($("import-error"), "The file couldn't be read.");
  reader.readAsDataURL(file);
});
$("import-check").addEventListener("click", () => runImport(false));
$("import-commit").addEventListener("click", () => runImport(true));
$("import-override").addEventListener("change", renderImport);
$("import-back").addEventListener("click", () => { location.hash = "#salons"; });
$("import-template").addEventListener("click", async () => {
  const button = $("import-template");
  button.disabled = true;
  show($("import-error"));
  try {
    const response = await fetch("/admin/api/tenants/" + encodeURIComponent(importTenant.id) + "/import-template", { credentials: "same-origin", headers: CSRF });
    if (response.status === 401) { signedOut(); return; }
    if (!response.ok) throw new Error("The template couldn't be made (" + response.status + ").");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(await response.blob());
    link.download = "bookings-" + importTenant.subdomain + ".xlsx";
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 10000);
  } catch (error) {
    show($("import-error"), error.message);
  } finally {
    button.disabled = false;
  }
});

// R430: a fresh set-password link for the owner. Two clicks, since it emails them.
function ownerControls(tenant) {
  const box = document.createElement("div");
  box.className = "small";
  const send = document.createElement("button");
  send.type = "button"; send.className = "secondary"; send.textContent = "Email password link";
  const note = document.createElement("small");
  note.hidden = true;
  const say = (text, bad) => { note.textContent = text; note.hidden = !text; note.className = bad ? "bad" : ""; };
  let confirming = false;
  send.addEventListener("click", async () => {
    if (!confirming) {
      confirming = true;
      send.textContent = "Confirm: email the owner";
      say(CONFIG.mailConfigured
        ? "Replaces any earlier link. Their current password keeps working until they use it."
        : "Email isn't set up on this server: you'll get the link to send yourself.");
      return;
    }
    send.disabled = true;
    try {
      const link = await api("tenants/" + encodeURIComponent(tenant.id) + "/owner-link", { method: "POST" });
      say(linkNote(link), !link.emailed);
    } catch (error) {
      if (error.status === 401) { signedOut(); return; }
      say(error.message, true);
    } finally {
      confirming = false;
      send.disabled = false;
      send.textContent = "Email password link";
    }
  });
  box.append(send, note);
  return box;
}

/** What happened to a set-password link: emailed, or the link itself to pass on. */
function linkNote(link) {
  const until = day(link.expiresAt);
  return link.emailed
    ? "Emailed to " + link.email + ". The link works once, until " + until + "."
    : "Couldn't email " + link.email + ". Send them this link yourself (works once, until " + until + "): " + link.url;
}

// R580: requests from the marketing site's contact page
async function loadContacts() {
  show($("contacts-error"));
  try {
    contactsSeen = await api("contact-requests");
    renderContacts();
  } catch (error) {
    if (error.status === 401) { signedOut(); return; }
    show($("contacts-error"), error.message);
  }
}

function renderContacts() {
  const requests = contactsSeen;
  $("contacts").replaceChildren(...paged("contacts", requests, "contacts-pager", requests.length === 1 ? "request" : "requests", renderContacts).map(contactRow));
  $("contacts-empty").hidden = requests.length > 0;
  const open = requests.filter((request) => !request.handledAt).length;
  $("contacts-hint").textContent = "Businesses asking to get started, from the marketing site's contact page. Newest first" + (requests.length ? " · " + open + " open." : ".");
  $("contacts-count").textContent = String(open);
  $("contacts-count").hidden = open === 0;
}

function contactRow(request) {
  const row = document.createElement("tr");
  if (request.handledAt) row.className = "handled";
  const cell = (text) => { const td = document.createElement("td"); td.textContent = text; row.appendChild(td); return td; };
  const link = (href, text) => { const a = document.createElement("a"); a.href = href; a.textContent = text; return a; };
  const received = cell(new Date(request.createdAt).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }));
  // R690: older requests: sending the form accepted the Terms of Service and the DPA of this version
  if (request.termsVersion) {
    const terms = document.createElement("small");
    terms.textContent = "Accepted terms of " + request.termsVersion;
    received.appendChild(terms);
  }
  cell(request.name);
  cell(request.business || "");
  const contact = cell("");
  contact.className = "reach";
  if (request.phone) contact.appendChild(link("tel:" + request.phone.replace(/[^0-9+]/g, ""), request.phone));
  if (request.email) contact.appendChild(link("mailto:" + request.email, request.email));
  cell(request.message || "").className = "msg";
  cell(request.locale);
  const toggle = document.createElement("button");
  toggle.type = "button"; toggle.className = "secondary small";
  toggle.textContent = request.handledAt ? "Reopen" : "Mark handled";
  toggle.addEventListener("click", async () => {
    toggle.disabled = true;
    try {
      const updated = await api("contact-requests/" + encodeURIComponent(request.id), { method: "POST", body: JSON.stringify({ handled: !request.handledAt }) });
      row.replaceWith(contactRow(updated));
      loadContacts();
    } catch (error) {
      toggle.disabled = false;
      if (error.status === 401) { signedOut(); return; }
      show($("contacts-error"), error.message);
    }
  });
  const actions = document.createElement("div");
  actions.className = "do";
  // Once handled there is nothing left to create; reopening the request brings the button back.
  if (!request.handledAt) {
    const create = document.createElement("button");
    create.type = "button"; create.className = "small"; create.textContent = "Create salon";
    create.setAttribute("aria-label", "Create salon for " + (request.business || request.name));
    create.addEventListener("click", () => createFrom(request));
    actions.appendChild(create);
  }
  actions.appendChild(toggle);
  cell("").appendChild(actions);
  return row;
}

// R580: a salon made from a contact request: the form filled in with what it says, and the request handled once it's created.
let sourceRequest = null;
function createFrom(request) {
  resetCreateForm();
  sourceRequest = request;
  $("f-name").value = request.business || "";
  $("f-email").value = request.email || "";
  $("f-subdomain").value = suggestSubdomain(request.business || "");
  preview();
  $("source-title").textContent = "From " + request.name + "'s request";
  $("source-details").textContent = [request.phone, "sent " + day(request.createdAt), "language: " + request.locale].filter(Boolean).join(" · ");
  $("source-message").textContent = request.message || "";
  $("source-message").hidden = !request.message;
  $("source").hidden = false;
  location.hash = "#new-salon";
  showPage();
  window.scrollTo(0, 0);
  // The one field that is a guess, and can't be changed by the owner later; without the business's name, that comes first.
  $(request.business ? "f-subdomain" : "f-name").focus();
}
$("source-clear").addEventListener("click", () => { resetCreateForm(); $("f-name").focus(); });

// R550: the plans, edited in place
async function loadPlans() {
  show($("plans-error"));
  try {
    plans = await api("plans");
    renderPlans();
    // The salons name their plans; those names have just arrived.
    if (tenantsSeen.length) renderTenants();
  } catch (error) {
    if (error.status === 401) { signedOut(); return; }
    show($("plans-error"), error.message);
  }
}

function payingOn(id) {
  return tenantsSeen.filter((t) => !t.subscription.free && t.subscription.paidThrough && t.subscription.planId === id).length;
}

function renderPlans() {
  $("plans").replaceChildren(...plans.map(planRow));
}

function planRow(plan) {
  const row = document.createElement("tr");
  const cell = () => { const td = document.createElement("td"); row.appendChild(td); return td; };
  const field = (parent, type, value, label) => {
    const el = document.createElement("input");
    el.type = type; el.setAttribute("aria-label", label + " · " + plan.name);
    if (type === "checkbox") el.checked = value; else el.value = value;
    parent.appendChild(el);
    return el;
  };
  const input = (type, value, label) => field(cell(), type, value, label);
  const i18n = plan.nameI18n || {};
  const names = document.createElement("div");
  names.className = "names";
  cell().appendChild(names);
  const name = field(names, "text", plan.name, "Name in English");
  name.maxLength = 60; name.placeholder = "English";
  const nameKa = field(names, "text", i18n.ka || "", "Name in Georgian");
  nameKa.maxLength = 60; nameKa.placeholder = "Georgian (optional)"; nameKa.lang = "ka";
  const nameRu = field(names, "text", i18n.ru || "", "Name in Russian");
  nameRu.maxLength = 60; nameRu.placeholder = "Russian (optional)"; nameRu.lang = "ru";
  const price = input("text", plan.price, "Price");
  price.inputMode = "decimal";
  const locations = input("number", plan.maxLocations === null ? "" : String(plan.maxLocations), "Locations");
  locations.min = "1"; locations.step = "1"; locations.placeholder = "No limit";
  const priority = input("checkbox", plan.prioritySupport, "Priority support");
  const offered = input("checkbox", plan.offered, "Offered");
  const paying = cell();
  paying.dataset.paying = plan.id;
  paying.textContent = String(payingOn(plan.id));
  const actions = cell();
  actions.className = "actions-cell";
  const save = document.createElement("button");
  save.type = "button"; save.className = "secondary small"; save.textContent = "Save";
  const remove = document.createElement("button");
  remove.type = "button"; remove.className = "danger small"; remove.textContent = "Delete";
  const note = document.createElement("small");
  note.className = "note"; note.hidden = true;
  actions.append(save, remove, note);
  const say = (text, kind) => { note.textContent = text || ""; note.hidden = !text; note.className = "note" + (kind ? " " + kind : ""); };

  let confirming = false;
  let confirmingDelete = false;
  const disarmDelete = () => { confirmingDelete = false; remove.textContent = "Delete"; remove.classList.remove("armed"); };
  const changes = () => {
    const body = {};
    if (name.value.trim() !== plan.name) body.name = name.value.trim();
    const translations = {};
    if (nameKa.value.trim()) translations.ka = nameKa.value.trim();
    if (nameRu.value.trim()) translations.ru = nameRu.value.trim();
    if ((translations.ka || "") !== (i18n.ka || "") || (translations.ru || "") !== (i18n.ru || "")) {
      body.nameI18n = Object.keys(translations).length ? translations : null;
    }
    if (Number(price.value) !== Number(plan.price) || price.value.trim() === "") body.price = price.value.trim();
    const max = locations.value.trim() === "" ? null : Number(locations.value);
    if (max !== plan.maxLocations) body.maxLocations = max;
    if (priority.checked !== plan.prioritySupport) body.prioritySupport = priority.checked;
    if (offered.checked !== plan.offered) body.offered = offered.checked;
    return body;
  };
  // An edit after a "confirm" prompt asks again.
  for (const el of [name, nameKa, nameRu, price, locations, priority, offered]) {
    el.addEventListener("input", () => { confirming = false; save.textContent = "Save"; disarmDelete(); say(""); });
  }

  save.addEventListener("click", async () => {
    disarmDelete();
    const body = changes();
    if (Object.keys(body).length === 0) { say("Nothing changed."); return; }
    if (body.price !== undefined && !confirming) {
      const paying = payingOn(plan.id);
      confirming = true;
      save.textContent = "Confirm";
      say(paying + " paying salon" + (paying === 1 ? "" : "s") + " on this plan will be charged " + body.price + " ₾ from their next renewal. Click Confirm to save.", "warn");
      return;
    }
    save.disabled = true;
    try {
      const updated = await api("plans/" + encodeURIComponent(plan.id), { method: "POST", body: JSON.stringify(body) });
      plans = plans.map((p) => (p.id === updated.id ? updated : p));
      const fresh = planRow(updated);
      row.replaceWith(fresh);
      const freshNote = fresh.querySelector(".note");
      freshNote.textContent = "Saved."; freshNote.hidden = false;
      renderTenants();
    } catch (error) {
      if (error.status === 401) { signedOut(); return; }
      save.disabled = false;
      confirming = false;
      save.textContent = "Save";
      say(error.message, "bad");
    }
  });

  // R550: two clicks, and the API refuses a plan any salon has used.
  remove.addEventListener("click", async () => {
    confirming = false; save.textContent = "Save";
    if (!confirmingDelete) {
      confirmingDelete = true;
      remove.textContent = "Confirm delete";
      remove.classList.add("armed");
      say("Deletes " + plan.name + " for good. Only possible if no salon has ever been on it or paid for it.", "warn");
      return;
    }
    remove.disabled = true;
    try {
      await api("plans/" + encodeURIComponent(plan.id), { method: "DELETE" });
      plans = plans.filter((p) => p.id !== plan.id);
      row.remove();
      renderTenants();
    } catch (error) {
      if (error.status === 401) { signedOut(); return; }
      remove.disabled = false;
      disarmDelete();
      say(error.message, "bad");
    }
  });
  return row;
}

// R550: a new plan, named in up to three languages; its id comes from the English name.
$("plan-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  show($("plan-form-error"));
  const translations = {};
  if ($("p-name-ka").value.trim()) translations.ka = $("p-name-ka").value.trim();
  if ($("p-name-ru").value.trim()) translations.ru = $("p-name-ru").value.trim();
  const locations = $("p-locations").value.trim();
  const request = {
    name: $("p-name").value.trim(),
    nameI18n: Object.keys(translations).length ? translations : null,
    price: $("p-price").value.trim(),
    maxLocations: locations === "" ? null : Number(locations),
    prioritySupport: $("p-priority").checked,
    offered: $("p-offered").checked,
  };
  if (!request.name) { show($("plan-form-error"), "Give the plan a name in English."); return; }
  if (!request.price) { show($("plan-form-error"), "Give the plan a monthly price."); return; }
  $("plan-form-submit").disabled = true;
  try {
    const created = await api("plans", { method: "POST", body: JSON.stringify(request) });
    plans = [...plans, created];
    const fresh = planRow(created);
    $("plans").appendChild(fresh);
    const freshNote = fresh.querySelector(".note");
    freshNote.textContent = "Added."; freshNote.hidden = false;
    $("plan-form").reset();
    renderTenants();
  } catch (error) {
    if (error.status === 401) { signedOut(); return; }
    show($("plan-form-error"), error.message);
  } finally {
    $("plan-form-submit").disabled = false;
  }
});

// A subdomain suggested from the salon's name; the field stays editable.
let subdomainEdited = false;
$("f-subdomain").addEventListener("input", () => { subdomainEdited = true; preview(); });
$("f-name").addEventListener("input", () => {
  if (subdomainEdited) return;
  $("f-subdomain").value = suggestSubdomain($("f-name").value);
  preview();
});
function preview() {
  const url = $("f-subdomain").value && siteUrl($("f-subdomain").value);
  $("f-subdomain-hint").textContent = url || "Lowercase letters, digits and hyphens";
}

// R430: an emailed link by default when mail works; otherwise a password set now.
function ownerAccess() {
  return $("f-access-link").checked ? "link" : "password";
}
function showOwnerAccess() {
  const link = ownerAccess() === "link";
  $("f-password-label").hidden = link;
  $("f-password").required = !link;
  $("f-link-hint").textContent = !link ? ""
    : CONFIG.mailConfigured ? "They get an email in Georgian and English with a link to set their password (works once, for 7 days) and where to sign in."
    : "Email isn't set up on this server, so the link will be shown here for you to send them yourself (works once, for 7 days).";
  $("f-link-hint").hidden = !link;
}
function resetOwnerAccess() {
  $(CONFIG.mailConfigured ? "f-access-link" : "f-access-password").checked = true;
  showOwnerAccess();
}
$("f-access-link").addEventListener("change", showOwnerAccess);
$("f-access-password").addEventListener("change", showOwnerAccess);
resetOwnerAccess();

function resetCreateForm() {
  sourceRequest = null;
  $("source").hidden = true;
  show($("create-error"));
  $("create-form").reset();
  resetOwnerAccess();
  $("f-timezone").value = "Asia/Tbilisi";
  subdomainEdited = false;
  preview();
}

$("generate").addEventListener("click", () => {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  $("f-password").value = Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join("");
});

$("login-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  show($("login-error"));
  $("login-submit").disabled = true;
  try {
    // R670: the password opens the second step, never a session by itself.
    const next = await api("login", { method: "POST", body: JSON.stringify({ email: $("login-email").value, password: $("login-password").value }) });
    $("login-password").value = "";
    showMfa(next);
  } catch (error) {
    show($("login-error"), error.message);
  } finally {
    $("login-submit").disabled = false;
  }
});

$("create-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  show($("create-error"));
  const byLink = ownerAccess() === "link";
  const request = {
    name: $("f-name").value,
    subdomain: $("f-subdomain").value.trim(),
    timezone: $("f-timezone").value.trim(),
    ownerEmail: $("f-email").value.trim(),
    ...(byLink ? { emailSetupLink: true } : { ownerPassword: $("f-password").value }),
  };
  const source = sourceRequest;
  $("create-submit").disabled = true;
  try {
    const created = await api("tenants", { method: "POST", body: JSON.stringify(request) });
    const link = created.setupLink;
    const lines = [
      "Salon: " + request.name.trim(),
      siteUrl(created.subdomain) ? "Booking site: " + siteUrl(created.subdomain) : null,
      CONFIG.cmsUrl ? "Sign in: " + CONFIG.cmsUrl : null,
      "Email: " + created.ownerEmail,
      link ? (link.url ? "Set your password: " + link.url : "Password: set it from the emailed link") : "Password: " + request.ownerPassword,
    ].filter(Boolean);
    $("created-hint").textContent = !link
      ? "Send this to the owner now. The password isn't shown again; they can change it with 'Forgot password' on the sign-in page."
      : link.emailed
        ? linkNote(link) + " The details below are for your records."
        : "The email couldn't be sent. Send this to the owner yourself; the link works once, until " + day(link.expiresAt) + ".";
    $("handoff").textContent = lines.join("\\n");
    $("created").hidden = false;
    resetCreateForm();
    loadTenants();
    if (source) requestDone(source);
    $("created").scrollIntoView({ block: "nearest" });
  } catch (error) {
    if (error.status === 401) { signedOut(); return; }
    show($("create-error"), error.message);
  } finally {
    $("create-submit").disabled = false;
  }
});

// R580: the salon exists by now, so a failure here only leaves the request open, and says so.
async function requestDone(request) {
  try {
    await api("contact-requests/" + encodeURIComponent(request.id), { method: "POST", body: JSON.stringify({ handled: true }) });
    loadContacts();
  } catch (error) {
    if (error.status === 401) { signedOut(); return; }
    showNotice("The salon was created, but " + request.name + "'s request couldn't be marked handled. Do it under Contact requests.");
  }
}

$("copy-handoff").addEventListener("click", async () => {
  try { await navigator.clipboard.writeText($("handoff").textContent); $("copy-handoff").textContent = "Copied"; } catch {}
});
$("close-created").addEventListener("click", () => {
  $("created").hidden = true;
  $("handoff").textContent = "";
  $("copy-handoff").textContent = "Copy";
});

// R670: the second step — set up on the first sign-in, a code from the app (or a recovery code) after that.
let pendingSession = null;
function showMfa(next) {
  const enroll = next.mfa === "enroll";
  $("login").hidden = true;
  $("mfa").hidden = false;
  $("mfa-enroll").hidden = !enroll;
  $("mfa-verify-hint").hidden = enroll;
  $("mfa-title").textContent = enroll ? "Set up two-step sign-in" : "Two-step sign-in";
  $("mfa-submit").textContent = enroll ? "Turn on and sign in" : "Sign in";
  $("mfa-code").inputMode = enroll ? "numeric" : "text";
  if (enroll) {
    $("mfa-qr").src = next.qrCode;
    $("mfa-secret").textContent = next.secret.replace(/(.{4})/g, "$1 ").trim();
  }
  $("mfa-code").value = "";
  show($("mfa-error"));
  $("mfa-code").focus();
}
function backToLogin(message) {
  $("mfa").hidden = true;
  $("mfa-qr").removeAttribute("src");
  $("login").hidden = false;
  show($("login-error"), message);
  $("login-password").focus();
}
$("mfa-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  show($("mfa-error"));
  $("mfa-submit").disabled = true;
  try {
    const result = await api("login/mfa", { method: "POST", body: JSON.stringify({ code: $("mfa-code").value }) });
    $("mfa-code").value = "";
    $("mfa-qr").removeAttribute("src");
    if (result.recoveryCodes) {
      pendingSession = result.session;
      $("mfa").hidden = true;
      $("recovery-codes").textContent = result.recoveryCodes.join("\\n");
      $("recovery").hidden = false;
      return;
    }
    signedIn(result.session);
    if (result.usedRecoveryCode) {
      showNotice("You signed in with a recovery code; it won't work again. Recovery codes left: " + result.recoveryCodesLeft + "."
        + (result.recoveryCodesLeft <= 3 ? " Make a new set under Security." : ""));
    }
  } catch (error) {
    // The challenge is over (too many wrong codes, or it expired): back to the password.
    if (error.status === 401 && /sign in again/i.test(error.message)) { backToLogin(error.message); return; }
    show($("mfa-error"), error.message);
    $("mfa-code").select();
  } finally {
    $("mfa-submit").disabled = false;
  }
});
$("mfa-back").addEventListener("click", () => backToLogin());
$("recovery-copy").addEventListener("click", async () => {
  try { await navigator.clipboard.writeText($("recovery-codes").textContent); $("recovery-copy").textContent = "Copied"; } catch {}
});
$("recovery-done").addEventListener("click", () => {
  $("recovery-codes").textContent = "";
  $("recovery-copy").textContent = "Copy";
  if (pendingSession) signedIn(pendingSession);
  pendingSession = null;
});

function showNotice(text) {
  $("notice-text").textContent = text;
  $("notice").hidden = false;
}
$("notice-close").addEventListener("click", () => { $("notice").hidden = true; });

async function loadSecurity() {
  try {
    const status = await api("mfa");
    $("security-status").textContent = "On since " + day(status.enrolledAt)
      + ". Signing in needs the password and a code from the authenticator app. Recovery codes left: " + status.recoveryCodesLeft + "."
      + (status.recoveryCodesLeft <= 3 ? " Make a new set below." : "");
  } catch (error) {
    if (error.status === 401) { signedOut(); return; }
    $("security-status").textContent = error.message;
  }
}
$("security-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  show($("security-error"));
  $("security-submit").disabled = true;
  try {
    const { recoveryCodes } = await api("mfa/recovery-codes", { method: "POST", body: JSON.stringify({ code: $("security-code").value }) });
    $("security-code").value = "";
    $("security-codes-list").textContent = recoveryCodes.join("\\n");
    $("security-codes").hidden = false;
    loadSecurity();
  } catch (error) {
    if (error.status === 401 && !/code/i.test(error.message)) { signedOut(); return; }
    show($("security-error"), error.message);
  } finally {
    $("security-submit").disabled = false;
  }
});
$("security-copy").addEventListener("click", async () => {
  try { await navigator.clipboard.writeText($("security-codes-list").textContent); $("security-copy").textContent = "Copied"; } catch {}
});

$("signout").addEventListener("click", async () => {
  try { await api("logout", { method: "POST" }); } catch {}
  $("handoff").textContent = "";
  $("created").hidden = true;
  resetCreateForm();
  signedOut();
});

api("session").then(signedIn, signedOut);
</script>
</body>
</html>`;
}
