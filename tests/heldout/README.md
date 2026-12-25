# Held-out language corpus and security canaries

An independent test set for the built-in offline checker, written from scratch for candidate 2.2.0. It is separate from the tuning corpus in [`tests/corpus`](../corpus). The first run used the unchanged engine and found real defects; those defects were then fixed in the engine and the corpus, gold labels and evaluator rules were not changed. The results in `docs/evidence/heldout-corpus.md` are the after-fix run, and the file records the first-run numbers as history.

## Layout

```
tests/heldout/
├─ README.md                         this file
├─ run.sh                            builds and runs everything, then writes the evidence file
├─ run-security.ts                   security/privacy canary checks against the real checker
├─ build-report.mjs                  validates gold strings and writes docs/evidence/heldout-corpus.md
├─ corpus/
│  ├─ english/heldout-issues.jsonl   62 synthetic English passages with 62 gold issues
│  ├─ english/heldout-clean.jsonl    64 clean English controls (no intended errors)
│  ├─ english/dialect-controls.jsonl 14 dialect, proper-name and code-adjacent clean probes
│  ├─ multilingual/{de,es,fr,it,nl,pt}.jsonl  6 cases per language (36 total)
│  └─ security/canaries.jsonl        26 fake canary / structured-token fixtures
└─ results/                          JSON reports written by run.sh
```

All text is synthetic. Security fixtures use fake `PC-CANARY-…` markers or clearly fictional structured values (test card number, fake IBAN, sample hash, example domains). No real secrets, personal data, copyrighted passages or network calls are used.

## What is measured

- English and multilingual scores come from the unchanged `desktop/scripts/eval-corpus.ts` evaluator (same matcher and scoring as the project QA corpus): per-category precision/recall/F1, suggestion accuracy, clean-control false flags, missed gold issues, wrong suggestions, false positives, warm latency mean/p50/p95, and separate dialect probes.
- Security canaries come from `run-security.ts`: zero network calls, no canary in console output, checker notes or the temporary user-data directory, exact issue spans, and no suggestion overlapping structured tokens (email, URL, UUID, fake card, IBAN, hash, MAC, timestamp, version, file path, DOI, code identifier, phone, ticket key).
- Gold strings are validated as exact substrings of their passage before the report is written.

## Run

From the repository root:

```sh
cd desktop && npm run fetch:assets && cd ..   # once per checkout if language-packs are empty
sh tests/heldout/run.sh
```

The script needs `desktop/node_modules` (esbuild, harper.js, hunspell-asm). It writes:

- `tests/heldout/results/baseline-english.json`
- `tests/heldout/results/baseline-multilingual.json`
- `tests/heldout/results/security-canaries.json`
- `docs/evidence/heldout-corpus.md` (tables, false-positive/miss lists and checker findings)

It exits non-zero when a security fixture or the report builder fails. The current run exits 0 (26/26 security fixtures pass); all output files are still written when a fixture fails.

## Limits

- Gold labels are project-authored synthetic sentences with no native-speaker or independent reviewer; "gold" means the intended answer, not an external benchmark.
- Only the offline engine is tested (no AI engine, desktop UI, extension, Cloud or native apps).
- Latency is measured in this Linux sandbox, not on Windows or macOS.
- The first run was against the unchanged engine. The defects it found were then fixed in the engine, so the after-fix numbers are not a blind held-out result. A fresh held-out set is needed to test future engine changes without that feedback. Findings, fixes and remaining limits are in the evidence file.
