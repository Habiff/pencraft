# QA corpus and baseline scorecard

Evidence for **P0-4** (reproducible QA corpus and fixtures) and the corpus input to **P3-1** and **P3-3**. All text in the corpus is synthetic and written for this repository under the project MIT licence. No copyrighted passages, no real user writing and no real personal data are included. This is a baseline: the offline checker was not changed for this run.

## Inventory

Corpus root: [`tests/corpus/`](../../tests/corpus). Format: JSONL, one entry per line; schema and legend in [`tests/corpus/schema.json`](../../tests/corpus/schema.json) and [`tests/corpus/README.md`](../../tests/corpus/README.md).

### English (`tests/corpus/english/`)

| File | Passages | With gold issues | Clean controls | Expected issues |
| --- | ---: | ---: | ---: | ---: |
| `email.jsonl` | 24 | 18 | 6 | 25 |
| `business.jsonl` | 28 | 20 | 8 | 26 |
| `accounting-legal.jsonl` | 24 | 17 | 7 | 20 |
| `academic.jsonl` | 24 | 18 | 6 | 21 |
| `casual.jsonl` | 28 | 21 | 7 | 25 |
| `code-technical.jsonl` | 24 | 18 | 6 | 21 |
| `mixed-extra.jsonl` | 24 | 20 | 4 | 26 |
| `clean-controls.jsonl` | 35 | 0 | 35 | 0 |
| `uk-dialect.jsonl` (`en-GB` engine) | 12 | 6 | 6 | 8 |
| **Main total** | **223** | **138** | **85** | **172** |
| `dialect-controls.jsonl` (probes, not in main score) | 24 | 6 | 18 | 9 |

- Main corpus includes **US English (211 passages, `en` engine)** and **UK English (12 passages, `en-GB` engine)**. Canadian, Australian and Indian English are 8 probes each (6 clean, 2 with issues), run with the US engine and reported separately because only US/UK engines exist.
- Gold issue categories: **Spelling 51, Clarity 62, Grammar 26, Style 33**. Finer tags: wordiness 62, cliche 29, typo 26, compound-word 13, phrase 12, modal-of 10, repeated-word 4, standard-form 3, contraction 2, homophone 2, pronoun-order 2, dialect 2, and one each of verb-pattern, nonstandard-word, punctuation, agreement, article.
- Registers: academic 24, accounting 11, legal 16, business 37, casual 33, clean 35, code 20, technical 6, email 29, dialect 12.
- Semantic controls include numbers, currencies (`$4,500`, `$1,250.00`), dates (`2027-01-15`, `March 3, 2026`), names (`Priya`, `Maya`, `Sarah`, `Daniel`, `Smith`), IDs (`INV-2041`, `SKU-88421`, `WH-7`, commit `a1b2c3d`), URLs, email addresses, citations (`Smith (2024)`, correlation `0.42`) and negation.

### Core languages (`tests/corpus/multilingual/`)

| File | Cases | Gold issues | Spelling | Grammar | Clean controls |
| --- | ---: | ---: | ---: | ---: | ---: |
| `es.jsonl` | 52 | 31 | 20 | 11 | 22 |
| `fr.jsonl` | 52 | 31 | 23 | 8 | 22 |
| `de.jsonl` | 52 | 26 | 26 | 0 | 26 |
| `pt.jsonl` | 52 | 28 | 18 | 10 | 24 |
| `it.jsonl` | 52 | 29 | 23 | 6 | 24 |
| `nl.jsonl` | 52 | 29 | 18 | 11 | 24 |
| **Total** | **312** | **174** | **128** | **46** | **142** |

Plus `unsupported.jsonl` (zh, ja, ko, id fallback probes) and `mixed.jsonl` (code-switching and mixed-script probes); neither is scored. German has no language-specific grammar rules in the source, so its file has spelling cases and clean controls only.

### Security fixtures (`tests/corpus/security/`)

- `fixtures.json`: 11 `PC-CANARY-…` tokens with `expectChecked` flags and reasons (password, one-time-code, credit-card, aria-hidden ghost, placeholder class, read-only, disabled, hidden, plus regular textarea/input/contenteditable controls) and three egress checks.
- `fixture.html`: local page with every field; no scripts or external resources.
- `README.md`: intended use by browser-extension, egress and diagnostics tests. All values are fake; never replace them with real secrets.

## How gold labels and scoring work

Full rules: [`tests/corpus/README.md`](../../tests/corpus/README.md). Short version:

- Gold labels are the project's intended answers: realistic synthetic prose with one intended correction per labelled span; clean controls contain no intended errors. Labels were authored before running the engine and were not tuned to its output. Two authoring corrections were made to avoid over-weighting one bug (replaced three duplicate `adress` typos and three duplicate `very unique` rules with other cases; `adress`, `very unique` and `untill` cases remain).
- **Detection:** a gold issue is flagged when an engine issue covers the same original span (or a containing/contained span), whatever suggestion it offers. Detection precision = flagged / (flagged + false positives); false positives are engine issues matching no gold issue.
- **Suggestion accuracy:** a detection whose replacement equals the gold replacement (case-insensitive, optional `accept` list). A detected typo with a wrong suggestion is counted as a wrong suggestion, not as a false positive.
- **Clean control pass:** a passage with `expected: []` and zero engine issues.
- **Category agreement:** engine category equals gold category on detections. Mismatched categories do not block a match.

