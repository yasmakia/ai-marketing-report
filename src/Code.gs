/**
 * ai-marketing-report — GA4 ➜ Google Sheets ➜ Claude
 * Récupère les données GA4 (API Data), les écrit dans Google Sheets,
 * compare à la période précédente, puis demande à Claude un résumé
 * « Ce qui marche / Ce qui ne marche pas / Quoi faire ».
 *
 * Auteure : Yasmine Makia — Licence MIT
 */

// ============ CONFIGURATION ============
const CONFIG = {
  GA4_PROPERTY_ID: '123456789',        // Admin GA4 > Paramètres de la propriété
  PERIOD_DAYS: 28,                     // période analysée (comparée à la précédente)
  CLAUDE_MODEL: 'claude-sonnet-5-5',
  LANGUAGE: 'français',
  BUSINESS_CONTEXT: 'Site e-commerce B2C. Objectif principal : ventes (purchase). Objectif secondaire : inscriptions newsletter.',
  SEND_EMAIL_TO: '',                   // vide = pas d'email
};

// Rapports extraits : nom d'onglet -> requête GA4
const REPORTS = {
  'Canaux': { dimensions: ['sessionDefaultChannelGroup'], metrics: ['sessions', 'engagementRate', 'conversions', 'totalRevenue'] },
  'Sources': { dimensions: ['sessionSourceMedium'], metrics: ['sessions', 'conversions', 'totalRevenue'], limit: 15 },
  'Pages': { dimensions: ['landingPagePlusQueryString'], metrics: ['sessions', 'bounceRate', 'conversions'], limit: 15 },
  'Appareils': { dimensions: ['deviceCategory'], metrics: ['sessions', 'engagementRate', 'conversions'] },
  'Campagnes': { dimensions: ['sessionCampaignName'], metrics: ['sessions', 'conversions', 'totalRevenue'], limit: 15 },
};

// ============ MENU ============
function onOpen() {
  SpreadsheetApp.getUi().createMenu('📊 Rapport IA')
    .addItem('Générer le rapport complet', 'runReport')
    .addItem('Seulement récupérer les données GA4', 'fetchAllData')
    .addSeparator()
    .addItem('Programmer chaque lundi 8h', 'installWeeklyTrigger')
    .addItem('Enregistrer la clé API Claude', 'promptApiKey')
    .addToUi();
}

// ============ ORCHESTRATION ============
function runReport() {
  const data = fetchAllData();
  const summary = askClaude(data);
  writeSummary(summary, data);
  if (CONFIG.SEND_EMAIL_TO) {
    MailApp.sendEmail(CONFIG.SEND_EMAIL_TO, `Rapport marketing IA — ${data.period.current}`, summary);
  }
  return summary;
}

// ============ 1. GA4 ============
function dateRanges() {
  const tz = Session.getScriptTimeZone();
  const fmt = d => Utilities.formatDate(d, tz, 'yyyy-MM-dd');
  const day = 24 * 3600 * 1000;
  const end = new Date(Date.now() - day);                       // hier
  const start = new Date(end.getTime() - (CONFIG.PERIOD_DAYS - 1) * day);
  const prevEnd = new Date(start.getTime() - day);
  const prevStart = new Date(prevEnd.getTime() - (CONFIG.PERIOD_DAYS - 1) * day);
  return {
    current: { startDate: fmt(start), endDate: fmt(end), name: 'current' },
    previous: { startDate: fmt(prevStart), endDate: fmt(prevEnd), name: 'previous' },
  };
}

/** Appelle l'API GA4 Data (service avancé "AnalyticsData") et renvoie des lignes structurées. */
function runGa4Report(def, ranges) {
  const request = AnalyticsData.newRunReportRequest();
  request.dimensions = def.dimensions.map(name => ({ name }));
  request.metrics = def.metrics.map(name => ({ name }));
  request.dateRanges = [ranges.current, ranges.previous];
  request.orderBys = [{ metric: { metricName: def.metrics[0] }, desc: true }];
  request.limit = (def.limit || 50) * 2;
  const res = AnalyticsData.Properties.runReport(request, 'properties/' + CONFIG.GA4_PROPERTY_ID);
  return parseRows(res, def);
}

