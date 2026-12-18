import test from 'node:test';
import assert from 'node:assert/strict';

import { localizeHeadMetadata } from '../../src/data/headMetadata.ts';
import { buildHomeStructuredData, buildOrganization } from '../../src/data/organization.ts';
import { buildLanguageRoutes, getPageLanguage } from '../../src/data/languageAlternates.ts';

const head = (extra = '') => `<html><head><meta property="og:url" content="https://gristora.com/x/">${extra}`
  + '<meta property="og:image" content="https://gristora.com/social-card.png">'
  + '<meta property="og:image:alt" content="GRISTORA — Brewing Intelligence">'
  + '<meta name="twitter:image" content="https://gristora.com/social-card.png">'
  + '<meta name="twitter:image:alt" content="GRISTORA — Brewing Intelligence">'
  + '</head><body><p>social-card.png GRISTORA — Brewing Intelligence</p></body></html>';

test('an English page gets en_US, the tr_TR alternate and keeps the English card', () => {
  const html = localizeHeadMetadata(head(), { language: 'en', hasPair: true });
  assert.match(html, /<meta property="og:url" content="https:\/\/gristora.com\/x\/"><meta property="og:locale" content="en_US"><meta property="og:locale:alternate" content="tr_TR">/);
  assert.match(html, /og:image" content="https:\/\/gristora.com\/social-card.png"/);
  assert.match(html, /og:image:alt" content="GRISTORA — Brewing Intelligence"/);
});

test('a Turkish page gets tr_TR, the en_US alternate, the Turkish card and alt text', () => {
  const html = localizeHeadMetadata(head(), { language: 'tr', hasPair: true });
  assert.match(html, /og:locale" content="tr_TR"><meta property="og:locale:alternate" content="en_US">/);
  assert.equal((html.match(/social-card-tr\.png/g) || []).length, 2);
  assert.equal((html.match(/Brewing Intelligence · Bira üretim yazılımı/g) || []).length, 2);
  assert.match(html, /<body><p>social-card.png GRISTORA — Brewing Intelligence<\/p>/, 'the body stays as it is');
});

test('existing og:locale tags are kept and not doubled', () => {
  const html = localizeHeadMetadata(head('<meta property="og:locale" content="tr_TR">'), { language: 'tr', hasPair: true });
  assert.equal((html.match(/property="og:locale"/g) || []).length, 1);
  assert.equal((html.match(/property="og:locale:alternate"/g) || []).length, 1);
  assert.equal(localizeHeadMetadata(html, { language: 'tr', hasPair: true }), html, 'running twice changes nothing');
});

test('a page without a pair gets no alternate locale', () => {
  const html = localizeHeadMetadata(head(), { language: 'en', hasPair: false });
  assert.doesNotMatch(html, /og:locale:alternate/);
});

test('a custom alt text or an outside image stays as it is', () => {
  const custom = '<head><meta property="og:image" content="https://cdn.example/card.png"><meta property="og:image:alt" content="Özel görsel"></head>';
  assert.equal(localizeHeadMetadata(custom, { language: 'tr', hasPair: false }), custom.replace('</head>', '<meta property="og:locale" content="tr_TR"></head>'));
});

test('a document without a head stays as it is', () => {
  assert.equal(localizeHeadMetadata('<p>x</p>', { language: 'tr', hasPair: true }), '<p>x</p>');
});

test('getPageLanguage reads the language and the pair from the route table', () => {
  const routes = buildLanguageRoutes(['brew-day'], []);
  assert.deepEqual(getPageLanguage('/tr/faq/', { routes }), { language: 'tr', hasPair: true });
  assert.deepEqual(getPageLanguage('/features/brew-day/', { routes }), { language: 'en', hasPair: false });
  assert.equal(getPageLanguage('/404/', { routes }), undefined);
});

test('the Organization record and the home graph', () => {
  assert.deepEqual(buildOrganization('https://oguzbay-del.github.io/brewery/'), {
    '@type': 'Organization',
    '@id': 'https://oguzbay-del.github.io/brewery/#organization',
    name: 'GRISTORA',
    url: 'https://oguzbay-del.github.io/brewery/',
    logo: 'https://oguzbay-del.github.io/brewery/brand/gristora-logo.svg',
  });
  const data = buildHomeStructuredData({ '@type': 'WebSite', name: 'GRISTORA', inLanguage: 'tr' }, 'https://gristora.com/');
  assert.equal(data['@context'], 'https://schema.org');
  assert.deepEqual(data['@graph'][0], { '@type': 'WebSite', name: 'GRISTORA', inLanguage: 'tr', publisher: { '@id': 'https://gristora.com/#organization' } });
  assert.equal(data['@graph'][1]['@type'], 'Organization');
});
