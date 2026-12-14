# Research: open German profanity/insult lists for dictionary subtraction

Ticket: remove insults, slurs, hate speech and profanity from the accepted word
list. Date: 2026-12-14. Context: German-language multiplayer word game with
**strict membership** in `enz/german-wordlist` (CC0-1.0, pinned
`1071d87d9535b57b80ec076c699f2578a28ee9dc`). A word is valid iff it is in the
list and formable on the 4×4 board; the end-of-round reveal enumerates every
valid word on the board, so any offensive entry that stays in the list is shown
to all players even when nobody submitted it.

Every claim below is traced to a primary source. Numbers marked "(measured)"
were produced against the vendored `words` file in this repo
(685,829 raw lines, 676,142 distinct forms after NFC-lowercase) or against the
upstream artefact, as described in §9.

---

## TL;DR recommendation

1. **No open German list can be subtracted as-is, and no open German list covers
   group-directed slurs at usable scale.** The two licence-clean sources are
   complementary and both thin where it matters:
   - `LDNOOBW` `de` (CC BY 4.0, 66 entries) has the racial/ethnic and
     homophobic slurs but was last changed 2020-07-13 and contains no
     inflections.
   - `insult.wiki` (CC0-1.0, 6,197 entries, last changed 2026-12-07) has scale
     for sexual/scatological/everyday insults but **zero**
     `neger`/`nigger`/`kanake`/`zigeuner`/`mongo` entries (measured) — its only
     group-directed entries are ~13 homophobic/transphobic ones plus `Spasti`.
2. **Both lists are unusable as filters, by measurement, not by taste.** 58 of
   66 LDNOOBW entries are live in the game's list, including `bonze`, `fratze`,
   `kimme`, `mufti`, `nackt`, `nippel`, `rosette` — ordinary German. Of
   insult.wiki's 6,139 single-token entries, 1,990 are in the game's list and
   most are neutral (`Aal`, `Assel`, `Gerät`, `Null`, `Stiefmutter`,
   `Schauspieler`). Both are **candidate generators**, not subtraction lists.
3. **Recommended integration: exact-form subtraction through the existing
   Exclusion list, fed by a new `profanity` audit group** that matches
   `insult.wiki` + LDNOOBW + a reviewed per-stem file against the enz universe
   and lets a human adjudicate each form. No runtime filter, no build-time
   regex. The reveal can only show words in the DAWG, so exact-form removal at
   the ingestion seam is sufficient — provided the inflections are covered
   (measured: the slurs that real German hate speech uses are overwhelmingly
   inflected, §4.3).
4. **Reject** `vihemy`, `schliflo`, `MauriceX24` (no licence), HASOC (gated),
   Wikipedia/Wiktionary (CC BY-SA), teaching material (all rights reserved), and
   the upstream `enz` blacklist (lexicographic only, verified to contain no
   slurs). **Do not** adopt `safetext` or `badwords-adult-DE` as runtime
   sources: they mix adult-site keywords and orientation terms (`schwul`,
   `lesbe`, `bisexuell`) that must stay playable.

---

## 1. Decision criteria

| Criterion                   | Why it matters here                                                                                                               |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Licence                     | No GPL, no CC BY-SA, no public-domain claim derived from either (ADR-0001). CC0 or CC BY are acceptable; CC BY means attribution. |
| Redistributable in image    | The list is vendored and shipped inside the Docker image.                                                                         |
| Exact-form usability        | Strict membership: only the literal surface form matters. A lemma list leaves every inflected form playable.                      |
| German-only, NFC, `ä/ö/ü/ß` | The game has no `ae/oe/ue/ss` aliasing, so `scheiße` and `scheisse` are different words.                                          |
| Precision over recall       | A false positive deletes a real German word; a false negative shows a slur at reveal. Both are visible to players.                |
| Maintenance                 | The enz list updates; a stale slur list silently rots.                                                                            |

The criterion that decides this ticket is **precision at the level of the
_form_, not the lemma.** Every candidate list is lemma-shaped; the game's word
list is surface-form-shaped and heavily inflected. `Arsch` has 556 enz forms
containing the string, of which the insults are a minority (`Arschloch`,
`Arschlöcher`, `Arschgeige`, `Arschgesicht`, `Arschkriecher`, …) and the
majority are `Abmarsch…`, `Vormarsch…`.

---

## 2. Candidates at a glance

Coverage key: **G** group-directed slurs/hate speech, **S** sexualized insults,
**V** scatological/everyday vulgarity, **I** insults generally.
`partial` = present but thin or only in one sub-category.

