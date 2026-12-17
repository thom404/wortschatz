# ADR-0033: Banned word list and reviewed content subtraction

- Status: Accepted
- Date: 2026-12-17
- Ticket: [#328](https://github.com/thom404/wortschatz/issues/328) (map),
  [#331](https://github.com/thom404/wortschatz/issues/331) (reviewed first
  batch), [#337](https://github.com/thom404/wortschatz/issues/337) (spec)
- Related: [ADR-0001](0001-word-list-source-and-packaging.md) (word-list
  source, ingestion seam, one artifact/two authorities),
  [ADR-0031](0031-offline-solo-mode-and-local-authority.md) (**Solo mode**)
- Assets:
  [`packages/server/banned-words.txt`](../../packages/server/banned-words.txt),
  [`banned-word-stems.txt`](../../packages/server/banned-word-stems.txt),
  [`banned-word-keeps.txt`](../../packages/server/banned-word-keeps.txt)
- Curation guide:
  [`docs/word-list-curation.md`](../word-list-curation.md)
- Licence notes: [`ldnoobw-de.md`](../licences/ldnoobw-de.md),
  [`hatecheck-de.md`](../licences/hatecheck-de.md)

## Context

The game accepts strict membership in the vendored `enz/german-wordlist`.
That source has no content policy: group-directed slurs it happens to contain
are accepted, enumerated on the board and shown in the end-of-round reveal to
players who never traced them. The existing **Exclusion list** is a linguistic
curation list (foreign forms, proper nouns/toponyms, abbreviations), not a
content policy.

A runtime filter would sit at the wrong layer. The DAWG artifact is shared by
the server and the **Solo mode** client, and the reveal can only show words the
dictionary contains. Content policy therefore belongs once, where words enter
the dictionary.

## Decision

1. **Content policy and four protected groups.** The **Banned word list**
   blocks group-directed slurs against origin/ethnicity/nationality
   (`Herkunft/Ethnie/Nationalität`), religion/worldview
   (`Religion/Weltanschauung`, including antisemitic and anti-Muslim terms),
   sexual orientation/gender identity
   (`sexuelle Orientierung/Geschlechtsidentität`) and disability/chronic
   illness (`Behinderung/chronische Krankheit`).
2. **Deliberate scope and asymmetry.** General insults (`Idiot`,
   `Arschloch`), sexualized/sexist insults (`Fotze`, `Hure`, `Wichser`) and
   everyday vulgarity (`Scheiße`, `Arsch`) stay accepted by policy. The gender
   asymmetry is a recorded decision, not an accidental gap.
3. **Historic compounds.** Compounds with a slur stem are banned too
   (`Negerkuss`, `Negerbrot`, `Zigeunerpilz*`), matching the policy's intent.
   The `Zigeunerpilz` family is an explicit correction against treating the
   dated compound as a loophole.
4. **Neutral vocabulary and boundaries.** Neutral identity terms stay valid
   (`Jude`, `schwul*`, `lesbe*`, `lesbisch*`, `behinderte*`, `Nazi`, `Nazis`,
   `Islam`, `Muselman`, `Muselmane`, `Muselmanen`, neutral `trans*` forms).
   `Muselmann` is banned while `Muselman` is kept. Medical
   `Spastik*`/`spastisch*`/`Spastiker*` and national
   `Mongolei*`/`Mongole*`/`mongolisch*` forms stay accepted; the `Spastiker`
   boundary is deliberate. Tuning verbs (`tunt`, `tuntest`, `tuntet`,
   `tuntete`, `tuntetest`) are kept while the noun slur `tunte`/`tunten` is
   banned. `Negerant*`, `Transept*` and the other morpheme-boundary
   false-positive controls are kept, so the guard proves precision as well as
   recall.
5. **Separate reviewed asset.** The Banned word list is a committed asset
   beside the Exclusion list: one NFC-normalized lowercase exact entry per
   line, blank lines and `#` comments ignored, deduped and validated. The
   provenance header travels inside the file. The first batch is the signed-off
   #331 selection of 123 exact forms (68/9/30/16 across the four groups).
6. **Exact-form ingestion-only enforcement.** `rawLinesToWords` /
   `createDictionary` accept banned-word lines separately from exclusion lines
   and subtract both at the single ingestion seam (ADR-0001). Runtime
   subtraction is exact-form only: no stem matching, prefix, substring or regex
   filter, no second index, no new wire message and no special invalid-word
   response. Every banned entry must exist in the raw list; a stale or mistyped
   entry fails the build/load loudly. Calls without the new argument keep their
   previous behaviour.
7. **One artifact, two authorities.** The DAWG build passes the banned asset
   beside the exclusions; the dev fallback loader reads and passes the default
   banned asset (with an injectable override path for tests). The server and
   the Solo client consume the same build-generated DAWG, so a banned word is
   an ordinary invalid word in both authorities — never accepted, never
   enumerated, never revealed — and is rejected with the generic invalid-word
   feedback, leaking neither the list nor a content-policy message.
8. **Reviewed stem sweep and keep list guard completeness.** A reviewed stem
   file (`<stem><TAB><mode>`) sweeps in-scope slur families. `prefix` matches
   the start of a word; `word` matches anywhere and is used only for reviewed
   safe stems so embedded compounds such as `Kongoneger`/`Nickneger` are
   caught without over-matching (`tunt` stays `prefix`, never `word`). A
   separate keep file lists explicit exceptions. The default test suite fails
   when a raw-list pin bump introduces any form matching a reviewed stem that
   is neither banned nor explicitly kept; malformed stem lines and stale
   banned/keep entries fail loudly. Stem lines generate review candidates and
   never auto-exclude.
9. **Hand-assembled from checked candidate sources.** The reviewed Banned word
   list was hand-assembled from LDNOOBW `de` and the Multilingual HateCheck
   German token index, both of which stay vendored audit inputs with licence
   notes and checksum asserts — never runtime assets. `insult.wiki` is
   cite-only and `ts-profanity-filter` is not adopted. The curated selection
   stays under the repository's MIT licence; attribution remains repo-side and
   no player-visible Quellen or German UI copy changes.
10. **Audit remains an ad hoc working tool.** `npm run audit-words` keeps its
    deterministic, collated report and candidate-source checksum asserts; its
    `profanity-candidates` group also surfaces accepted forms matched by the
    reviewed stem probe. There is no committed audit-report snapshot; the
    classified default-suite guard is the evidence.
11. **Stale Solo clients self-correct.** The existing service-worker update
    notice carries a stale cached Solo artifact to the corrected dictionary;
    no second sidebar guard or forced cache-busting mechanism is added.
12. **Reviewer procedure on a pin bump.** Run the suite, adjudicate every
    failing unclassified form into the banned list or keep list (or update a
    stem line), and record the bump in the word-list curation guide. The diff
    plus a passing suite is the review artefact.

## Consequences

- One reviewed content subtraction covers multiplayer, reveal and **Solo
  mode** without runtime branches or UI changes.
- The raw `enz` word list and its checksum remain untouched; the Exclusion list
  policy and its tests remain independently pinned.
- A new word-list pin can break the default suite until a human classifies new
  stem matches, which is the intended safety net rather than silent widening.
- Reviewers can inspect candidates through the existing ad hoc audit without a
  second report format or committed snapshot.

## Suppressed alternatives

- **Runtime filtering or a stem/regex matcher at lookup time.** Rejected: the
  DAWG is shared by server and Solo client, reveal can only show dictionary
  words, and runtime stem matching risks over-blocking real German vocabulary.
- **Reusing or widening the Exclusion list.** Rejected: it is a linguistic
  list with a different policy and review rationale; content moderation needs
  its own asset and rationale.
- **Adopting `ts-profanity-filter` stems or `insult.wiki`'s scale.** Rejected:
  broader profanity coverage is out of scope, the sources carry noise and
  licence/attribution questions, and the policy is group-directed slurs only.
- **Algorithmic compound validation or a second index.** Rejected for the
  same reasons as ADR-0001: it accepts non-lexical concatenations and adds a
  second source of truth; exact-form subtraction from the single artifact is
  enough.
- **Auto-excluding everything a stem matches.** Rejected: stems are review
  candidates only; the explicit keep list and classified guard make every
  boundary a reviewed decision.
- **A second Solo stale-cache guard.** Rejected: the existing service-worker
  update notice already handles activation and artifact refresh.
