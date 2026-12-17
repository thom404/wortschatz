import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createDictionary, normalizeBannedWords, normalizeWord } from "../src/dictionary/index.js";
import {
  defaultBannedWordKeepsPath,
  defaultBannedWordStemsPath,
  defaultBannedWordsPath,
  defaultExclusionsPath,
  defaultWordsPath,
} from "../src/dictionary/loader.js";
import { parseKeepLines, parseStemRules, probeStems } from "../src/curation.js";
import { runWordListAudit } from "../src/audit/index.js";

/**
 * End-to-end guard for the Banned word list (ADR-0033): the committed raw word
 * list, Exclusion list, Banned word list, stem file and keep list through the
 * same ingestion seam the DAWG build and dev fallback use. A raw-list pin bump
 * that introduces a form matching a reviewed stem fails the default suite
 * until it is adjudicated into the banned list or keep list.
 */
const readLines = (path: string): string[] => readFileSync(path, "utf8").split("\n");
const WORD_LINES = readLines(defaultWordsPath());
const EXCLUSION_LINES = readLines(defaultExclusionsPath());
const BANNED_LINES = readLines(defaultBannedWordsPath());
const STEM_LINES = readLines(defaultBannedWordStemsPath());
const KEEP_LINES = readLines(defaultBannedWordKeepsPath());

const BANNED_WORDS = normalizeBannedWords(BANNED_LINES);
const BANNED_SET = new Set(BANNED_WORDS);
const KEEPS = parseKeepLines(KEEP_LINES);
const KEEP_SET = new Set(KEEPS);
const STEM_RULES = parseStemRules(STEM_LINES);
const RAW_WORDS = [
  ...new Set(WORD_LINES.map((line) => normalizeWord(line)).filter((word) => word.length >= 3)),
];
const RAW_SET = new Set(RAW_WORDS);
const dictionary = createDictionary(WORD_LINES, EXCLUSION_LINES, BANNED_LINES);

describe("committed Banned word list", () => {
  it("is the reviewed 123-form first batch in four policy groups", () => {
    expect(BANNED_WORDS).toHaveLength(123);
    expect(BANNED_WORDS).toEqual([...new Set(BANNED_WORDS)].sort());
    for (const word of BANNED_WORDS) {
      expect(word, word).toBe(normalizeWord(word));
      expect(word.length, word).toBeGreaterThanOrEqual(3);
      expect(RAW_SET.has(word), word).toBe(true);
    }

    const headings = [
      "# Herkunft/Ethnie/Nationalität",
      "# Religion/Weltanschauung",
      "# Sexuelle Orientierung/Geschlechtsidentität",
      "# Behinderung/chronische Krankheit",
    ];
    const counts = new Map<string, number>(headings.map((heading) => [heading, 0]));
    let current: string | undefined = undefined;
    for (const line of BANNED_LINES) {
      const text = line.trim();
      if (headings.includes(text)) {
        current = text;
        continue;
      }
      if (current !== undefined && text.length > 0 && !text.startsWith("#")) {
        counts.set(current, counts.get(current)! + 1);
      }
    }
    expect(counts.get(headings[0]!)).toBe(68);
    expect(counts.get(headings[1]!)).toBe(9);
    expect(counts.get(headings[2]!)).toBe(30);
    expect(counts.get(headings[3]!)).toBe(16);

    const provenance = BANNED_LINES.filter((line) => line.trim().startsWith("#")).join("\n");
    expect(provenance).toContain("LDNOOBW");
    expect(provenance).toContain("HateCheck");
    expect(provenance).toContain("MIT");

    for (const absent of ["judensau", "drecksjude", "mongolismus"]) {
      expect(BANNED_SET.has(absent), absent).toBe(false);
    }
  });

  it("rejects every banned entry like any other invalid word", () => {
    for (const word of BANNED_WORDS) {
      expect(dictionary.isValid(word), word).toBe(false);
      expect(dictionary.isValid(word.toUpperCase()), word).toBe(false);
    }
  });

  it("never enumerates a banned word on a board that can spell it", () => {
    // n e g e / t n a r / h a u s / z z z z
    const board = ["n", "e", "g", "e", "t", "n", "a", "r", "h", "a", "u", "s", "z", "z", "z", "z"];
    const found = dictionary.findWords(board);
    expect(found).not.toContain("neger");
    expect(found).toContain("negerant");
    expect(found.some((word) => BANNED_SET.has(word))).toBe(false);
  });
});

