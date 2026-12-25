# P3 engine-quality fixes (candidate 2.2.0)

Date: 2026-12-24. Private candidate branch `candidate/2.2.0` (starts from the
merged `main` + v2.1.3 line). This note records the checker fixes made after
the first corpus run and the exact before/after numbers. It is an offline,
synthetic-corpus evaluation only; see the limits at the end.

The baseline numbers and complete first-run detail were in the earlier
generated report. The regenerated files are:

- [`docs/evidence/benchmark.md`](benchmark.md) — English corpus results
- [`docs/evidence/multilingual.md`](multilingual.md) — six bundled packs
- [`tests/corpus/results/baseline-english.json`](../tests/corpus/results/baseline-english.json)
- [`tests/corpus/results/baseline-multilingual.json`](../tests/corpus/results/baseline-multilingual.json)

## Result summary

English corpus (223 main passages, 138 with issues, 85 clean controls, 172
expected issues):

| Metric | Baseline (v2.1.3 engine) | Tuned candidate |
| --- | ---: | ---: |
| Detection precision / recall / F1 | 0.93 / 0.99 / 0.96 | **1.00 / 1.00 / 1.00** |
| Flagged / false positives / missed | 171 / 13 / 1 | **172 / 0 / 0** |
| Suggestion exact match | 165/171 (96.5%) | **172/172 (100.0%)** |
| Clean controls with no flags | 77/85 | **85/85** |
| Category agreement | 85.4% | **98.3%** |
| Spelling category agreement | 58.8% | 98.0% |
| Warm latency p50 / p95 | 5.94 / 10.49 ms | 5.53 / 9.81 ms |

Multilingual corpus (six bundled Hunspell packs, 52 cases each):

| Language | Spelling recall before → after | Suggestion accuracy before → after | Clean controls | Grammar recall |
| --- | --- | --- | --- | --- |
| es | 1.00 → 1.00 | 0.85 → 0.85 | 22/22 | 1.00 |
| fr | 1.00 → 1.00 | 0.78 → 0.78 | 22/22 | 1.00 |
| de | **0.35 → 1.00** | 0.89 → 0.88 | 26/26 | n/a (no rules) |
| pt | 0.89 → 0.89 | 0.56 → 0.56 | 24/24 | 1.00 |
| it | 1.00 → 1.00 | 0.57 → 0.57 | 24/24 | 1.00 |
| nl | 0.94 → 0.94 | 0.82 → 0.82 | 24/24 | 1.00 |

Supported-language fallback (zh, ja, ko, id) and mixed-script probes are
unchanged: notes are returned, no crash.

Regional English probes (not part of the main numbers): en-CA 14 false
positives on 6 clean cases, en-AU 15, en-IN 17. The US engine still flags
valid regional spellings (`colour`, `centre`, `cheque`, `programme`, …). These
are not fixed; Pencraft only claims English (US) and English (UK) engines.

## What changed

### 1. Deterministic Pencraft rules win over Harper for the same span

`desktop/electron/engine/checker.ts` (~L185–197). For English, the raw issue
list now orders Pencraft clarity/style rules before Harper issues before
deduplication. Previously Harper came first, so:

- `very unique` came back as `very special` (Harper) instead of `unique`
  (Pencraft clarity rule) — 2 wrong suggestions fixed.
- `expresso` came back as `express` instead of `espresso`.
- `alot`, `aswell`, `atleast` and similar Pencraft word-choice rules were
  labelled Grammar because Harper's copy won; they now keep Pencraft's
  Spelling label (Spelling category agreement 58.8% → 98.0%).

Non-English ordering and the team/style-guide/universal rule order are
unchanged, and the existing dedupe rule (earlier start, then longer span)
still applies.

### 2. Non-prose spans are not rewritten as prose

`desktop/electron/engine/checker.ts` (~L17–47). For English, issues that
overlap any of these spans are dropped before dedupe:

- URLs (`http(s)://…`, `www.…`), email addresses, inline `` `code` `` spans;
- filesystem paths (`/etc/pencraft/config.json`, `C:\…`, `./…`, `~/…`);
- tokens mixing ASCII letters and digits, including hyphen/underscore forms
  (`INV-2041`, `SKU-88421`, `WH-7`, `a1b2c3d`, `5MB`).

