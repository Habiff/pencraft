# Pencraft QA corpus

A versioned, project-authored corpus for regression-testing the built-in offline checker. Everything here is synthetic text written for this repository (MIT licence, same as the core). No copyrighted passages, no real user writing and no real personal data are included.

## Layout

```
tests/corpus/
├─ schema.json                  JSON Schema for every JSONL row
├─ README.md                    this legend and run instructions
├─ english/                     one JSONL file per register; all rows are main passages unless marked as dialect probes
│  ├─ email.jsonl
│  ├─ business.jsonl
│  ├─ accounting-legal.jsonl
│  ├─ academic.jsonl
│  ├─ casual.jsonl
│  ├─ code-technical.jsonl
│  ├─ clean-controls.jsonl
│  ├─ mixed-extra.jsonl
│  ├─ uk-dialect.jsonl          valid British English + UK-targeted issues, run with the en-GB engine
│  └─ dialect-controls.jsonl    en-CA, en-AU and en-IN probes, run with the US engine and scored separately
├─ multilingual/
│  ├─ es.jsonl fr.jsonl de.jsonl pt.jsonl it.jsonl nl.jsonl   the six bundled core packs
│  ├─ unsupported.jsonl         zh, ja, ko, id fallback probes (not scored)
│  └─ mixed.jsonl               code-switching / mixed-script probes (not scored)
├─ security/                    synthetic canary tokens and field descriptors for browser/egress tests
└─ results/                     machine-readable reports written by the runner
```

## Passage and case fields

| Field | Meaning |
| --- | --- |
| `id` | Stable identifier. English: `EN-<REGISTER>-<NN>` (for example `EN-EM-01`). Multilingual: `<LANG>-<NN>` (for example `ES-01`). |
| `dialect` | English only: `en` (US engine), `en-GB` (UK engine), or a probe dialect `en-CA`, `en-AU`, `en-IN`. |
| `register` | `email`, `business`, `accounting`, `legal`, `academic`, `casual`, `code`, `technical`, `clean`, `mixed` or `dialect`. |
| `text` | The exact sentence(s) passed to the checker. |
| `expected` | Array of gold issues. Empty array = correct-text control. |
| `expected[].original` | The text span that should be flagged. |
| `expected[].replacement` | The intended correction. Empty means removal. |
| `expected[].category` | `Spelling`, `Grammar`, `Clarity` or `Style` (multilingual files use `Spelling` and `Grammar`). |
| `expected[].tag` | Optional finer label: `typo`, `compound-word`, `modal-of`, `phrase`, `cliche`, `wordiness`, `accent`, `haber`, `wordt`, and others. |
| `expected[].accept` | Optional list of other replacements that a reviewer accepts for the same issue. |
| `notes`, `tags` | Optional explanation or topics (for example `negation`, `identifier`, `url`, `date`). |
| `suite` | `dialect-probe` on regional variants that do not have their own engine. |

## Gold-label rules

1. Write plausible, realistic prose first. Only label issues that a careful editor would agree are errors or clear improvements for the stated gold category.
2. One intended correction per issue. Do not label multiple overlapping fixes for the same span.
3. Spelling: a non-standard or misspelled word, or a compound-word error such as `alot → a lot`. A wrong suggestion from the engine is still a detection; suggestion accuracy is reported separately.
4. Grammar: agreement, tense, articles, pronouns, homophones, contractions, modal + `of`, repeated words, and so on.
5. Clarity: wordiness and plain-language rules such as `in order to → to` or `prior to → before`.
6. Style: clichés, punctuation polish, standard-form preferences and the user's style-guide category.
7. Punctuation issues that the engine classifies as `Style` (for example `!! → !`) are labelled `Style` with `"tag": "punctuation"`.
8. Clean controls must not contain intended errors. They include numbers, currencies, dates, names, IDs, URLs, email addresses, citations and negation so false flags are visible. If the engine flags a clean control, keep it in the record unless the text genuinely contains an unintended error you introduced.
9. Do not tune labels to match engine output. Fix only clear authoring mistakes (a real accidental error in a clean control, a wrong intended word, a duplicate that over-weights one bug), and record the change in the commit message.
10. US, UK, Canadian, Australian and Indian English test sets: valid regional spelling is never a gold error. Non-US/UK variants are probes because Pencraft has only US and UK engines.

## Scoring rules (implemented in `desktop/scripts/eval-corpus.ts`)

- Normalisation: curly quotes, dashes and ellipsis become ASCII; whitespace is collapsed. Originals are compared case-insensitively; a gold span matches an actual span when they are equal or one is inside the other.
- **Flagged (detection):** a gold issue matched by an unused engine issue covering the same original span, whatever suggestion is offered. This is the recall/precision basis.
- **Exact suggestion:** a detection whose replacement equals the gold replacement (case-insensitive), or an entry in `accept`.
- **False positive:** an engine issue not matched to any gold issue. A detected typo with a wrong suggestion is not a false positive; it counts as a wrong suggestion instead.
- **Missed:** a gold issue with no matching engine issue.
- **Clean control pass:** a passage with `expected: []` and zero engine issues.
- **Suggestion accuracy:** exact suggestions divided by detections.
- **Category agreement:** detections whose engine category equals the gold category.
- Matching is one-to-one and greedy, preferring an exact-suggestion match before an overlapping span with a different suggestion.
- The runner exits non-zero only for malformed corpus files or script errors, not for low scores.

## How to run

From the repository root:

```sh
cd desktop
npm run fetch:assets      # once per checkout: downloads the six pinned core packs (not committed)
npx esbuild scripts/eval-corpus.ts --bundle --platform=node --format=esm \
  --outfile=scripts/.eval-corpus.mjs \
  --external:harper.js --external:harper.js/* --external:hunspell-asm --external:diff
node scripts/.eval-corpus.mjs
```

Optional flags: `--only english`, `--only multilingual`, `--no-docs`, `--corpus <dir>`, `--out <dir>`. The run is offline and deterministic apart from the timestamps and latency fields. It writes:

- `tests/corpus/results/baseline-english.json`
- `tests/corpus/results/baseline-multilingual.json`
- `docs/evidence/benchmark.md`
- `docs/evidence/multilingual.md`

## How to add cases

1. Add one JSON object per line to the right `english/<file>.jsonl` or `multilingual/<lang>.jsonl` (UTF-8, no trailing commas). Keep IDs unique.
2. Follow `schema.json` and the gold-label rules above. Use an existing register and dialect, or add a new file named `<register>.jsonl` under `english/` (the runner picks up every `*.jsonl` file there).
3. Run the evaluator. Malformed rows fail with the file and line number. Review the new mismatches in the generated Markdown; fix genuine authoring mistakes, do not relabel engine errors as gold.
4. Commit the corpus change and the regenerated results together so the evidence stays traceable.

## Inventory and results

See [`docs/evidence/qa-corpus.md`](../../docs/evidence/qa-corpus.md) for the current counts and limits, and [`docs/evidence/benchmark.md`](../../docs/evidence/benchmark.md) / [`docs/evidence/multilingual.md`](../../docs/evidence/multilingual.md) for the latest scores.

## Authorship and privacy

- All passages and cases are synthetic and were written for this repository by the Pencraft team/AI worker. No part is copied from copyrighted sources.
- There has been no blinded human review or native-speaker review; "gold" means the project's intended answer, not an external benchmark.
- Security fixtures use obviously fake `PC-CANARY-…` tokens. Never replace them with real passwords, card numbers, one-time codes or personal data.
