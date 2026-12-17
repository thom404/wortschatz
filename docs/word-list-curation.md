# Word-list curation

The game accepts strict membership in the vendored `enz/german-wordlist`
([ADR-0001](adr/0001-word-list-source-and-packaging.md)). That list is a
Scrabble-style game list, not a lexicographic authority, so a small number of
foreign-language forms, proper nouns/toponyms and abbreviations slip through.
The **Exclusion list** removes known-invalid entries without replacing the
source and without over-pruning real German vocabulary.

## Policy

Exclude:

- non-German-language forms (`Bébé`, `Pokémon`, `Šeqel`);
- proper nouns, toponyms and surnames (`Nouméa`, `Bingen`, `Schulte`);
- abbreviations (`Pkw`, `IBAN`, `CMOS`).

Keep:

- German loanwords that Duden accepts (`Café`, `Cliché`, `Coupé`);
- real umlauts and `ß`, with no `ae/oe/ue/ss` aliasing;
- dated, regional and archaic forms, and rare inflections — these are out of
  scope for this curation pass.

A human (maintainer/native speaker) adjudicates every entry. The audit only
proposes candidates; it never auto-excludes by heuristic.

## Reviewed batches

- **First batch (#107).** The mechanism plus the clear-cut entries: obvious
  proper nouns/toponyms/surnames, brands, abbreviations and foreign forms.
- **Second batch (#114).** The borderline tail. Each of the four audit groups
  was adjudicated against the policy: every flagged candidate was either
  excluded (the lines under the `Second reviewed batch (#114)` heading in
  `packages/server/word-exclusions.txt`) or deliberately retained. The diff is
  the review artefact, and `word-list-curation.test.ts` pins the decisions
  end-to-end against the real list.

A flag is not a verdict, and the second batch records that explicitly:

- The upstream blacklist also contains valid German imperatives and inflected
  forms (`Grins`, `Hänsel`, `Kant`, `Brecht`, `Aalst`, `Beate`, `Jauch`), so
  blacklist membership alone never justifies removal.
- The abbreviation-pattern group is dominated by ordinary short nouns
  (`Akt`, `Bär`, `Uhr`, `Zug`), not abbreviations.
- The inner-uppercase group also contains German common nouns
  (`Latex`, `Intercity`, `MacGuffin`).
- Non-German codepoints are a review flag, not a rule: Duden loanwords such as
  `Café`, `Cliché`, `Coupé`, `Rosé`, `Soufflé`, `Matinée`, `Varieté`,
  `Soirée`, `Gulyás`, `Csárdás`, `Négritude`, `Omertà`, `Pietà`, `Podestà`
  and `Shōgun` stay accepted. Only forms that are languages, peoples, places or
  plain English tokens were removed.

## Banned word list

The **Banned word list** ([ADR-0033](adr/0033-banned-word-list.md)) is the
separate content-policy subtraction from the same raw list. It covers
group-directed slurs against origin/ethnicity/nationality,
religion/worldview, sexual orientation/gender identity and
disability/chronic illness, including historic compounds such as
`Negerkuss`, `Negerbrot` and `Zigeunerpilz*`. General insults, sexualized or
sexist insults and everyday vulgarity stay accepted by policy, as do neutral
identity terms, medical/national stem uses and the documented morpheme-boundary
controls. This is not the **Exclusion list**: it blocks content, not linguistic
invalidity, and its policy is kept independently pinned.

**Reviewed first batch (#331).** The signed-off 123 exact forms:
68 Herkunft/Ethnie/Nationalität, 9 Religion/Weltanschauung, 30 sexuelle
Orientierung/Geschlechtsidentität and 16 Behinderung/chronische Krankheit.
The provenance header travels inside the asset.

Committed assets, beside the Exclusion list:

- `packages/server/banned-words.txt` — the **Banned word list**: one
  NFC-lowercase exact entry per line, blank lines and `#` comments ignored,
  deduped and validated; every entry must exist in `words`.
- `packages/server/banned-word-stems.txt` — the reviewed stem probe, one
  `<stem><TAB><mode>` line per stem. `prefix` matches a word's start; `word`
  matches anywhere and is used only for reviewed safe stems so embedded
  compounds such as `Kongoneger`/`Nickneger` are swept without over-matching.
  Stems generate review candidates and guard completeness; they never
  auto-exclude.
- `packages/server/banned-word-keeps.txt` — explicit stem-sweep exceptions.
  Audit-and-guard-only; never loaded at runtime.

Both the Banned word list and the Exclusion list are subtracted in
`rawLinesToWords` at the single ingestion seam, so the DAWG build, the server
loader and the dev fallback cannot diverge. The one build-generated artifact is
shared by the server and **Solo mode**, so banned words are ordinary invalid
words in both authorities — never accepted, enumerated or revealed — and are
rejected with the generic invalid-word feedback. A stale or mistyped banned
entry fails the build/load loudly. The candidate source files remain **audit
inputs, never runtime assets**; nothing in them reaches the DAWG, server or
Solo client.

The default suite guard (`banned-words.test.ts`) reads the committed raw list,
Banned word list, keep list and stem file and fails if any raw form matching a
reviewed stem is neither banned nor explicitly kept. Malformed stem lines and
stale banned/keep entries fail loudly.

### Pin-bump adjudication

When bumping the `enz` word-list pin:

1. Run `npm test`. The guard fails on every raw form matching a reviewed stem
   that is not yet classified.
2. Run `npm run audit-words` to inspect the new stem-probe and candidate
   matches in the `profanity-candidates` group.
3. Adjudicate each failing form into `banned-words.txt` or
   `banned-word-keeps.txt`, or update a stem line when the reviewed family
   changes.
4. Update the word-list pin note in this guide and re-run `npm test`,
   `npm run audit-words` and `npm run build`. The diff plus a passing suite is
   the review artefact; there is no committed audit-report snapshot.

## Asset

`packages/server/word-exclusions.txt` is the committed Exclusion list:

- one entry per line, NFC-normalized and lowercase (the list's canonical form);
- blank lines and lines starting with `#` are ignored;
- entries are deduped and validated when read;
- every entry must be present in `words`, otherwise the build and the dev
  fallback fail loudly.

Subtraction happens in `rawLinesToWords` (`packages/server/src/dictionary/index.ts`),
the single ingestion seam shared by the DAWG build, `createDictionary` and the
dev fallback loader. The raw list and its checksum are untouched.

## Audit

Build first, then run the audit:

```sh
npm run build
npm run audit-words
# or: node --experimental-strip-types packages/server/scripts/audit-word-list.ts
```

The audit is deterministic and offline. It reads the vendored list, the
Exclusion list, the vendored upstream `enz` `blacklist`
(`packages/server/data/enz-blacklist`, SHA-256
`7feaaed9b39473f01de967caf2da7e3f5cf34a2dad49fb6a5d5b6840d51acf68`) and the two
banned-word candidate sources:

- `packages/server/data/ldnoobw-de` — LDNOOBW `de`, verbatim and unsubsetted,
  66 entries (SHA-256
  `ebe44d7772897390e27f7bec412fdcdf0efc294e4db157f8487c4cd8d4fabd55`);
- `packages/server/data/hatecheck-de-slurs` — the Multilingual HateCheck
  (German) token index, one `case id <TAB> target group <TAB> form` row per
  attested form, 522 forms in 14,864 rows (SHA-256
  `f7b78480c18bd4abc631f8d3118436aa4ffeea723dafc576436b969ae0c6ba7b`).

Both candidate files are **audit inputs, never runtime assets**: nothing in
them reaches the DAWG, the server or the Solo client. They feed the Banned word
list curation (#331); only that reviewed list is ever subtracted at the
ingestion seam. Their checksums are asserted at the top of the run, so a
tampered or stale copy fails loudly. Licence notes:
[`licences/ldnoobw-de.md`](licences/ldnoobw-de.md) and
[`licences/hatecheck-de.md`](licences/hatecheck-de.md).

Full-list runs are ad hoc, like `board-sim`, and stay out of the default
`vitest` run. Re-running produces the same grouped report, so reports can be
diffed.

Groups, in report order:

1. **upstream-blacklist** — normalized entries present in upstream's own
   blacklist. This is the strongest seed because upstream already rejected them.
2. **non-german-codepoints** — entries containing anything outside
   `a-zäöüß`. This is a review flag, not a rule: `Café` and `Cliché` must stay.
3. **abbreviation-patterns** — a leading uppercase pair (upstream's
   `verify.sh` rule) or a capitalised token of at most three letters
   (e.g. `Pkw`, `Dax`, `Ufo`).
4. **input-anomalies** — inner uppercase (e.g. `JavaScript`) and raw-list
   ordering violations under German collation, mirroring the remaining
   upstream `verify.sh` invariants.
5. **profanity-candidates** — accepted forms present in the two candidate
   sources, matched **exactly** after NFC-lowercase, plus accepted forms
   matched by the reviewed stem probe (`banned-word-stems.txt`). This is the
   seed for the Banned word list (#331), not a verdict: it also contains
   ordinary words the hateful sentences happen to use (`ich`, `hasse`,
   `menschen`) and neutral entries both sources carry (`bonze`, `nackt`). The
   stem probe obeys the stem file's `prefix`/`word` modes and never
   auto-excludes; the classified default-suite guard remains the evidence.

## Reviewing a candidate

1. Run the audit.
2. Decide each candidate against the policy above. Unsure cases stay accepted
   for a later pass; lean on Duden for loanwords.
3. Add the normalized entry to `packages/server/word-exclusions.txt` under the
   matching comment heading.
4. Re-run the audit and `npm test`. A stale or mistyped entry makes the run
   fail instead of lingering silently.