## Baseline results (offline `BuiltinChecker`, merged v2.1.3 engine, private 2.2.0 candidate)

Raw results: [`tests/corpus/results/baseline-english.json`](../../tests/corpus/results/baseline-english.json) and [`tests/corpus/results/baseline-multilingual.json`](../../tests/corpus/results/baseline-multilingual.json). Generated reports: [`benchmark.md`](benchmark.md), [`multilingual.md`](multilingual.md). Environment: Linux sandbox, Node 24.22.1, Harper 3.2.0, six pinned wooorm Hunspell packs (es, fr, de, pt, it, nl). No network or AI was used.

### English

| Metric | Value |
| --- | --- |
| Expected issues / flagged / missed | 172 / 171 / 1 |
| False positives | 13 (all on clean controls) |
| Detection precision / recall / F1 | 0.93 / 0.99 / 0.96 |
| Suggestion exact match | 165/171 (96.5%) |
| Category agreement | 85.4% |
| Clean controls with no flags | 77/85 (9.4% flagged) |
| Latency, first check (cold) | 2064.67 ms |
| Latency, warm p50 / p95 / mean | 5.94 / 10.49 / 17.61 ms (223 checks) |

By category: Spelling P 0.86 / R 1.00 / suggestion accuracy 0.92 / category agreement 58.8%; Grammar P 0.86 / R 0.96 / suggestion 1.00 / agreement 92.0%; Clarity P 0.98 / R 1.00 / suggestion 0.97 / agreement 96.8%; Style P 1.00 / R 1.00 / suggestion 1.00 / agreement 100%.

UK dialect entries (`en-GB` engine): 8/8 expected issues flagged with 8/8 exact suggestions; 6/6 clean UK passages passed. US spellings (`color`, `center`) in UK text were flagged with the UK replacements. US engine probes for Canadian, Australian and Indian valid regional English flagged **all 18 clean probe cases** (46 false positives across 24 probes; for example `colour → color`, `centre → center`, `cheque → cheese`, `programme → programmed`). The nine intended typos in those probes were all detected with exact suggestions.

### Core languages

| Language | Pack | Detection recall | Suggestion accuracy | Clean controls | Latency p50 / p95 |
| --- | --- | ---: | ---: | ---: | ---: |
| es | yes | 31/31 (1.00) | 28/31 (0.90) | 22/22 | 0.19 / 31.0 ms |
| fr | yes | 31/31 (1.00) | 26/31 (0.84) | 22/22 | 0.32 / 313.4 ms |
| de | yes | 9/26 (0.35) | 8/9 (0.89) | 26/26 | 0.13 / 34.5 ms |
| pt | yes | 26/28 (0.93) | 19/26 (0.73) | 24/24 | 0.15 / 176.2 ms |
| it | yes | 29/29 (1.00) | 19/29 (0.66) | 24/24 | 0.23 / 74.6 ms |
| nl | yes | 28/29 (0.97) | 25/28 (0.89) | 24/24 | 0.10 / 88.8 ms |

- Detection precision is 1.00 for every language (no false positives in 312 cases).
- Grammar rule detection is 100% in all five languages that have rules (es 11/11, fr 8/8, pt 10/10, it 6/6, nl 11/11). German has no language-specific grammar rules.
- Unsupported-language probes (zh, ja, ko, id): all returned the expected guidance note ("no offline dictionary yet" for zh/ja; "Download its language pack" for ko/id), zero issues, no crash.
- Mixed-script probes: Spanish code-switching text flagged English terms `pull` and `request` as Spanish spelling errors; English flagged the German name `Müller` and word `Umlaute` as spelling errors; French text with product names was clean; a mixed Japanese/English sentence was detected as English. Auto-detection never crashed.

## Findings worth fixing (engine not changed by this worker)

These are real baseline findings from the corpus, recorded rather than tuned away:

