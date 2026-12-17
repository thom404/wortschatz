/**
 * The German word-list dictionary (ADR-0001): a deep, server-only module.
 * Public surface: `createDictionary`/`rawLinesToWords` (from raw lines) and
 * the `Dictionary` class answering membership (`isValid`) and
 * *constraint-oblivious* board enumeration (`findWords`). The DAWG stays
 * private to the module. Either/or variants are enumerated for both readings;
 * tile rules live with the board (#7 boardgen), whose `isFormable` post-filter
 * mirrors the same path rules (ADR-0003 §8).
 *
 * Validity semantics (ADR-0001 §2/§9): case-insensitive with lowercase NFC
 * canonical form; real `ä/ö/ü/ß` with no `ae/oe/ue/ss` aliasing; strict list
 * membership; entries shorter than three letters are dropped at load;
 * colliding entries are deduped.
 *
 * Curation (ADR-0001 amendment, #107; ADR-0033): the reviewed Exclusion list
 * and Banned word list are subtracted here — the single ingestion seam shared
 * by `createDictionary`, the dev fallback loader and the DAWG build. Entries
 * are normalized, deduped and must exist in the raw list, so stale curation
 * fails loudly instead of silently doing nothing. Banned words are valid
 * German words blocked for content; they become ordinary invalid words with
 * no runtime filtering or special response.
 */
import { PROTOCOL, neighbors, tileStrings, type Tile } from "@wortschatz/shared";
import { normalizeWord } from "../text.js";
import { buildDawg, walk, type DawgNode } from "./dawg.js";

/** The load and lookup paths share the server's one word normalizer. */
export { normalizeWord } from "../text.js";

/**
 * Reviewed list lines → normalized, deduped entries. Blank lines and lines
 * starting with `#` are comments. Entries shorter than three letters can
 * never be present in the loaded list, so they are rejected up front.
 */
export function normalizeReviewedWords(lines: string[], label: string): string[] {
  const seen = new Set<string>();
  for (const line of lines) {
    const text = line.trim();
    if (text.length === 0 || text.startsWith("#")) continue;
    const word = normalizeWord(text);
    if (word.length < 3) {
      throw new Error(`${label} shorter than 3 letters: ${JSON.stringify(text)}`);
    }
    seen.add(word);
  }
  return [...seen].sort();
}

/** Exclusion-list lines → normalized, deduped entries (ADR-0001). */
export function normalizeExclusions(lines: string[]): string[] {
  return normalizeReviewedWords(lines, "word exclusion");
}

/** Banned-word-list lines → normalized, deduped entries (ADR-0033). */
export function normalizeBannedWords(lines: string[]): string[] {
  return normalizeReviewedWords(lines, "banned word");
}

function requireReviewed(present: ReadonlySet<string>, entries: readonly string[], label: string): void {
  for (const word of entries) {
    if (!present.has(word)) {
      throw new Error(`${label} not present in the word list: "${word}"`);
    }
  }
}

/**
 * Raw word-list lines → normalized, deduped, ≥3-letters entries with the
 * reviewed Exclusion list and Banned word list subtracted. Each entry must be
 * present in the raw list; a stale or mistyped entry is an error, not a no-op.
 */
export function rawLinesToWords(
  lines: string[],
  exclusionLines: string[] = [],
  bannedWordLines: string[] = []
): string[] {
  const seen = new Set<string>();
  for (const line of lines) {
    const word = normalizeWord(line);
    if (word.length < 3) continue;
    seen.add(word);
  }
  const exclusions = normalizeExclusions(exclusionLines);
  const bannedWords = normalizeBannedWords(bannedWordLines);
  requireReviewed(seen, exclusions, "word exclusion");
  requireReviewed(seen, bannedWords, "banned word");
  for (const word of exclusions) seen.delete(word);
  for (const word of bannedWords) seen.delete(word);
  return [...seen];
}

export function createDictionary(
  lines: string[],
  exclusionLines: string[] = [],
  bannedWordLines: string[] = []
): Dictionary {
  const root = buildDawg(rawLinesToWords(lines, exclusionLines, bannedWordLines));
  return new Dictionary(root);
}

export class Dictionary {
  private readonly root: DawgNode;

  constructor(root: DawgNode) {
    this.root = root;
  }

  /** Membership check; case/NFC-insensitive like the load path. */
  isValid(word: string): boolean {
    const n = normalizeWord(word);
    if (n.length < 3) return false;
    const end = walk(this.root, n);
    return end !== null && end.final;
  }

  /**
   * All distinct words spellable on the caller-supplied board: 8-way steps,
   * each tile at most once, candidate letter-strings per cell from the tile
   * notation, min length 3 via the loaded list. Either/or tiles contribute
   * both variants. Callers post-filter with `isFormable` (boardgen).
   */
  findWords(board: Tile[]): string[] {
    if (board.length !== PROTOCOL.BOARD_SIZE) throw new Error("board must have 16 cells");
    const found = new Set<string>();
    const used = new Array<boolean>(PROTOCOL.BOARD_SIZE).fill(false);

    const step = (node: DawgNode, s: string, t: number): void => {
      const tile = board[t];
      if (tile === undefined) return;
      for (const cand of tileStrings(tile)) {
        const next = walk(node, cand);
        if (!next) continue;
        const word = s + cand;
        if (word.length >= 3 && next.final) found.add(word);
        used[t] = true;
        for (const nb of neighbors(t)) {
          if (!used[nb]) step(next, word, nb);
        }
        used[t] = false;
      }
    };

    for (let c = 0; c < PROTOCOL.BOARD_SIZE; c += 1) {
      used.fill(false);
      used[c] = true;
      step(this.root, "", c);
    }
    return [...found];
  }
}
