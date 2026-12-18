import test from 'node:test';
import assert from 'node:assert/strict';

import { methodFamilies } from '../../src/data/methods.ts';
import { methodFamiliesTr } from '../../src/data/methods.tr.ts';
import { methodCopy } from '../../src/data/method-copy.ts';
import { buildLanguageRoutes, getLanguageAlternates } from '../../src/data/languageAlternates.ts';

const listFields = ['methods', 'inputs', 'units', 'assumptions', 'limits'];

test('method reference has five families with unique ids and subpage slugs', () => {
  assert.equal(methodFamilies.length, 5);
  const ids = methodFamilies.map((family) => family.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const id of ids) assert.match(id, /^method-[a-z-]+$/);
  const slugs = methodFamilies.map((family) => family.slug);
  assert.equal(new Set(slugs).size, slugs.length);
  for (const family of methodFamilies) assert.equal(`method-${family.slug}`, family.id);
});

test('subpage meta descriptions stay within the site validator range', () => {
  for (const family of [...methodFamilies, ...methodFamiliesTr]) {
    const description = `${family.title}: ${family.summary}`;
    assert.ok(description.length >= 40 && description.length <= 220, `${family.slug} description is ${description.length} characters`);
  }
});

test('every family names methods, inputs, units, assumptions, limits and a golden-test status', () => {
  for (const family of [...methodFamilies, ...methodFamiliesTr]) {
    for (const field of listFields) assert.ok(family[field].length > 0, `${family.id}.${field} is not empty`);
    assert.ok(family.goldenTest.status.trim().length > 0, `${family.id} golden-test status is set`);
    assert.match(family.specRef, /^formuller\/0[1-5]-[a-z-]+\.md$/);
  }
});

test('Turkish method reference mirrors the English structure', () => {
  assert.equal(methodFamiliesTr.length, methodFamilies.length);
  methodFamilies.forEach((en, index) => {
    const tr = methodFamiliesTr[index];
    assert.equal(tr.id, en.id);
    assert.equal(tr.slug, en.slug);
    assert.equal(tr.number, en.number);
    assert.equal(tr.specRef, en.specRef);
    for (const field of listFields) assert.equal(tr[field].length, en[field].length, `${en.id}.${field} length`);
    assert.equal(tr.goldenTest.scenarios.length, en.goldenTest.scenarios.length, `${en.id} scenarios length`);
    assert.equal(Boolean(tr.goldenTest.threshold), Boolean(en.goldenTest.threshold), `${en.id} threshold presence`);
  });
});

test('golden test is not reported as passed while ALTIN-TEST.md is empty', () => {
  for (const family of methodFamilies) assert.match(family.goldenTest.status, /^(Pending\.|Not covered)/);
  for (const family of methodFamiliesTr) assert.match(family.goldenTest.status, /^(Beklemede\.|Güncel altın test planında yer almıyor)/);
});

test('method reference copy stays inside public claim boundaries', () => {
  const text = JSON.stringify([methodFamilies, methodFamiliesTr, methodCopy]);
  for (const banned of [/beersmith/i, /decompil/i, /\bvalidated\b/i, /(?<!\p{L})doğrulandı(?!\p{L})/iu, /\blive\b/i, /\baccurate\b/i, /(?<!\p{L})canlı(?!\p{L})/iu]) {
    assert.doesNotMatch(text, banned);
  }
  // Turkish glossary: "demleme" only in "demleme günü".
  const trText = JSON.stringify(methodFamiliesTr);
  for (const match of trText.matchAll(/demleme(?! günü)/gi)) assert.fail(`"demleme" outside "demleme günü" at ${match.index}`);
});

test('method subpages link their EN and TR pair through hreflang', () => {
  const routes = buildLanguageRoutes([], [], methodFamilies.map((f) => f.slug), methodFamiliesTr.map((f) => f.slug));
  for (const family of methodFamilies) {
    const alternates = getLanguageAlternates(`/technical-principles/methods/${family.slug}/`, { base: '/', site: 'https://gristora.com', routes });
    const tr = alternates.find((item) => item.hreflang === 'tr');
    assert.equal(tr?.href, `https://gristora.com/tr/technical-principles/methods/${family.slug}/`);
  }
});