/** Avec 2 périodes, GA4 ajoute la dimension "dateRange" : on pivote en colonnes N / N-1 / évolution. */
function parseRows(res, def) {
  const byKey = {};
  (res.rows || []).forEach(row => {
    const dims = row.dimensionValues.map(d => d.value);
    const range = dims.pop(); // 'current' | 'previous'
    const key = dims.join(' | ');
    byKey[key] = byKey[key] || { key, current: {}, previous: {} };
    def.metrics.forEach((m, i) => { byKey[key][range][m] = Number(row.metricValues[i].value) || 0; });
  });
  return Object.values(byKey)
    .sort((a, b) => (b.current[def.metrics[0]] || 0) - (a.current[def.metrics[0]] || 0))
    .slice(0, def.limit || 50);
}

function fetchAllData() {
  const ranges = dateRanges();
  const ss = SpreadsheetApp.getActive();
  const out = { period: { current: `${ranges.current.startDate} → ${ranges.current.endDate}`,
                          previous: `${ranges.previous.startDate} → ${ranges.previous.endDate}` }, reports: {} };
  Object.entries(REPORTS).forEach(([name, def]) => {
    const rows = runGa4Report(def, ranges);
    out.reports[name] = rows;
    writeSheet(ss, name, def, rows);
  });
  out.totals = computeTotals(out.reports['Canaux'], REPORTS['Canaux'].metrics);
  return out;
}

function computeTotals(rows, metrics) {
  const t = { current: {}, previous: {} };
  metrics.filter(m => !/Rate$/.test(m)).forEach(m => {
    ['current', 'previous'].forEach(p => { t[p][m] = rows.reduce((s, r) => s + (r[p][m] || 0), 0); });
  });
  return t;
}

// ============ 2. GOOGLE SHEETS ============
function evolution(cur, prev) {
  if (!prev) return cur ? 'nouveau' : '';
  return (cur - prev) / prev;
}

function writeSheet(ss, name, def, rows) {
  const sh = ss.getSheetByName(name) || ss.insertSheet(name);
  sh.clear();
  const header = [def.dimensions.join(' / ')];
  def.metrics.forEach(m => header.push(m, m + ' (N-1)', 'Δ ' + m));
  const values = rows.map(r => {
    const line = [r.key];
    def.metrics.forEach(m => line.push(r.current[m] || 0, r.previous[m] || 0, evolution(r.current[m] || 0, r.previous[m] || 0)));
    return line;
  });
  sh.getRange(1, 1, 1, header.length).setValues([header]).setFontWeight('bold').setBackground('#1a1a2e').setFontColor('#ffffff');
  if (values.length) {
    sh.getRange(2, 1, values.length, header.length).setValues(values);
    def.metrics.forEach((m, i) => {
      const col = 2 + i * 3;
      const deltaRange = sh.getRange(2, col + 2, values.length, 1).setNumberFormat('+0.0%;-0.0%');
      if (/Rate$/.test(m)) sh.getRange(2, col, values.length, 2).setNumberFormat('0.0%');
      const rules = sh.getConditionalFormatRules();
      rules.push(SpreadsheetApp.newConditionalFormatRule().whenNumberGreaterThan(0).setFontColor('#1e8e3e').setRanges([deltaRange]).build());
      rules.push(SpreadsheetApp.newConditionalFormatRule().whenNumberLessThan(0).setFontColor('#d93025').setRanges([deltaRange]).build());
      sh.setConditionalFormatRules(rules);
    });
  }
  sh.setFrozenRows(1);
  sh.autoResizeColumns(1, header.length);
}