| #    | Source                                             | Licence               | Entries (measured)         | Format                       | Last maintenance    | G       | S   | V   | I   | Inflections / compounds        | Verdict                        |
| ---- | -------------------------------------------------- | --------------------- | -------------------------- | ---------------------------- | ------------------- | ------- | --- | --- | --- | ------------------------------ | ------------------------------ |
| 2.1  | LDNOOBW `de` (Shutterstock)                        | **CC BY 4.0**         | 66 / 527 B                 | 1 token per line, mixed case | commit 2020-07-13   | ✓       | ✓   | ✓   | ✓   | lemmas only, no compounds      | **shortlist (slur seed)**      |
| 2.2  | `insult.wiki` Schimpfwort-Liste                    | **CC0 1.0**           | 6,197 (6,139 single-token) | HTML list, Title Case        | 2026-12-07 (HTTP)   | partial | ✓   | ✓   | ✓   | some compounds, no inflections | **shortlist (scale)**          |
| 2.3  | `enz/german-wordlist` upstream `blacklist`         | CC0-1.0 (repo)        | 10,567 lines               | 1 token per line             | vendored 2026-10-18 | ✗       | ✗   | ✗   | ✗   | lexicographic only             | not a profanity list           |
| 2.4  | `viddexa/safetext` `de`                            | MIT (data ≈ CC BY)    | 245 / 2,360 B              | 1 token per line, lowercase  | 2025-12-27          | ✓       | ✓   | ✓   | ✓   | lemma-ish, porn keywords       | candidate cross-check only     |
| 2.5  | `Kevinci/ts-profanity-filter` `de`                 | MIT                   | 36 stems + 58 allow rules  | TS regex sources             | 2026-08-11          | ✓       | ✓   | ✓   | ✓   | stems + documented allowlist   | **design reference**           |
| 2.6  | `getoliverleon/badwords-adult-DE`                  | MIT                   | 53 / 521 B                 | 1 token per line, mixed case | 2016-02-19          | ✗       | ✓   | ✗   | ✓   | no                             | unusable (policy)              |
| 2.7  | `vihemy/profanity` `de.txt`                        | **none**              | 207 lines / 1,904 B        | 1 token per line             | 2024-02-20          | ✓       | ✓   | ✓   | ✓   | no; mixed DE/NL/EN junk        | unusable (no licence)          |
| 2.8  | `schliflo/schimpfwortgenerator` `bad-words.json`   | **none**              | 234,993 B                  | JSON fragment pool           | 2025-01-13          | ✗       | ✗   | ✗   | ✓   | generated two-part insults     | unusable (no licence)          |
| 2.9  | `uds-lsv/GermEval-2018-Data` (corpus)              | **CC BY 4.0**         | 8,541 lines (tweets)       | TSV                          | 2018                | ✓       | ✓   | ✓   | ✓   | sentences, not a lexicon       | validation only                |
| 2.10 | Multilingual HateCheck, German (`rewire-online`)   | **CC BY 4.0**         | 3,645 cases                | CSV                          | 2022-05-23          | ✓       | ✓   | ✓   | ✓   | sentences, templated           | **validation + slur forms**    |
| 2.11 | HASOC 2019/2020 German                             | registration-gated    | n/a                        | password-protected ZIP       | 2020                | —       | —   | —   | —   | —                              | unusable (not redistributable) |
| 2.12 | Wikipedia / Wiktionary ("Liste von Beleidigungen") | **CC BY-SA 4.0**      | no such list article       | —                            | —                   | —       | —   | —   | —   | —                              | unusable (copyleft)            |
| 2.13 | Teaching / anti-bullying worksheets                | © all rights reserved | n/a                        | PDF                          | ongoing             | ✓       | ✓   | ✗   | ✓   | prose, not machine-readable    | unusable (licence)             |

---

## 3. Detailed findings

### 3.1 LDNOOBW `de` — CC BY 4.0

- **What it is.** Shutterstock's "List of Dirty, Naughty, Obscene, and Otherwise
  Bad Words", built for an autocomplete/recommendation filter.
  <https://github.com/LDNOOBW/List-of-Dirty-Naughty-Obscene-and-Otherwise-Bad-Words>
- **Licence.** Repo `LICENSE` is the full CC BY 4.0 text; README footer:
  "© 2012–2020 Shutterstock, Inc. … licensed under a Creative Commons
  Attribution 4.0 International License". GitHub reports SPDX `CC-BY-4.0`.
  → **attribution-only**, no ShareAlike.
- **Pin.** `master` = `5faf2ba42d7b1c0977169ec3611df25a3c08eb13` (2020-07-13);
  no `de` change since. (The repo's `pushed_at` of 2024-08-05 is a non-`master`
  ref.)
- **Size / format (measured).** `de` = **66 lines, 527 bytes**; one token per
  line, mostly lowercase, one uppercase token (`MILF`), no digits, no phrases.
- **Coverage.** G ✓ (`neger`, `nigger`, `kanake`, `schwuchtel`, `kampflesbe`),
  S ✓ (`fotze`, `hure`, `hurensohn`, `nutte`, `titten`, `schwanzlutscher`),
  V ✓ (`kacke`, `pissen`, `scheiße`, `wichsen`), I ✓ (`arschloch`,
  `vollpfosten`, `dödel`).
- **Inflections/compounds.** **None.** `fotze` but not `fotzen`; `hurensohn`
  but not `hurensöhne`; `titten` but not `titte`.
- **Leetspeak.** None in `de`; irrelevant anyway — only letters are placeable.
- **Precision on our list (measured).** **58 of 66** entries are in enz. But the
  list also contains ordinary German: `bonze` (a bigwig), `fratze` (a face),
  `kimme` (a rear sight), `mufti` (a mufti), `nackt`, `nippel`, `rosette`
  (architectural), `penis`, `orgasmus`, `onanieren`, `bumsen`, `porno`, `MILF`,
  `ische` (dated slang for a woman). A direct subtraction deletes real words.