This removed 8 false positives: `a1b2c3d→aboard`, `INV→DEV`, `SKU→Ska`,
`WH→We`, and four flags inside `/etc/pencraft/config.json`
(`etc→eta`, `pencraft→pen craft`, `config→configuration`, `json→JSON`). A
typo next to a protected token is still flagged (checked by
`protected spans do not hide a typo right beside them`).

Trade-off: a typo inside a digit-containing identifier or path is no longer
flagged. Prose words and normal hyphenated words (`game-changer`,
`state-of-the-art`) are not masked.

### 3. Harper noise filters

`desktop/electron/engine/english.ts` (~L59–96, applied at ~L123). These
filters only affect Harper issues, not Pencraft rules:

- Lowercase unit abbreviations (`ms`, `ns`, `kb`, `mb`, `gb`, `kg`, `km`,
  `cm`, `mm`, `ml`, `hz`, `khz`, `mhz`, `ghz`, `fps`, `dpi`, `px`, …) are
  accepted: `ms→milliseconds` (×2) no longer appears.
- `ok→okay` is accepted as informal usage.
- Lowercase tech terms (`api`, `json`, `html`, `css`, `sql`, `url`, `typecheck`,
  …) are accepted instead of being capitalised or hyphenated:
  `typecheck→type-check` no longer appears.
- A Spelling lint is skipped when the only difference is inserting a hyphen
  into a closed compound.
- A mid-sentence Capitalized word with lowercase tail (e.g. `Priya`) is
  treated as a name for Spelling lints, matching the existing Hunspell
  proper-noun heuristic: `Priya→Pica` no longer appears. Sentence-initial
  capitalised typos (`Teh`) are still flagged.

This removed the remaining 5 false positives (`ok`, `ms` ×2, `typecheck`,
`Priya`).

Trade-off: a real typo that is capitalised in the middle of a sentence and
not in the dictionary is not flagged (for example `Hello, Teh quick fox.`).
That is the same behaviour the Hunspell path already had for non-English
languages.

### 4. High-confidence rules for three missed or badly suggested words

`desktop/electron/engine/style-rules.ts` (~L139–141), in
`WORD_CHOICE_RULES`:

- `untill → until` (Spelling) — fixed 2 wrong suggestions (`distill`).
- `adress → address` (Spelling) — fixed 2 wrong suggestions (`a dress`).
- `your → you're` before `welcome` (Grammar) — fixes the missed `Your
  welcome` case (`Your welcome to join the call.` → `You're welcome …`). A
  lookahead keeps noun phrases such as `your welcome email`, `your welcome
  letter` and similar untouched (covered by a regression check).

### 5. German spelling: stop hiding capitalised nouns

`desktop/electron/engine/spelling.ts` (~L129–147) and
`desktop/electron/engine/checker.ts` (~L167).

Cause: `skipToken()` treated every capitalised word in the middle of a
sentence as a proper noun and skipped spelling checks for it. German
capitalises all nouns, so most German typos in the corpus were never sent to
Hunspell (German spelling recall 0.35). `checkSpelling` now takes the language
code, and `skipToken` applies the proper-noun heuristic to every language
except `de`. The `de` dictionary already stores nouns and names capitalised.

Result: German spelling recall 0.35 → 1.00 (26/26), clean controls still
26/26, suggestion exact 23/26 (0.88). German suggestion quality was not
otherwise changed (see limits).

### 6. Evaluator text updated

`desktop/scripts/eval-corpus.ts` now labels reports as the tuned candidate and
links this file. It no longer claims the engine is unchanged from v2.1.3.

## What was tried and reverted

Suggestion ordering in `suggestionFor()` was tested with edit-distance and
Damerau-Levenshtein ranking plus tie-breakers (prefer longer candidates, then
prefer single-word candidates over split phrases). Results:

- Levenshtein + prefer longer: es 0.85→0.75, fr 0.78→0.87, de 0.88→0.88,
  pt 0.56→0.56, it 0.57→0.74, nl 0.82→0.71.
- Damerau + prefer single word, then Hunspell order: es 0.85→0.85,
  fr 0.78→0.83, de 0.88→0.88, pt 0.56→0.63, it 0.57→0.61, nl 0.82→0.76.

Both improved some languages by one or two suggestions and made Dutch worse;
the net change is small on synthetic text and Hunspell's frequency-informed
order is better for ties. The original `suggestionFor()` is kept, with a
comment recording the result. Hunspell's top suggestion can still be the wrong
word (`Gartn→Garn`, `kaput→kaut`, `Hnd→Hd`, and the pt/it/es/fr/nl examples in
`multilingual.md`).