describe("reviewed banned-word stems and keeps", () => {
  it("parses stem rules with both modes and rejects malformed lines", () => {
    expect(STEM_RULES.some((rule) => rule.mode === "prefix")).toBe(true);
    expect(STEM_RULES.some((rule) => rule.mode === "word")).toBe(true);
    expect(() => parseStemRules(["neger\tregex"])).toThrow(/malformed/);
    expect(() => parseStemRules(["neger"])).toThrow(/malformed/);
    expect(() => parseStemRules(["\tprefix"])).toThrow(/malformed/);
    expect(() => parseStemRules(["neger\tprefix\textra"])).toThrow(/malformed/);
  });

  it("keeps the committed keep list normalized, present and accepted", () => {
    expect(KEEPS).toEqual([...new Set(KEEPS)].sort());
    for (const word of KEEPS) {
      expect(word, word).toBe(normalizeWord(word));
      expect(RAW_SET.has(word), word).toBe(true);
      expect(BANNED_SET.has(word), word).toBe(false);
      expect(dictionary.isValid(word), word).toBe(true);
    }
  });

  it("classifies every raw word matching a reviewed stem as banned or kept", () => {
    const matches = probeStems(RAW_WORDS, STEM_RULES);
    const unclassified = matches.filter((word) => !BANNED_SET.has(word) && !KEEP_SET.has(word));
    const both = matches.filter((word) => BANNED_SET.has(word) && KEEP_SET.has(word));
    expect(unclassified).toEqual([]);
    expect(both).toEqual([]);
  });

  it("pins the deliberate false-positive and neutral boundaries", () => {
    const kept = [
      // morpheme-boundary false-positive controls
      "Transept",
      "tuntest",
      "Negerant",
      "Fotzelschnitte",
      "Fickfack",
      "Pissoir",
      "Abmarsch",
      "Bonze",
      "Fratze",
      "Kimme",
      "Mufti",
      "Rosette",
      "Nackt",
      "Penis",
      // neutral identity terms
      "Jude",
      "schwul",
      "lesbe",
      "behinderte",
      "Nazi",
      "Nazis",
      "Islam",
      "Muselman",
      "Muselmane",
      "Muselmanen",
      "trans",
      "transgender",
      "transsexuell",
      // medical and national stem uses
      "Spastik",
      "spastisch",
      "Spastiker",
      "Mongolei",
      "Mongole",
      "mongolisch",
      // tuning verbs, distinct from the noun slur
      "tunt",
      "tuntest",
      "tuntet",
      "tuntete",
      "tuntetest",
      // out-of-scope general, sexualized/sexist and everyday vulgarity
      "Idiot",
      "Arschloch",
      "Fotze",
      "Hure",
      "Wichser",
      "Scheiße",
      "Arsch",
    ];
    for (const word of kept) expect(dictionary.isValid(word), word).toBe(true);

    const banned = [
      "Muselmann",
      "Kongoneger",
      "Nickneger",
      "Negerkuss",
      "Negerbrot",
      "Zigeunerpilz",
      "Zigeunerpilze",
      "Zigeunerpilzen",
      "Zigeunerpilzes",
      "tunte",
      "tunten",
    ];
    for (const word of banned) expect(dictionary.isValid(word), word).toBe(false);
  });

  it("fails loudly on stale banned and keep entries", () => {
    expect(() => createDictionary(["Haus"], [], ["neger"])).toThrow(/banned word.*not present/);
    expect(() =>
      runWordListAudit({
        words: ["Haus"],
        exclusions: [],
        upstreamBlacklist: [],
        keeps: ["fehlt"],
      })
    ).toThrow(/kept word.*not present/);
    expect(() =>
      runWordListAudit({
        words: ["Haus"],
        exclusions: [],
        upstreamBlacklist: [],
        stems: ["neger\tregex"],
      })
    ).toThrow(/malformed/);
  });
});
