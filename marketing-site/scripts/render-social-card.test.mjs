import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("./render-social-card.mjs", import.meta.url));

function fixture(t, svg) {
  const root = mkdtempSync(path.join(os.tmpdir(), "social-card-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const publicDir = path.join(root, "public");
  mkdirSync(publicDir);
  if (svg !== undefined) writeFileSync(path.join(publicDir, "social-card-source.svg"), svg);
  return { root, output: path.join(publicDir, "social-card.png") };
}

function render(root) {
  return spawnSync(process.execPath, [script], { cwd: root, encoding: "utf8" });
}

test("renders a 1200×630 PNG from a valid SVG", (t) => {
  const { root, output } = fixture(t, '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630"><rect width="1200" height="630" fill="red"/></svg>');
  const result = render(root);
  assert.equal(result.status, 0, result.stderr);
  const png = readFileSync(output);
  assert.ok(png.length > 24);
  assert.deepEqual(png.subarray(0, 8), Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  assert.equal(png.toString("ascii", 12, 16), "IHDR");
  assert.equal(png.readUInt32BE(16), 1200);
  assert.equal(png.readUInt32BE(20), 630);
});

for (const [name, svg, error] of [
  ["missing source", undefined, /ENOENT/],
  ["empty source", "", /1200×630 SVG canvas/],
  ["malformed SVG", '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630"><rect></svg>', /Error/],
  ["wrong width", '<svg xmlns="http://www.w3.org/2000/svg" width="1199" height="630"/>', /1200×630 SVG canvas/],
  ["wrong height", '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="631"/>', /1200×630 SVG canvas/],
  ["misleading attributes", '<svg xmlns="http://www.w3.org/2000/svg" width="2400" height="1260" data-width="1200" data-height="630"/>', /1200×630 PNG/],
]) {
  test(`rejects ${name} without overwriting the output`, (t) => {
    const { root, output } = fixture(t, svg);
    const existing = Buffer.from("existing output");
    writeFileSync(output, existing);
    const result = render(root);
    assert.ifError(result.error);
    assert.notEqual(result.status, null);
    assert.notEqual(result.status, 0);
    assert.doesNotMatch(result.stderr, /ERR_MODULE_NOT_FOUND/);
    assert.match(result.stderr, error);
    assert.deepEqual(readFileSync(output), existing);
  });
}

test("renders the Turkish card when its source exists", (t) => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630"><rect width="1200" height="630" fill="red"/></svg>';
  const { root, output } = fixture(t, svg);
  const turkishOutput = path.join(root, "public", "social-card-tr.png");
  writeFileSync(path.join(root, "public", "social-card-source.tr.svg"), svg);
  const result = render(root);
  assert.equal(result.status, 0, result.stderr);
  for (const file of [output, turkishOutput]) {
    const png = readFileSync(file);
    assert.equal(png.readUInt32BE(16), 1200);
    assert.equal(png.readUInt32BE(20), 630);
  }
});

test("a bad Turkish source fails and leaves both cards unchanged", (t) => {
  const { root, output } = fixture(t, '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630"><rect width="1200" height="630" fill="red"/></svg>');
  const turkishOutput = path.join(root, "public", "social-card-tr.png");
  writeFileSync(path.join(root, "public", "social-card-source.tr.svg"), '<svg xmlns="http://www.w3.org/2000/svg" width="1199" height="630"/>');
  const existing = Buffer.from("existing output");
  writeFileSync(output, existing);
  writeFileSync(turkishOutput, existing);
  const result = render(root);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /1200×630 SVG canvas/);
  assert.deepEqual(readFileSync(output), existing);
  assert.deepEqual(readFileSync(turkishOutput), existing);
});