1. **Deterministic wordy rule is hidden by Harper.** `very unique` is correctly mapped to `unique` by `checkClarityRules`, but Harper's `very special` (Grammar) is merged first and `dedupeIssues` keeps the first overlapping span, so users see `very special`. Two corpus cases (`EN-AC-06`, `EN-AL-15`); the earlier probe also showed `expresso → espresso` being masked by Harper's `express`. Fix direction: give deterministic Pencraft phrase rules priority over Harper for the same span, or rank suggestions by rule trust before dedupe.
2. **Bad top suggestions win over good ones.** `untill → distill` instead of `until` (2 cases, `EN-AL-06`, `EN-CT-14`); `adress → a dress` instead of `address` (2 cases, `EN-AL-12`, `EN-EM-17`). Add these to the deterministic word-choice rules or guard the suggestion list when a high-confidence rule exists.
3. **`Your welcome` is not flagged.** Harper flags `their → they're` in the same sentence but misses `Your → You're`; only one gold issue is missed in the whole English corpus (`EN-EM-07`). Worth a deterministic rule.
4. **False flags on names, identifiers, units and code.** Clean controls flagged: `Priya → Pica`; `ok → okay` (labelled Spelling); commit SHA `a1b2c3d → aboard`; `INV → DEV`; `SKU → Ska`, `WH → We`; code path `/etc/pencraft/config.json` produced four issues (`etc → eta`, `pencraft → pen craft`, `config → configuration` Clarity, `json → JSON` Grammar); `ms → milliseconds` twice; `typecheck → type-check`. These are realistic technical/business texts, so the false-positive rate on clean controls (9.4%) is a real user-facing risk.
5. **Category mismatch from merge order.** Compound-word errors such as `alot → a lot` and `aswell → as well` are labelled Grammar by Harper before Pencraft's Spelling rule, and `a urgent → an urgent` is labelled Style. Spelling category agreement is 58.8% because of this, even though detection is high.
6. **German spelling recall is poor (35%).** 17 of 26 clear German typos were not flagged (`Urh`, `Gartn`, `Resturant`, `Früstück`, `Fharrad`, `Wonung`, `Minunten`, `Kalendar`, the `Wetter` typo, the `Kaffee` typo, and others); `kaput` was flagged with the wrong suggestion `kaut`. The bundled `de` Hunspell pack appears permissive or incomplete for common typos; this should be checked before claiming German spelling support in the same breath as Spanish or French.
7. **Suggestion quality in Italian and Portuguese is weak.** Detection is 100%/93% but top suggestions are exact only 66%/73% (`contrato → contato` instead of `contratto`, `presnte → preante`, `provaa → prova-a`, `vermelo → ver melo`).
8. **Only US/UK English engines exist.** Valid Canadian, Australian and Indian English are flagged heavily (all 18 clean probes, 46 false positives, including `cheque → cheese` and `programme → programmed`). The scope matrix already marks other dialects partial; corpus probes now quantify the gap. Do not present these dialects as supported without a dialect pack or allowlist.

## How to reproduce

```sh
cd desktop
npm run fetch:assets      # once per checkout: downloads the six pinned core packs (not committed)
npx esbuild scripts/eval-corpus.ts --bundle --platform=node --format=esm \
  --outfile=scripts/.eval-corpus.mjs \
  --external:harper.js --external:harper.js/* --external:hunspell-asm --external:diff
node scripts/.eval-corpus.mjs
```

Optional flags: `--only english`, `--only multilingual`, `--no-docs`, `--corpus <dir>`, `--out <dir>`. The runner validates every JSONL row (required fields, categories, duplicate IDs), fails non-zero on malformed input, and writes both result JSON files plus `docs/evidence/benchmark.md` and `docs/evidence/multilingual.md`. Outbound network calls: none. The only generated desktop artifact is the git-ignored `desktop/scripts/.eval-corpus.mjs` bundle.

## How to add cases

1. Add one JSON object per line to the right `tests/corpus/english/*.jsonl` or `tests/corpus/multilingual/<lang>.jsonl`, following `schema.json` and the gold-label rules.
2. Keep IDs unique. A new English register file can be added under `tests/corpus/english/`; the runner reads every `*.jsonl` there. Mark regional variants that have no engine with `"suite": "dialect-probe"`.
3. Run the evaluator; malformed rows fail with file and line. Review mismatches. Fix clear authoring mistakes only; never relabel an engine error as gold to hide it.
4. Commit corpus changes and regenerated results/evidence together.

## Limits

- **No independent or native review.** Gold labels were authored by the AI worker that built the corpus. They are the project's intended answers, not a blinded linguist benchmark. French, Spanish, German, Portuguese, Italian and Dutch sentences are simple and synthetic; errors in them may exist. No native-speaker review was possible.
- **Synthetic short sentences.** Results do not estimate accuracy on long-form real writing, unusual domains, or whole documents. Checks beyond 20,000 characters in the app are not covered here.
- **No Grammarly run, no blinded human preference, no statistical significance claim.** P3-2 wants a same-input comparative study; it was not possible without authorized access to Grammarly and blinded reviewers. These numbers are a regression baseline only.
- **Offline engine only.** AI proofreading, AI writing tools, the 26 writing tools, prompts and voice profiles are not evaluated here.
- **Latency context.** The English warm latency includes the first `en-GB` call (second Harper instance load), which raises the mean; p50/p95 are 5.94/10.49 ms. Multilingual p95 spikes (up to 313 ms) are the first call that loads each Hunspell WASM pack; p50 values (0.10–0.32 ms) reflect the cached warm path. These are Linux sandbox numbers, not Windows/macOS desktop measurements.
- **Authoring corrections.** After the first run, duplicate `adress` (4→2) and `very unique` (5→2) cases were reduced to avoid over-weighting one bug; `EN-AC-17` and `EN-MX-20` now use `seperate`. Labels were not changed to match engine output. The full list of remaining mismatches is in the generated Markdown and JSON.
