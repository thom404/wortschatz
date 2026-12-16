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
   sources, matched **exactly** after NFC-lowercase. This is the seed for the
   Banned word list (#331), not a verdict: it also contains ordinary words the
   hateful sentences happen to use (`ich`, `hasse`, `menschen`) and neutral
   entries both sources carry (`bonze`, `nackt`). It matches no stems, prefixes
   or substrings — stem expansion is [Decide the completeness guard after the
   stem probe](https://github.com/thom404/wortschatz/issues/332)'s decision.

## Reviewing a candidate

1. Run the audit.
2. Decide each candidate against the policy above. Unsure cases stay accepted
   for a later pass; lean on Duden for loanwords.
3. Add the normalized entry to `packages/server/word-exclusions.txt` under the
   matching comment heading.
4. Re-run the audit and `npm test`. A stale or mistyped entry makes the run
   fail instead of lingering silently.
