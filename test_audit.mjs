import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtemp, unlink, rmdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { readPlan } from './audit.mjs';

const script = fileURLToPath(new URL('./audit.mjs', import.meta.url));
async function run(t, mode, customSteps) {
  const fixture = createServer((req, res) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.end(`<!doctype html><title>Fixture Library</title>
<a href="/encyclopedia">Encyclopedia</a><a href="/periodicals">Periodicals</a>
<script>
const titles = {"/":"Reader · Fixture Library", "/encyclopedia":"Moon atlas · Fixture Library", "/periodicals":"April issue · Fixture Library"};
const mode = ${JSON.stringify(mode)};
function update() {
  if(mode === "fixed" || mode === "direct-only" && !window.linkClicked) {
    const path = location.pathname;
    setTimeout(() => { if(location.pathname === path) document.title = titles[path]; }, 25);
  }
}
update();
addEventListener("popstate",update);
document.querySelectorAll("a").forEach(link => link.addEventListener("click", event => {
  event.preventDefault(); window.linkClicked=true; history.pushState({}, "", link.href); update();
}));
</script>`);
  });
  await new Promise(resolve => fixture.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => fixture.close(resolve)));
  const dir = await mkdtemp(join(tmpdir(), 'tab-title-audit-'));
  t.after(async () => { await unlink(join(dir, 'plan.json')); await rmdir(dir); });
  const plan = join(dir, 'plan.json');
  await writeFile(plan, JSON.stringify({
    base: 'http://127.0.0.1:' + fixture.address().port, timeoutMs: 900,
    steps: customSteps ?? [
      { path: '/', title: 'Reader · Fixture Library' },
      { path: '/encyclopedia', title: 'Moon atlas · Fixture Library', link: 'Encyclopedia' },
      { path: '/periodicals', title: 'April issue · Fixture Library', link: 'Periodicals' },
      { path: '/encyclopedia', title: 'Moon atlas · Fixture Library', back: true },
    ],
  }));
  return new Promise(resolve =>
    execFile(process.execPath, [script, plan], { timeout: 20000 }, (error, stdout, stderr) =>
      resolve({ code: error?.code ?? 0, stdout, stderr })));
}

test('direct load, two SPA links and Back produce exact asynchronous titles', async t => {
  const result = await run(t, 'fixed');
  assert.equal(result.code, 0, result.stderr);
  assert.equal(result.stdout.trim().split('\n').length, 4);
});

test('constant shell title fails on initial load', async t => {
  const result = await run(t, 'constant');
  assert.equal(result.code, 1, result.stderr);
  assert.match(result.stdout, /"actualTitle":"Fixture Library"/);
});

test('correct direct title does not hide stale SPA navigation', async t => {
  const result = await run(t, 'direct-only');
  assert.equal(result.code, 1, result.stderr);
  assert.match(result.stdout, /"actualPath":"\/encyclopedia".*"actualTitle":"Reader · Fixture Library"/);
});

test('missing link is inconclusive, not a clean check', async t => {
  const result = await run(t, 'fixed', [
    { path: '/', title: 'Reader · Fixture Library' },
    { path: '/periodicals', title: 'April issue · Fixture Library', link: 'No such link' },
  ]);
  assert.equal(result.code, 2);
});

test('invalid destinations and first-step history are rejected', () => {
  for (const s of [{path: '//example.com', title:'A'}, {path:'/', title:'A', back:true}]) {
    assert.throws(() => readPlan({base:'http://localhost:8500', steps:[s]}));
  }
});