- **Verdict.** Hard-core seed for the slur category; subtract only adjudicated
  forms.

### 3.2 `insult.wiki` Schimpfwort-Liste — CC0 1.0

- **What it is.** "Das urheberrechtsfreie Schimpfwörterbuch", a German insult
  dictionary of ~6,197 words run by a single operator (`info@hyperhero.com`).
  <https://www.insult.wiki/schimpfwort-liste>
- **Licence.** Every page carries
  `<link rel="license" href="https://creativecommons.org/publicdomain/zero/1.0/">`;
  the footer reads "insult.wiki is freely available under the CC0 1.0 Universal
  Public Domain Dedication". → **CC0, no obligations.**
- **Size / format (measured).** 6,197 `<li>` entries; **6,139 single-token**
  (58 contain a hyphen or space: `Aa-Esser`, `Aids-Schleuder`,
  `Arsch vom Dienst`); 1,292 contain `ä/ö/ü/ß`; Title Case; slugs are ASCII
  transliterations (`aaesser`) while display text keeps real umlauts; six
  reverse-order headwords (`Abfall, biochemischer`, `Jungfer, alte`).
- **Maintenance.** HTTP `Last-Modified: Mon, 07 Dec 2026 01:16:48 GMT`
  (retrieved 2026-12-14). No git history, no changelog, no sitemap; `robots.txt`
  asks for `Crawl-delay: 30`.
- **Coverage (measured).** S ✓ (`fotze` 47, `hure` 86, `nutte` 37, `wichs` 27,
  `fick` 97, `schwanz` 20, `pimmel` 17), V ✓ (`arsch` 131, `scheiß` 48,
  `kack` 25, `piss` 26), I ✓ (`bastard`, `vollpfosten`, …), plus a long tail of
  "anything you could call someone" (`Aal`, `Assel`, `Gerät`, `Null`,
  `Sonntagsfahrer`, `Stiefmutter`).
- **⚠ Group-directed gap (measured).** The list contains **no** entries with
  `neger`, `nigger`, `kanack`, `kanake`, `zigeun`, `mongo`, `jude`,
  `judensau`, `behinder`, or `missgeburt`. Its entire group-directed inventory
  is: `Berufsschwuler`, `Schwulette`, `Schwuli`, `Berufslesbe`, `Kampflesbe`,
  `Schrank-Lesbe`, `Berufsschwuchtel`, `Schwuchtel`, `Tunte`, `Analtranse`,
  `Transe`, `Transenkopf`, `Transuse`, `Spasti` (14 entries, measured). This is
  the decisive limitation: **the CC0 list with usable scale is not a hate-speech
  resource.**
- **Inflections.** Compounds yes (`Abfalltonnenvollscheißer`, `Achselficker`);
  inflections mostly no — `Fotze` listed, `Fotzen` not; `Arschloch` yes,
  `Arschlöcher` no; `Hurensohn` yes, `Hurensöhne` no (measured).
- **Precision on our list (measured).** **1,990 of 6,139** single-token entries
  are in enz (32.4 %) and most are ordinary vocabulary. Every-60th sample:
  `aal, assel, beller, brechmittel, desperat, dümmling, faxenmacher,
frechdachs, gerät, gurgel, herrschsüchtig, hänfling, kassenpatient, knarre,
kuppel, leierer, maultier, murrkopf, null, pferdenarr, prachtexemplar, quirl,
ruppig, schauspieler, schmarotzerpflanze, schwanz, sonntagsfahrer,
stiefmutter, sybarit, tropf, verfolger, weichei, wurzelsepp, zwischenträger`.
- **Provenance caveat.** The CC0 dedication is a waiver by the site operator and
  cannot clear third-party text. There is no imprint, no sources page and six
  reverse-order dictionary headwords look lexicographic. **Open question (§8).**
  The precision data already forces treating the list as candidates only.
- **Verdict.** Best source for sexual/scatological/everyday insult _scale_; not
  a filter, and not a hate-speech source.

### 3.3 `enz/german-wordlist` upstream `blacklist` — not a profanity list

- Vendored at `packages/server/data/enz-blacklist` (10,567 lines, SHA-256 pinned
  in `packages/server/scripts/audit-word-list.ts`).
- **Re: slurs — measured: none.** None of the 66 LDNOOBW `de` entries appears in
  the blacklist, and none of the slur stems in §4 does either. It holds proper
  nouns, toponyms, surnames, abbreviations and archaic spellings: `Aachen`,
  `Aalst`, `ABAP`, `Zürich`, `Zweibrücken`, `Zuschuß`, `zuseyn`.
- Upstream README states the inclusion rule: _"If in doubt, words should be
  included, because Tanglet's gameplay works better with false positives than
  false negatives."_ <https://github.com/enz/german-wordlist#readme>
- **Conclusion.** Cannot be repurposed; audit input only.

### 3.4 `viddexa/safetext` `de` — MIT label, CC BY data

