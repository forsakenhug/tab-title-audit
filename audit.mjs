import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

export function readPlan(data) {
  const base = new URL(data.base);
  if (base.protocol !== 'http:' || !['127.0.0.1','localhost','[::1]'].includes(base.hostname) ||
      base.username || base.password || base.pathname !== '/' || base.search || base.hash) {
    throw new Error('base must be a plain loopback HTTP origin');
  }
  if (!Array.isArray(data.steps) || data.steps.length < 1 || data.steps.length > 40) {
    throw new Error('expected 1 to 40 steps');
  }
  const timeout = data.timeoutMs ?? 3000;
  if (!Number.isInteger(timeout) || timeout < 100 || timeout > 15000) throw new Error('timeoutMs must be 100 to 15000');
  const steps = data.steps.map((s, index) => {
    const url = new URL(s.path, base);
    if (typeof s.path !== 'string' || !s.path.startsWith('/') || url.origin !== base.origin ||
        typeof s.title !== 'string' || !s.title.trim() ||
        (s.link !== undefined && (typeof s.link !== 'string' || !s.link.trim())) ||
        (s.back !== undefined && s.back !== true) || (s.back && s.link) ||
        (index === 0 && (s.back || s.link))) throw new Error('invalid step ' + (index + 1));
    return { url: url.href, path: s.path, title: s.title, link: s.link, back: s.back };
  });
  return { origin: base.origin, timeout, steps };
}

export async function audit(browser, plan, report = console.log) {
  const context = await browser.newContext({ serviceWorkers: 'block' });
  try {
    await context.route('**/*', route =>
      new URL(route.request().url()).origin === plan.origin ? route.continue() : route.abort());
    const page = await context.newPage();
    for (const step of plan.steps) {
      if (step.link) {
        const link = page.getByRole('link', { name: step.link, exact: true });
        const href = await link.getAttribute('href', { timeout: plan.timeout });
        if (href === null || new URL(href, page.url()).origin !== plan.origin) {
          throw new Error('link does not point to the fixture origin');
        }
        await link.click({ timeout: plan.timeout });
      } else if (step.back) {
        await page.goBack({ waitUntil: 'domcontentloaded', timeout: plan.timeout });
      } else {
        const response = await page.goto(step.url, { waitUntil: 'domcontentloaded', timeout: plan.timeout });
        if (!response?.ok()) throw new Error('fixture route did not serve a successful status');
      }
      try {
        await (await page.waitForFunction(
          ({ url, title }) => location.href === url && document.title === title,
          step, { timeout: plan.timeout })).dispose();
      } catch (error) {
        if (error.name !== 'TimeoutError') throw error;
        report(JSON.stringify({ result: 'mismatch', expectedPath: step.path,
          actualPath: new URL(page.url()).pathname, expectedTitle: step.title, actualTitle: await page.title() }));
        return 1;
      }
      report(JSON.stringify({ result: 'pass', path: step.path, title: step.title }));
    }
    return 0;
  } finally {
    await context.close();
  }
}

async function main() {
  if (process.argv.length !== 3) throw new Error('usage: node audit.mjs plan.json');
  const text = await readFile(process.argv[2], 'utf8');
  const plan = readPlan(JSON.parse(text.replace(/^\uFEFF/, '')));
  const source = process.env.TAB_TITLE_PLAYWRIGHT
    ? pathToFileURL(process.env.TAB_TITLE_PLAYWRIGHT).href : 'playwright';
  const { chromium } = await import(source);
  const channel = process.env.TAB_TITLE_CHANNEL;
  const browser = await chromium.launch({ headless: true, ...(channel ? {channel} : {}) });
  try { return await audit(browser, plan); }
  finally { await browser.close(); }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try { process.exitCode = await main(); }
  catch (error) { console.error('Inconclusive: ' + error.message); process.exitCode = 2; }
}
