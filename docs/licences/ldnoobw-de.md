# Licence note: LDNOOBW `de` (banned-word candidate source)

The banned-word curation seeds from Shutterstock's **List of Dirty, Naughty,
Obscene, and Otherwise-Bad Words** (LDNOOBW), German file. It is an audit input
only, never a runtime asset: nothing in it is subtracted automatically, and
every form that reaches the game's dictionary is adjudicated by hand into the
curated **Banned word list** (#331). See
[`docs/word-list-curation.md`](../word-list-curation.md).

- **Source:** <https://github.com/LDNOOBW/List-of-Dirty-Naughty-Obscene-and-Otherwise-Bad-Words>
- **Creator:** Shutterstock, Inc. (© 2012–2020)
- **File:** `de`
- **Pinned commit:** `5faf2ba42d7b1c0977169ec3611df25a3c08eb13` (2020-07-13)
- **Vendored at:** `packages/server/data/ldnoobw-de`
- **SHA-256:** `ebe44d7772897390e27f7bec412fdcdf0efc294e4db157f8487c4cd8d4fabd55`
  (Git blob `2dd0b246018d34c1d65abe591a54739a0d4dc907`)
- **Size:** 534 bytes, 66 entries, UTF-8, LF, one entry per line
- **Licence:** **CC BY 4.0** —
  <https://creativecommons.org/licenses/by/4.0/>

The file is vendored **verbatim and unsubsetted**. Nothing was added, removed,
reordered or re-cased; the copy is byte-identical to upstream at the pin, and
the vendored SHA-256 is asserted by `packages/server/scripts/audit-word-list.ts`
so a tampered copy fails the audit instead of silently shrinking it.

## Attribution

CC BY 4.0 §3(a) asks for the creator's name, a licence link and an indication
of changes. The first two are above; the third is "none". Attribution is
repo-side only: the file never ships to players and the curated output is our
own selection, so there is no player-visible Quellen line.

57 of the 66 entries are live in the game's raw list (`neger`, `nigger`,
`kanake`, `schwuchtel`, …) — and so are most of the list's other entries,
which are ordinary German words (`bonze`, `fratze`, `kimme`, `mufti`, `nackt`,
`nippel`, `rosette`, `penis`). The list is a **candidate generator**, not a
filter. That is why the audit prints it as a review group and why the
`banned-words.txt` curation carries only adjudicated forms.

## Updating

LDNOOBW's `master` has not changed `de` since 2020-07-13. To bump it: choose a
new upstream commit, re-vendor `de` unchanged, update the pinned SHA-256 here
and in `audit-word-list.ts`, then re-run `npm run audit-words` and adjudicate
any new candidates. Never edit the vendored file by hand — the checksum assert
would fail, which is the point.

The curated output (`banned-words.txt` and the reviewed stems) stays under the
repo's MIT licence: it is our selection, not a redistribution of this source.