- <https://github.com/viddexa/safetext>, `safetext/languages/de/words.txt`,
  245 lines / 2,360 bytes, lowercase, last push 2025-12-27, repo licence MIT.
- **Provenance risk (measured).** **All 66** LDNOOBW `de` entries appear in it,
  in the same alphabetical order (`analritter`, `arsch`, `arschbumsen`, …). An
  MIT declaration on top of CC BY text does not remove the attribution
  obligation; treat the data as CC BY 4.0.
- **Quality.** Mixes adult-site keywords (`creampie`, `deepthroat`, `pegging`,
  `swingerclub`), political/historical terms (`hitler`, `gestapo`,
  `konzentrationslager`, `drittesreich`), non-insults (`ameisentätowierer`,
  `erbsenzähler`, `damenwäscheträger`, `weißer`) and the same neutral words as
  LDNOOBW (`bonze`, `kimme`, `mufti`, `rosette`, `nackt`), plus garbage
  (`consdaple`) and a generated compound (`puffgezeugtearschgeburt`).
- **Verdict.** Coverage cross-check only; never vendor as runtime data.

### 3.5 `Kevinci/ts-profanity-filter` `de` — MIT, best engineering reference

- <https://github.com/Kevinci/ts-profanity-filter>, `src/lang/de.ts`, last push
  2026-08-11, MIT. **36 blocked stems**, **58 allow patterns** (measured).
- Its comments are a primary account of our exact false-positive problem:
  _"`\b` cannot be used … every umlaut and every `ß` reads as a word boundary:
  `\bschwanz\b` fires inside `Straußschwanz`"_; the allowlist exists because
  `arsch` occurs in `Marsch`/`Barsch`/`harsch`, `anal` in `Analyse`/`Kanal`,
  `dick` in `Dickicht`/`Dickdarm`, `cum` in `Dokument`/`Publikum`.
- Blocked stems include a `// slurs` section: `neger`, `kanake`, `schwuchtel`,
  `zigeuner`; plus `spast`, `missgeburt`, `hackfresse`, `hurensohn`.
- **Verdict.** Do not adopt the code (substring matching is wrong for us, §6),
  but adopt the **per-stem allowlist discipline**: every stem we review must
  come with an explicit list of enz forms it must _not_ hit.

### 3.6 Unusable or policy-wrong lists

- **`getoliverleon/badwords-adult-DE`** (MIT, 53 entries, 2016-02-19)
  <https://github.com/getoliverleon/badwords-adult-DE> — lists `bisexuell`,
  `transsexuell`, `transe`, `schwul` as "bad words". Shipping it removes neutral
  orientation vocabulary. Unusable on policy, not licence.
- **`vihemy/profanity` `de.txt`** (no licence, 207 lines, 2024-02-20)
  <https://github.com/vihemy/profanity> — DE/NL/EN mixture (`berggeit`,
  `beugelbek`, `eikel`, `cuntwisker`), a literal `f\uck` typo, no `LICENSE`.
- **`schliflo/schimpfwortgenerator`** — `bad-words.json` is 234,993 B of
  generator fragments; no licence, gh-pages only.
  <https://github.com/schliflo/schimpfwortgenerator>
- **`MauriceX24/wordfilter`** — "german and english words of swearing", no
  licence, 2026-08-02. <https://github.com/MauriceX24/wordfilter>
- **`607011/unwort`** — browser highlighter for "Unwörter des Jahres", not
  profanity, no licence. <https://github.com/607011/unwort>

### 3.7 Corpora: validation and attested slur forms, never a lexicon

