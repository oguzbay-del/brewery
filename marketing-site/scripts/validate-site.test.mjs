import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("./validate-site.mjs", import.meta.url));

function runValidator(t, files) {
  const directory = mkdtempSync(path.join(tmpdir(), "gristora-validate-site-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  for (const [name, content] of Object.entries(files)) {
    const file = path.join(directory, "dist", name);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, content);
  }
  const result = spawnSync(process.execPath, [script], {
    cwd: directory,
    encoding: "utf8",
    env: { ...process.env, GITHUB_PAGES: "false" },
  });
  assert.ifError(result.error);
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stdout, /Static site validation: \d+ checks passed, \d+ failures\./);
  assert.match(result.stderr, /FAIL: required route exists: \//);
  assert.doesNotMatch(result.stderr, /(?:Error \[|Error:|Node\.js v)/);
  return result.stderr;
}

test("reports a missing dist folder", (t) => {
  const stderr = runValidator(t, {});
  assert.match(stderr, /FAIL: dist folder is missing:/);
  assert.match(stderr, /FAIL: sitemap\.xml exists/);
});

test("reports a missing sitemap without aborting other checks", (t) => {
  const stderr = runValidator(t, { "robots.txt": "User-agent: *\nDisallow: /\n" });
  assert.match(stderr, /FAIL: sitemap\.xml exists/);
  assert.match(stderr, /FAIL: sitemap contains canonical URLs/);
  assert.match(stderr, /FAIL: 404\.html exists/);
});

for (const loc of ["not a URL", "mailto:hello@example.com"]) {
  test(`reports an invalid first sitemap URL: ${loc}`, (t) => {
    const stderr = runValidator(t, {
      "sitemap.xml": `<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${loc}</loc></url></urlset>`,
      "robots.txt": "User-agent: *\nDisallow: /\n",
      "404.html": "GRISTORA",
    });
    assert.ok(stderr.includes(`FAIL: sitemap first URL is invalid: ${loc}`));
    assert.match(stderr, /FAIL: 404 page keeps Professional Breweries before Homebrewers/);
  });
}
