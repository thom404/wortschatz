/**
 * Shared readers/parsers for the reviewed curation assets (ADR-0033): the
 * Banned word list, the reviewed stem probe and the explicit keep list. One
 * parser serves the word-list audit and the default-suite completeness guard
 * so the two can never disagree about comments, normalization, sorting or
 * stem modes.
 */
import { normalizeBannedWords, normalizeReviewedWords, normalizeWord } from "@wortschatz/engine/dictionary";

export const STEM_MODES = ["prefix", "word"] as const;
export type StemMode = (typeof STEM_MODES)[number];

/** One reviewed stem probe rule: `<stem><TAB><mode>`. */
export interface StemRule {
  readonly stem: string;
  readonly mode: StemMode;
}

/** Banned-word-list lines → normalized, deduped entries. */
export const parseBannedWords = normalizeBannedWords;

/** Keep-list lines → normalized, deduped entries. */
export function parseKeepLines(lines: string[]): string[] {
  return normalizeReviewedWords(lines, "kept word");
}

/** Alias matching the "keep file" vocabulary. */
export const parseKeeps = parseKeepLines;

function isStemMode(value: string): value is StemMode {
  return value === "prefix" || value === "word";
}

/**
 * Stem-file lines → validated, normalized, deduped rules. Blank lines and
 * lines starting with `#` are comments. A line is exactly one non-empty stem
 * and one known mode separated by one tab; anything else fails loudly.
 */
export function parseStemRules(lines: string[]): StemRule[] {
  const seen = new Set<string>();
  const rules: StemRule[] = [];
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (line.length === 0 || line.startsWith("#")) continue;
    const fields = line.split("\t");
    if (fields.length !== 2) {
      throw new Error(`malformed stem line (expected <stem><TAB><mode>): ${JSON.stringify(rawLine)}`);
    }
    const rawStem = fields[0]!.trim();
    const rawMode = fields[1]!.trim();
    if (rawStem.length === 0) {
      throw new Error(`malformed stem line (empty stem): ${JSON.stringify(rawLine)}`);
    }
    if (!isStemMode(rawMode)) {
      throw new Error(
        `malformed stem line (unknown mode ${JSON.stringify(rawMode)}): ${JSON.stringify(rawLine)}`
      );
    }
    const stem = normalizeWord(rawStem);
    if (stem.length === 0) {
      throw new Error(`malformed stem line (empty stem): ${JSON.stringify(rawLine)}`);
    }
    const key = `${stem}\t${rawMode}`;
    if (seen.has(key)) continue;
    seen.add(key);
    rules.push({ stem, mode: rawMode });
  }
  return rules.sort((a, b) => {
    if (a.stem !== b.stem) return a.stem < b.stem ? -1 : 1;
    return a.mode < b.mode ? -1 : a.mode > b.mode ? 1 : 0;
  });
}

/** Alias matching the "stem file" vocabulary. */
export const parseStems = parseStemRules;

/** Does a normalized word match one reviewed stem rule? */
export function matchesStem(word: string, rule: StemRule): boolean {
  const normalized = normalizeWord(word);
  return rule.mode === "prefix" ? normalized.startsWith(rule.stem) : normalized.includes(rule.stem);
}

/** All distinct normalized words matching at least one reviewed stem rule. */
export function probeStems(words: Iterable<string>, rules: readonly StemRule[]): string[] {
  const matches = new Set<string>();
  for (const word of words) {
    const normalized = normalizeWord(word);
    if (rules.some((rule) => matchesStem(normalized, rule))) matches.add(normalized);
  }
  return [...matches].sort();
}