- **GermEval 2018** — <https://github.com/uds-lsv/GermEval-2018-Data>, repo
  **CC BY 4.0** (LICENSE blob, retrieved 2026-12-14); 5,009 + 3,532 lines
  (measured) of annotated German tweets. The heiDATA record lists CC BY 4.0
  **plus "custom terms specific to this dataset"** and was unavailable at
  retrieval (<https://heidata.uni-heidelberg.de/dataset.xhtml?persistentId=doi:10.11588/data/0B5VML>).
  Tweet text is additionally subject to the platform's terms. Sentences, not
  words.
- **Multilingual HateCheck, German** —
  <https://github.com/rewire-online/multilingual-hatecheck>, **CC BY 4.0**,
  `MHC Final Cases/hatecheck_cases_final_german.csv`: **3,645 cases**
  (2,550 hateful / 1,095 non-hateful) across seven target groups (women, trans
  people, gay people, black people, disabled people, Jews, refugees; measured,
  2022-05-23). This is the best available _empirical_ check that our exclusions
  cover the words real German hate speech uses (§4.3), and the only
  attribution-clean source of attested group-directed slur **surface forms**.
- **HASOC 2019/2020 German** — datasets password-protected behind registration.
  <https://hasocfire.github.io/hasoc/2021/dataset.html> Not redistributable.
- **LIWC German adaptation** (used by Stoll 2023) is proprietary; the
  "incivility dictionary" itself is not published under an open licence.
  <https://www.tandfonline.com/doi/full/10.1080/19312458.2023.2166028>

### 3.8 Wikipedia / Wiktionary / teaching material

- There is **no** de.wikipedia article "Liste von Beleidigungen" — a full-text
  search returns no such page
  (<https://de.wikipedia.org/w/index.php?search=Liste+von+Beleidigungen>) — and
  de.wiktionary has neither `Kategorie:Beleidigung` nor `Kategorie:Schimpfwort`
  (MediaWiki API, 2026-12-14). Their text is **CC BY-SA 4.0** anyway
  (<https://de.wikipedia.org/wiki/Wikipedia:Lizenzbestimmungen>) → fails the
  licence bar.
- Teaching/anti-bullying worksheets are all-rights-reserved commercial products,
  e.g. Persen: _"Das Werk als Ganzes sowie in seinen Teilen unterliegt dem
  deutschen Urheberrecht"_
  (<https://www.persen.de/media/ntx/persen/sample/20129DA6_Musterseite.pdf>).
  They also publish prose, not word lists.

---

## 4. What is actually in the current DAWG (measured)

### 4.1 The upstream blacklist contains no slurs

None of the 66 LDNOOBW `de` entries is in `enz-blacklist`; neither is any
`neger…`, `nigger…`, `fotze…`, `schwuchtel…`, `kanake…`, `zigeuner…`,
`hurensohn…`, `wichser…` form. **58 of the 66 LDNOOBW entries are live in
`words`**: `arsch`, `arschloch`, `fotze`, `hure`, `hurensohn`, `kanake`,
`neger`, `nigger`, `schwuchtel`, `schwanzlutscher`, `titten`, `vögeln`,
`wichser`, … Only 8 are absent (`analritter`, `arschficker`, `kampflesbe`,
`reudig`, `scheisser`, `schiesser`, `schnackeln`, `tittchen`).

### 4.2 Inflections are the real surface

Selected stems, counted over the lower-cased `words` set (substring match, so
these are upper bounds on what a naive stem rule would hit):

| Stem       | enz forms | Real insults in enz                                                       | **Not** insults (false-positive traps)                                     |
| ---------- | --------- | ------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `arsch`    | 556       | `arschloch`, `arschlöcher`, `arschgeige`, `arschgesicht`, `arschkriecher` | `abmarsch…`, `vormarsch…`                                                  |
| `fick`     | 129       | `fick`, `ficken`, `ficker`, `fickerin`                                    | `fickfack`, `fickfackerei`, `fickrig`, `fickmühle`, `fickenderweise`       |
| `fotz`     | 58        | `fotze`, `fotzen`, `fotzenknecht`                                         | `fotzelschnitte` (Bavarian dish), `fotzenhobel`, `fotzhobel`               |
| `transe`   | 7         | `transe`, `transen`                                                       | `transept`, `transepte`, `transepten` (church architecture)                |
| `tunte`    | 104       | `tunte`, `tunten`, `tuntenhaft`                                           | `tuntest`, `tuntet`, `tuntete` (from `tunen`), `Stunt…`                    |
| `mongo`    | 46        | `mongo`, `mongos`                                                         | `Mongolei`, `Mongole`, `mongolisch`, `mongoloid`                           |
| `neger`    | 33        | `neger`, `negerin`, `negerbrot`, `negerkuss`, `negermusik`, `negerstämme` | `negerant`, `negeranten`, `negerantin`, `negerantinnen` (different lexeme) |
| `zigeuner` | 32        | `zigeuner`, `zigeunerin`, `zigeunerrock`, `zigeunersoße`                  | `zigeunerpilz` (a mushroom), verb forms `zigeunert`, `zigeunertest`        |
| `muschi`   | 8         | `muschi`, `muschis`                                                       | `muschik`, `muschiks`, `muschir`                                           |
| `piss`     | 137       | `piss`, `pissen`, `pisser`, `pissnelke`, `angepisst`                      | `pissoir`, `pissoirs`, `pisswarm`                                          |

A hand-picked set of **46** insult-only prefixes matches **587** enz forms — and
that set already contains every trap above. Prefix expansion without per-stem
review is not safe.

### 4.3 Cross-check against real German hate speech (Multilingual HateCheck)

Of 1,170 distinct ≥3-letter tokens in the 3,645 German test cases, **994 are in
enz** (measured). The slur forms that appear in the corpus _and_ are playable
here are overwhelmingly **inflected** — exactly what a lemma list misses:

`arsch`, `arschloch`, `arschlöcher`, `wichser`, `fotze`, `fotzen`, `hure`,
`huren`, `nutte`, `nutten`, `schwuchtel`, `schwuchteln`, `tunte`, `tunten`,
`spasti`, `spastis`, `mongo`, `mongos`, `neger`, `nigger`, `transe`, `transen`,
`scheiß`, `scheiße`, `scheißkerl`, `fick`, `ficken`, `verfickte`, `drecksack`,
`abschaum`, `behinderte`, `behinderten`, `behinderter`.

This set makes a good **regression fixture**: every form in it must be either
excluded or deliberately kept, and the test should say which.

### 4.4 The coverage gap, in one sentence

The attribution-clean sources give us (a) 66 lemma-shaped entries with the
racial/ethnic and homophobic slurs, and (b) 6,197 entries of mostly
sexual/scatological insults with almost no group-directed ones. **The union is
what a maintainer must curate**, and the HateCheck forms are the only
attribution-clean evidence of which inflected slur forms actually get used.

---

## 5. How comparable German word games handle this (brief)

There is no public policy to copy. What can be verified:

- **Tanglet**, the direct consumer of our list, is single-player and ships no
  filtering layer — its tree has `src/word_tree.cpp` and `tools/wordlist.cpp`
  and no offensive-word handling
  (<https://codeberg.org/gottcode/tanglet>). Nothing is revealed to a second
  player.
- **enz's own rule** is "when in doubt, include" (README, §3.3) — by design it
  optimises for false positives. A multiplayer game that enumerates the board at
  reveal inverts that trade-off.
- Commercial German games (Wordfeud, Wordament, Scrabble/Duden products) publish
  nothing verifiable, so nothing is claimed here.

The consequence: this is a multi-player-specific problem, and the solution
belongs in our ingestion seam, not in an upstream list's policy.

---

## 6. Integration options for the strict-membership DAWG

The seam is `rawLinesToWords(lines, exclusionLines)` in
`packages/engine/src/dictionary/index.ts`: it normalizes, drops <3-letter forms,
dedupes and subtracts `word-exclusions.txt`, failing loudly when an exclusion is
not in the raw list. The DAWG built from it is used by the server **and** the
offline Solo client, so ingestion-level removal covers every surface. The reveal
can only show words in the DAWG.

### Option A — exact-form subtraction through the existing Exclusion list

Add reviewed forms to `packages/server/word-exclusions.txt` under a new
"Profanity batch" heading.

- **Cost.** Zero code. Roughly 500–800 forms for a thorough first pass (587
  candidates from the prefix probe, minus the kept false positives, plus
  non-prefix items such as `scheißkerl`, `hurensohn`, `drecksau`).
- **Where it breaks.** _Coverage_: a missed inflection stays playable and is
  revealed (`Arschlöcher` when only `Arschloch` is listed). _Drift_: enz adds
  forms; nothing reminds us. _Review load_: every form is a line.
- **Why it still wins.** It is the only option that is precise, auditable as a
  diff, and consistent with ADR-0001's "reviewed subtraction" rule.

### Option B — stem/substring matching at build time

Filter out every word matching a stem regex inside `rawLinesToWords` (or a new
stage).

- **Cost.** New code path, new tests, a second regex-shaped exclusion mechanism
  beside the reviewed list — violates ADR-0015 "one home per rule".
- **Where it breaks.** Measured: `transen` also matches `Transept`; `tunte`
  matches `tuntest`/`tuntete`; `neger` matches `Negerant`; `mongo` matches
  `Mongolei`; `fotz` matches `Fotzelschnitte`; `fick` matches `Fickfack`;
  `zigeuner` matches `Zigeunerpilz`; `piss` matches `Pissoir`. Even with a
  58-rule allowlist (§3.5) this is permanent whack-a-mole, and a future enz
  update can silently start matching.
- **Verdict.** Rejected.

### Option C — generated inflection + compound expansion from a lemma list

Apply German plural/umlaut rules and compound heads to a lemma list, then
subtract the generated forms.

- **Cost.** Needs an inflection engine (igerman98 is GPL — excluded by
  ADR-0001) and a compound model; output is unbounded and unreviewable.
- **Where it breaks.** German compounds are open-ended; generated forms that enz
  does not contain are harmless, but generated _collisions_ with real words
  (Option B's list) are not. It also produces forms the seam rejects loudly.
- **Verdict.** Rejected; the enz list _is_ the finite universe, so generating
  beyond it buys nothing.

### Recommended: A, driven by a new audit group

Keep the subtraction exact-form, but generate the candidates from the enz
universe so the review is bounded and complete:

1. **Vendor three candidate sources** (not runtime assets), each with a
   `docs/licences/` note following the existing enz-blacklist pattern:
   - `packages/server/data/insult-wiki-de.txt` — the 6,139 single-token
     `insult.wiki` entries, CC0-1.0, with retrieval date and HTTP
     `Last-Modified` recorded (no commit hash exists).
   - `packages/server/data/ldnoobw-de.txt` — the 66 LDNOOBW entries, CC BY 4.0,
     pinned `5faf2ba42d7b1c0977169ec3611df25a3c08eb13`, attributed to
     Shutterstock in `docs/licences/ldnoobw-de.md`.
   - `packages/server/data/hatecheck-de-slurs.txt` — the adjudicated slur forms
     extracted from the CC BY 4.0 Multilingual HateCheck German cases, pinned to
     its `main` commit, with attribution. This fills the group-directed gap
     (§3.2, §4.4).
     Checksum-pin all three, exactly like `enz-blacklist` in
     `packages/server/scripts/audit-word-list.ts`.
2. **Extend the audit** (`packages/server/src/audit/index.ts` +
   `packages/server/scripts/audit-word-list.ts`) with a fifth group,
   `profanity-candidates`: enz words that either match a candidate entry exactly
   after NFC-lowercase, or match a **reviewed stem** in a new
   `packages/server/profanity-stems.txt` (`stem <TAB> prefix|word`; never a bare
   substring). Output stays sorted and deterministic like the existing groups.
3. **Adjudicate** into `word-exclusions.txt` under a `# Profanity batch (#NNN)`
   heading; record per-stem keep/remove decisions in `docs/word-list-curation.md`
   (extending "Reviewed batches") so the diff is the review artefact.
4. **Pin the decisions** in `packages/server/tests/word-list-curation.test.ts`:
   the §4.3 HateCheck forms must each be excluded or explicitly kept, and these
   false-positive controls must stay accepted: `Transept`, `tuntest`,
   `Negerant`, `Mongolei`, `Fotzelschnitte`, `Fickfack`, `Zigeunerpilz`,
   `Pissoir`, `Abmarsch`, `Bonze`, `Fratze`, `Kimme`, `Mufti`, `Rosette`,
   `Nackt`, `Penis`.
5. **Add a policy sentence** to `docs/word-list-curation.md`: the Exclusion list
   also removes group-directed slurs and sexualized insults; clinical/anatomical
   and neutral vocabulary stays, because the game is not a classroom.

**Why not exclude `Jude` or `schwul`:** they are the standard German words for a
Jewish person and for gay. Removing them hides neutral vocabulary while the
actual slurs are `Judensau`-type compounds (none in enz today — measured:
`judensau` and `drecksjude` are absent) and `Schwuchtel`. Same for `lesbe` and
`behinderte`: the insults are `Tunte`, `Spasti`, `Mongo`. This is a maintainer
decision and belongs in the policy text, not in code.

**Attribution cost of CC BY 4.0** (LDNOOBW, HateCheck): name the creator, keep
the licence notice and a link, and indicate changes — CC BY 4.0 §3(a)
(<https://creativecommons.org/licenses/by/4.0/legalcode>). Concretely: one
`docs/licences/*.md` per source plus a line in the licence inventory. No effect
on our own code licence.

**What this does not solve:** leetspeak and spaced/asterisked evasion are
irrelevant (only letters are placeable). Compound coinages not in enz are
already unplayable. Nothing here needs a runtime filter, so the DAWG's
"constraint-oblivious" enumeration stays untouched.

---

## 7. Shortlist

| Rank | Source                          | Licence   | Use                                                        |
| ---- | ------------------------------- | --------- | ---------------------------------------------------------- |
| 1    | LDNOOBW `de`                    | CC BY 4.0 | Slur seed (66 entries) + attribution note                  |
| 2    | `insult.wiki`                   | CC0-1.0   | Scale for sexual/scatological/everyday insults (6,197)     |
| 3    | Multilingual HateCheck (German) | CC BY 4.0 | Attested inflected slur forms + regression fixture         |
| 4    | `ts-profanity-filter` `de`      | MIT       | Per-stem allowlist discipline + 4 slurs (design reference) |
| —    | `safetext`, `badwords-adult-DE` | MIT       | Coverage cross-check only; never subtract directly         |

Rejected: `vihemy`, `schliflo`, `MauriceX24` (no licence), HASOC (gated),
Wikipedia/Wiktionary (CC BY-SA), teaching material (all rights reserved),
`enz` blacklist (lexicographic).

---

## 8. Open questions for the maintainer

1. **`insult.wiki` provenance.** CC0 with no imprint, no sources page and six
   reverse-order dictionary headwords. Is a self-dedication by an anonymous
   operator acceptable for a _candidate_ source (never shipped verbatim), or do
   we require a documented provenance chain before its entries may influence the
   Exclusion list?
2. **The group-directed gap.** No open German list supplies racial/ethnic slurs
   at scale. Are we willing to assemble that category from LDNOOBW (66) +
   `ts-profanity-filter` (4) + attested HateCheck forms, i.e. a hand-curated list
   of maybe 30–60 lemmas and their enz inflections? If not, is the ticket
   satisfiable at all under the licence bar?
3. **Scope of "offensive".** Group-directed slurs only, or also scatology
   (`Kacke`, `Pisse`) and sexual vocabulary (`Ficken`, `Titten`)? The reveal shows
   every valid word, so "everyday vulgarity" is as visible as a slur. Suggested
   line: remove what is _aimed at a person_; keep clinical, anatomical and
   neutral identity terms.
4. **Historic compounds.** `Negerkuss`, `Negerbrot`, `Zigeunersoße`,
   `Zigeunerrock` are dated but not aimed at a player; `Negerkuss` is a sweet now
   widely renamed `Schaumkuss`. Remove all `neger…`/`zigeuner…` compounds, only
   the person-directed ones, or all _and_ record why?
5. **Neutral identity terms.** Keep `Jude`, `schwul`, `lesbe`, `behinderte`,
   `Nazi`, `Islam`? (§6 argues to keep them.)
6. **Review budget.** A thorough first pass is roughly 500–800 exact forms, each
   a line in `word-exclusions.txt`, reviewed once. Acceptable, or do a smaller
   "slurs only" batch (~50–80) first and a second batch for vulgarity?
7. **Drift guard.** Add a CI probe for the vendored candidate files (e.g.
   `Last-Modified` for `insult.wiki`, which has no pinned commit), or refresh
   manually?

---

## 9. Reproduction (measured numbers)

All measurements were run on 2026-12-14 against the vendored `words` (pinned enz
commit `1071d87d9535b57b80ec076c699f2578a28ee9dc`, SHA-256
`20095928ca70974fb5d86e44f10181cee16e2831b0d4b1a4ddd12c261aebc5e9`) and
`packages/server/data/enz-blacklist`:

- **LDNOOBW presence:** fetch
  `https://raw.githubusercontent.com/LDNOOBW/List-of-Dirty-Naughty-Obscene-and-Otherwise-Bad-Words/master/de`,
  split on `\n`, lower-case + NFC, test membership in the set of `words`
  lower-cased + NFC → 58/66.
- **insult.wiki overlap:** fetch `https://www.insult.wiki/schimpfwort-liste`
  (respecting `Crawl-delay: 30`), extract `<li>…</li>` anchor text, decode HTML
  entities, drop entries containing `-` or space, lower-case + NFC, test
  membership → 1,990/6,139.
- **Stem counts:** `sum(stem in w)` and `sum(w.startswith(stem))` over the
  lower-cased `words` set; 46 prefixes → 587 matches.
- **safetext provenance:** all 66 LDNOOBW entries are members of the 245-line
  `de/words.txt`.
- **HateCheck cross-check:** `MHC Final Cases/hatecheck_cases_final_german.csv`
  from `rewire-online/multilingual-hatecheck`, parsed with a CSV reader,
  `test_case` tokenised on `[^A-Za-zÄÖÜäöüß]+`, tokens ≥3 chars kept.

---

## 10. References (primary)

1. LDNOOBW — <https://github.com/LDNOOBW/List-of-Dirty-Naughty-Obscene-and-Otherwise-Bad-Words>;
   `de` <https://github.com/LDNOOBW/List-of-Dirty-Naughty-Obscene-and-Otherwise-Bad-Words/blob/master/de>;
   `LICENSE` (CC BY 4.0); README footer (© 2012–2020 Shutterstock, Inc.);
   pin `5faf2ba42d7b1c0977169ec3611df25a3c08eb13`.
2. `insult.wiki` — <https://www.insult.wiki/schimpfwort-liste> (CC0 1.0 per page
   `<link rel="license">` and footer; `Last-Modified` 2026-12-07).
3. `enz/german-wordlist` — <https://github.com/enz/german-wordlist> (CC0-1.0;
   README inclusion rule; `blacklist`; pin `1071d87d…`).
4. `viddexa/safetext` — <https://github.com/viddexa/safetext>
   (`safetext/languages/de/words.txt`, MIT).
5. `Kevinci/ts-profanity-filter` — <https://github.com/Kevinci/ts-profanity-filter>
   (`src/lang/de.ts`, MIT).
6. `getoliverleon/badwords-adult-DE` — <https://github.com/getoliverleon/badwords-adult-DE> (MIT).
7. `vihemy/profanity` — <https://github.com/vihemy/profanity> (no licence).
8. `schliflo/schimpfwortgenerator` — <https://github.com/schliflo/schimpfwortgenerator> (no licence).
9. `MauriceX24/wordfilter` — <https://github.com/MauriceX24/wordfilter> (no licence).
10. `607011/unwort` — <https://github.com/607011/unwort> (no licence).
11. GermEval 2018 data — <https://github.com/uds-lsv/GermEval-2018-Data> (CC BY 4.0);
    heiDATA record <https://heidata.uni-heidelberg.de/dataset.xhtml?persistentId=doi:10.11588/data/0B5VML>
    (CC BY 4.0 + custom terms).
12. Multilingual HateCheck — <https://github.com/rewire-online/multilingual-hatecheck>
    (CC BY 4.0; German cases CSV).
13. HASOC — <https://hasocfire.github.io/hasoc/2021/dataset.html> (registration-gated).
14. Incivility-lexicon study — Stoll 2023,
    <https://www.tandfonline.com/doi/full/10.1080/19312458.2023.2166028>.
15. de.wikipedia licence terms — <https://de.wikipedia.org/wiki/Wikipedia:Lizenzbestimmungen>
    (CC BY-SA 4.0); no "Liste von Beleidigungen" article
    (<https://de.wikipedia.org/w/index.php?search=Liste+von+Beleidigungen>).
16. Teaching-material licence example — Persen,
    <https://www.persen.de/media/ntx/persen/sample/20129DA6_Musterseite.pdf>
    ("unterliegt dem deutschen Urheberrecht").
17. Tanglet — <https://codeberg.org/gottcode/tanglet> (no offensive-word filter).
18. CC BY 4.0 legal code — <https://creativecommons.org/licenses/by/4.0/legalcode> (§3(a) attribution).
19. In-repo: ADR-0001 <../adr/0001-word-list-source-and-packaging.md>;
    `docs/word-list-curation.md`; `packages/engine/src/dictionary/index.ts`;
    `packages/server/src/audit/index.ts`;
    `packages/server/scripts/audit-word-list.ts`;
    `packages/server/tests/word-list-curation.test.ts`.
