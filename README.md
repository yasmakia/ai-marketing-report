# 📊 ai-marketing-report

> **GA4 ➜ Google Sheets ➜ Claude.** Un script Google Apps Script qui récupère automatiquement vos données Google Analytics 4, les organise dans Google Sheets avec comparaison à la période précédente, puis demande à Claude un résumé clair : **ce qui marche, ce qui ne marche pas, quoi faire cette semaine.**

![Apps Script](https://img.shields.io/badge/Google%20Apps%20Script-V8-4285F4?logo=google&logoColor=white)
![GA4](https://img.shields.io/badge/GA4-Data%20API-E37400?logo=googleanalytics&logoColor=white)
![Claude](https://img.shields.io/badge/IA-Claude%20API-D97757)
![License](https://img.shields.io/badge/license-MIT-blue)

## Le problème

Chaque lundi, les équipes marketing ouvrent GA4, exportent des tableaux, comparent avec la semaine d'avant… et passent une heure à se demander *« et donc, on fait quoi ? »*. Les tableaux de bord montrent des chiffres, rarement des décisions.

## La solution

Un rapport hebdomadaire **automatique** qui livre directement l'analyse, dans l'outil que tout le monde utilise déjà : Google Sheets.

```
 GA4 Data API  ──►  Google Sheets (5 onglets, N vs N-1)  ──►  Claude  ──►  Onglet « Résumé IA » (+ email)
```

| Étape | Détail |
|---|---|
| **1. Extraction** | Canaux, sources/supports, pages d'atterrissage, appareils, campagnes — via l'API GA4 Data, période courante **et** précédente en une seule requête |
| **2. Structuration** | Un onglet par rapport : valeur N, N-1 et évolution en %, colorée en vert / rouge |
| **3. Analyse IA** | Claude reçoit les données + le contexte business et rédige 4 sections : *En bref*, *Ce qui marche*, *Ce qui ne marche pas*, *Quoi faire* |
| **4. Diffusion** | Onglet « Résumé IA » + email optionnel, programmable chaque lundi 8h |

👉 Exemple de résumé produit : [`docs/exemple-resume.md`](docs/exemple-resume.md)

### Garde-fous anti-hallucination

Le prompt impose à Claude de **ne citer que des chiffres présents dans les données**, de justifier chaque constat par un chiffre et de signaler quand un volume est trop faible pour conclure.

## Installation (5 minutes)

1. Créer un Google Sheet → **Extensions › Apps Script**.
2. Copier [`src/Code.gs`](src/Code.gs) dans l'éditeur.
3. Afficher `appsscript.json` (⚙️ Paramètres du projet › *Afficher le fichier manifeste*) et le remplacer par [`src/appsscript.json`](src/appsscript.json) — cela active le service avancé **Google Analytics Data API**.
4. Dans `CONFIG`, renseigner `GA4_PROPERTY_ID` et le `BUSINESS_CONTEXT` (objectifs du site : c'est ce qui rend l'analyse pertinente).
5. Recharger le Sheet → menu **📊 Rapport IA › Enregistrer la clé API Claude** (stockée dans les propriétés du script, jamais dans la feuille).
6. **📊 Rapport IA › Générer le rapport complet**. Pour l'automatiser : **Programmer chaque lundi 8h**.

> Le compte Google utilisé doit avoir au minimum le rôle *Lecteur* sur la propriété GA4.

## Personnalisation

Ajouter un rapport = ajouter une ligne dans `REPORTS` avec n'importe quelles [dimensions et métriques GA4](https://developers.google.com/analytics/devguides/reporting/data/v1/api-schema) :

```js
'Pays': { dimensions: ['country'], metrics: ['sessions', 'conversions', 'totalRevenue'], limit: 10 },
```

## Architecture du code

| Fonction | Rôle |
|---|---|
| `runReport()` | Orchestration complète (point d'entrée du déclencheur) |
| `runGa4Report()` / `parseRows()` | Requête GA4 sur 2 périodes et pivot en colonnes N / N-1 |
| `writeSheet()` | Écriture, formats %, mise en forme conditionnelle |
| `buildPrompt()` / `askClaude()` | Prompt structuré et appel à l'API Claude via `UrlFetchApp` |
| `writeSummary()` | Mise en page de l'onglet « Résumé IA » |

## Tests

Les fonctions pures (pivot des données, totaux, évolutions, prompt) sont testées sous Node, sans compte Google :

```bash
node --test test/code.test.js
```

## Roadmap

- [ ] Détection automatique d'anomalies (z-score) avant l'analyse IA
- [ ] Graphiques générés dans le Sheet
- [ ] Envoi du résumé sur Slack
- [ ] Croisement avec les coûts Google Ads / Meta pour calculer le ROAS

## Auteure

**Yasmine Makia** — Digital Product Owner & développeuse full stack, spécialisée dans l'analyse marketing assistée par l'IA.

Licence MIT.
