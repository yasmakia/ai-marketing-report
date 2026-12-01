'use strict';
// Tests Node des fonctions pures du script Apps Script (node --test)
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const code = fs.readFileSync(path.join(__dirname, '../src/Code.gs'), 'utf8');
const sandbox = { module: { exports: {} } };
vm.runInNewContext(code, sandbox);
const { parseRows, computeTotals, evolution, buildPrompt } = sandbox.module.exports;

// Réponse GA4 simulée (2 périodes => dimension dateRange ajoutée en dernier)
const def = { dimensions: ['sessionDefaultChannelGroup'], metrics: ['sessions', 'conversions'] };
const res = { rows: [
  { dimensionValues: [{ value: 'Organic Search' }, { value: 'current' }], metricValues: [{ value: '1200' }, { value: '30' }] },
  { dimensionValues: [{ value: 'Organic Search' }, { value: 'previous' }], metricValues: [{ value: '1000' }, { value: '20' }] },
  { dimensionValues: [{ value: 'Paid Social' }, { value: 'current' }], metricValues: [{ value: '500' }, { value: '5' }] },
] };

test('parseRows pivote les deux périodes et trie par 1re métrique', () => {
  const rows = parseRows(res, def);
  assert.strictEqual(rows[0].key, 'Organic Search');
  assert.strictEqual(rows[0].current.sessions, 1200);
  assert.strictEqual(rows[0].previous.conversions, 20);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(rows[1].previous)), {});
});

test('computeTotals additionne les métriques de volume', () => {
  const t = computeTotals(parseRows(res, def), def.metrics);
  assert.strictEqual(t.current.sessions, 1700);
  assert.strictEqual(t.previous.sessions, 1000);
});

test('evolution calcule le % et gère les nouveautés', () => {
  assert.strictEqual(evolution(120, 100), 0.2);
  assert.strictEqual(evolution(5, 0), 'nouveau');
  assert.strictEqual(evolution(0, 0), '');
});

test('le prompt contient les sections attendues et les données', () => {
  const p = buildPrompt({ period: { current: 'A', previous: 'B' }, totals: {}, reports: { Canaux: parseRows(res, def) } });
  ['Ce qui marche', 'Ce qui ne marche pas', 'Quoi faire', 'Organic Search', "n'invente rien"].forEach(s => assert.ok(p.includes(s), s));
});
