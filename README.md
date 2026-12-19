# Tab Title Audit

Run a small title regression test against a local web app. Checks the final browser URL and exact rendered tab title after a direct load, clicking links by accessible name, or going Back. It waits for titles set asynchronously. Unlike checking the initial HTML, it catches titles that go stale during client-side navigation.

```json
{
  "base": "http://127.0.0.1:4173",
  "steps": [
    {"path": "/", "title": "Reader · Example"},
    {"path": "/encyclopedia", "link": "Encyclopedia", "title": "Moon atlas · Example"},
    {"path": "/", "back": true, "title": "Reader · Example"}
  ]
}
```

Run `node audit.mjs plan.json` with Node.js 20+ and a local Playwright installation. Use `TAB_TITLE_PLAYWRIGHT` to point to an existing Playwright `index.mjs` and `TAB_TITLE_CHANNEL=msedge` to use a local Edge installation. Without a channel it uses Playwright Chromium. Pass a trusted local fixture app, not a live service. Service workers are disabled; the browser uses a fresh profile. The plan can set `timeoutMs` (default 3000).

Exit **0**: all steps matched. Exit **1**: title or destination mismatch. Exit **2**: invalid plan, missing browser, or navigation could not be exercised. This is a targeted check, not a full accessibility audit or a test of screen-reader speech.

The included tests cover a synthetic library-style app with a constant shell title and an app whose direct-load title is right but fails after clicking a route. They do not run Ink & Wit itself. See [the reported page-title issue](https://github.com/davidmat/inkandwit/issues/361) and [Playwright's page API](https://playwright.dev/docs/api/class-page).

Run tests with `node --test test_audit.mjs`.