// ============ 3. CLAUDE ============
function buildPrompt(data) {
  return `Tu es un analyste marketing digital senior. Voici les données GA4 d'un site.
Contexte business : ${CONFIG.BUSINESS_CONTEXT}
Période analysée : ${data.period.current} (comparée à ${data.period.previous}).
Chaque ligne contient "current" (période analysée) et "previous" (période précédente).

DONNÉES :
${JSON.stringify({ totaux: data.totals, rapports: data.reports })}

Rédige en ${CONFIG.LANGUAGE} un rapport court et actionnable pour un responsable marketing, avec EXACTEMENT ces sections :
## En bref
(3 phrases max : la tendance générale, chiffres clés avec % d'évolution)
## ✅ Ce qui marche
(3 à 5 puces, chacune avec le chiffre qui le prouve)
## ⚠️ Ce qui ne marche pas
(3 à 5 puces, chacune avec le chiffre qui le prouve)
## 🎯 Quoi faire cette semaine
(3 à 5 actions concrètes, priorisées, avec l'impact attendu)

Règles : cite uniquement des chiffres présents dans les données, n'invente rien. Si un volume est trop faible pour conclure, dis-le. Pas de jargon inutile.`;
}

function askClaude(data) {
  const apiKey = PropertiesService.getScriptProperties().getProperty('ANTHROPIC_API_KEY');
  if (!apiKey) throw new Error('Clé API Claude manquante : menu 📊 Rapport IA > Enregistrer la clé API Claude.');
  const res = UrlFetchApp.fetch('https://api.anthropic.com/v1/messages', {
    method: 'post',
    contentType: 'application/json',
    headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
    payload: JSON.stringify({ model: CONFIG.CLAUDE_MODEL, max_tokens: 1500, messages: [{ role: 'user', content: buildPrompt(data) }] }),
    muteHttpExceptions: true,
  });
  if (res.getResponseCode() !== 200) throw new Error('Erreur API Claude ' + res.getResponseCode() + ' : ' + res.getContentText());
  return JSON.parse(res.getContentText()).content.map(b => b.text || '').join('').trim();
}

function writeSummary(summary, data) {
  const ss = SpreadsheetApp.getActive();
  const sh = ss.getSheetByName('Résumé IA') || ss.insertSheet('Résumé IA', 0);
  sh.clear();
  sh.getRange('A1').setValue('Rapport marketing IA').setFontSize(16).setFontWeight('bold');
  sh.getRange('A2').setValue(`Période : ${data.period.current} · comparée à ${data.period.previous} · généré le ${new Date().toLocaleString('fr-FR')}`).setFontColor('#666666');
  const lines = summary.split('\n');
  sh.getRange(4, 1, lines.length, 1).setValues(lines.map(l => [l])).setWrap(true);
  lines.forEach((l, i) => { if (l.startsWith('##')) sh.getRange(4 + i, 1).setFontWeight('bold').setFontSize(12); });
  sh.setColumnWidth(1, 900);
  ss.setActiveSheet(sh);
}

// ============ UTILITAIRES ============
function promptApiKey() {
  const ui = SpreadsheetApp.getUi();
  const r = ui.prompt('Clé API Claude', 'Colle ta clé (sk-ant-...). Elle est stockée dans les propriétés du script, pas dans la feuille.', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() === ui.Button.OK) {
    PropertiesService.getScriptProperties().setProperty('ANTHROPIC_API_KEY', r.getResponseText().trim());
    ui.alert('Clé enregistrée ✅');
  }
}

function installWeeklyTrigger() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'runReport').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('runReport').timeBased().onWeekDay(ScriptApp.WeekDay.MONDAY).atHour(8).create();
  SpreadsheetApp.getUi().alert('Rapport programmé chaque lundi vers 8h ✅');
}

// Export pour les tests Node (ignoré par Apps Script)
if (typeof module !== 'undefined') module.exports = { parseRows, computeTotals, evolution, buildPrompt, CONFIG };