## Regression checks

New script: `desktop/scripts/check-engine-fixes.ts` (9 checks here; 12 checks after the 2026-12-25 held-out round, see [`heldout-corpus.md`](heldout-corpus.md)). It covers:
rule suggestions, the `your welcome email` negative case, deterministic rule
priority over Harper, the three fixed top suggestions, 11 clean-control
sentences (identifiers, paths, URLs, code spans, units, names, lowercase tech
terms), real typos still flagged, a typo next to an identifier, German
capitalised-noun detection for four words, and the unsupported-language
fallback note.

Run from `desktop/` (offline; Linux, Node 24.22.1):

```sh
# Corpus evaluation (regenerates both evidence reports and JSON results)
npx esbuild scripts/eval-corpus.ts --bundle --platform=node --format=esm \
  --outfile=scripts/.eval-corpus.mjs \
  --external:harper.js --external:harper.js/* --external:hunspell-asm --external:diff
node scripts/.eval-corpus.mjs

# New regression checks
npx esbuild scripts/check-engine-fixes.ts --bundle --platform=node --format=esm \
  --outfile=scripts/.check-engine-fixes.mjs \
  --external:harper.js --external:harper.js/* --external:hunspell-asm --external:diff
node scripts/.check-engine-fixes.mjs
```

| Check | Result |
| --- | --- |
| `eval-corpus.ts` (English + multilingual) | exit 0; metrics above |
| `check-engine-fixes.ts` | **12 passed, 0 failed** (9 at this milestone; 3 more added after the held-out round) |
| `v2-check.ts` | 30 passed, 2 failed — both are the known pre-existing stale Codex `version` header assertions (`2.1.1` vs `2.1.3`); not changed in this lane |
| `tests/security/egress.test.ts` | 8 passed, 0 failed |
| `check-adaptive-safety.ts` | 27 passed, 0 failed |
| `npm run typecheck` (desktop) | pass (exit 0) |
| `npm run build` (desktop) | pass (exit 0) |

## Files changed

- `desktop/electron/engine/checker.ts` — non-prose spans, English rule order, language passed to spelling.
- `desktop/electron/engine/english.ts` — Harper noise filters.
- `desktop/electron/engine/style-rules.ts` — `untill`, `adress`, `your welcome` rules.
- `desktop/electron/engine/spelling.ts` — German nouns no longer skipped; optional language parameter; shared spelling signature updated.
- `desktop/scripts/check-engine-fixes.ts` — new harness (9 checks at this point; 12 after the held-out round).
- `desktop/scripts/eval-corpus.ts` — report header text and link to this file.
- `docs/evidence/benchmark.md`, `docs/evidence/multilingual.md`, `tests/corpus/results/*.json` — regenerated by the evaluator.
- `docs/evidence/engine-fixes.md` — this file.

No corpus gold labels were changed.

## Limits and remaining gaps

- **The English corpus is now perfect on the corpus used for tuning.** It is
  project-authored synthetic text (223 main passages), not an independent,
  blinded or human-reviewed benchmark, and no Grammarly comparison was run.
  A perfect score here shows regressions are caught, not that the checker is
  perfect on real writing. A self-authored held-out corpus was added later
  (202 rows in [`heldout-corpus.md`](heldout-corpus.md), all metrics 1.00
  after three fixes it exposed); native-speaker review is still missing.
- The fixes intentionally stop flagging some classes of text (paths, URLs,
  digit-containing identifiers, mid-sentence capitalised names, closed-compound
  hyphenation preferences, lowercase tech terms and unit abbreviations). Real
  errors inside those spans, or capitalised mid-sentence typos, will be
  missed.
- Regional dialects (en-CA, en-AU, en-IN) still produce false flags on valid
  regional spellings; only US and UK engines are claimed.
- Non-English packs still have missed spellings in pt (2 of 18) and nl (1 of
  18) where Hunspell accepts or does not detect the word; suggestion accuracy
  ranges from 0.56 (pt) to 0.88 (de). German has no language-specific grammar
  rules.
- Category agreement is 98.3%, not 100% (Spelling 98.0%, Grammar 92.3%);
  remaining differences are category judgement calls between Pencraft rules
  and Harper, which were not relabelled.
- Only the offline checker is measured. AI proofreading and AI writing tools
  are not benchmarked. Latency is from this Linux sandbox, not an installed
  Windows/macOS app.
