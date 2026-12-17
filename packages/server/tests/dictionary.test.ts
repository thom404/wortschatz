import { describe, expect, it } from "vitest";
import {
  createDictionary,
  normalizeBannedWords,
  normalizeExclusions,
  rawLinesToWords,
} from "../src/dictionary/index.js";

const LINES = [
  "Test", // capitalised safely; membership is case-insensitive
  "WORT",
  // umlauts and ß are real, with no ae/oe/ue/ss aliasing
  "äpfel",
  "straße",
  "SÜSS",
  // duplicates within tolerance: colliding after lowercase NFC
  "wort",
  "straße",
  // too-short entries are dropped at load
  "de",
  "ok",
];

describe("createDictionary", () => {
  const dict = createDictionary(LINES);

  it("accepts list members regardless of case", () => {
    expect(dict.isValid("test")).toBe(true);
    expect(dict.isValid("TEST")).toBe(true);
    expect(dict.isValid("wort")).toBe(true);
  });

  it("matches umlauts and ß literally, with no aliasing", () => {
    expect(dict.isValid("äpfel")).toBe(true);
    expect(dict.isValid("apfel")).toBe(false);
    expect(dict.isValid("äppel")).toBe(false);
    expect(dict.isValid("straße")).toBe(true);
    expect(dict.isValid("strasse")).toBe(false);
    expect(dict.isValid("süss")).toBe(true);
    expect(dict.isValid("suess")).toBe(false);
  });

  it("rejects words that are not on the list", () => {
    expect(dict.isValid("schatz")).toBe(false);
    expect(dict.isValid("")).toBe(false);
  });

  it("drops entries shorter than three letters at load", () => {
    expect(dict.isValid("de")).toBe(false);
    expect(dict.isValid("ok")).toBe(false);
  });

  it("dedupes entries that collide after normalization", () => {
    // "wort" and "straße" appear twice up front; the fold must not break
    // membership or rejection.
    expect(dict.isValid("Wort")).toBe(true);
    expect(dict.isValid("straße")).toBe(true);
  });
});

/* ---------------- curation ---------------- */

describe("reviewed exclusions", () => {
  const CURATED_LINES = ["Bébé", "Bébés", "Café", "Cliché", "Coupé", "Straße", "Äpfel", "Haus"];
  // Comments, case variants and duplicates are tolerated; the seam folds
  // them to the list's NFC lowercase canonical form.
  const EXCLUSIONS = ["# French baby form", "BÉBÉ", "bébé", "", "Bébés"];
  const dict = createDictionary(CURATED_LINES, EXCLUSIONS);

  it("rejects curated-away foreign forms like any other invalid word", () => {
    expect(dict.isValid("Bébé")).toBe(false);
    expect(dict.isValid("BÉBÉ")).toBe(false);
    expect(dict.isValid("bébés")).toBe(false);
  });

  it("keeps Duden-accepted loanwords, umlauts and ß working", () => {
    expect(dict.isValid("Café")).toBe(true);
    expect(dict.isValid("Cliché")).toBe(true);
    expect(dict.isValid("Coupé")).toBe(true);
    expect(dict.isValid("straße")).toBe(true);
    expect(dict.isValid("Äpfel")).toBe(true);
  });

  it("still drops sub-3 entries and leaves unrelated words alone", () => {
    expect(dict.isValid("de")).toBe(false);
    expect(dict.isValid("Haus")).toBe(true);
  });

  it("normalizes and dedupes exclusions", () => {
    expect(normalizeExclusions(EXCLUSIONS)).toEqual(["bébé", "bébés"]);
  });

  it("fails loudly when an exclusion is stale or mistyped", () => {
    expect(() => rawLinesToWords(["Haus"], ["bébé"])).toThrow(/not present/);
    expect(() => rawLinesToWords(["Haus"], ["fehlt"])).toThrow(/not present/);
    expect(() => rawLinesToWords(["Haus"], ["de"])).toThrow(/shorter than 3/);
  });

  it("does not enumerate curated-away words on the board", () => {
    const board = ["b", "é", "b", "é", "c", "a", "f", "é", "h", "a", "u", "s", "z", "z", "z", "z"];
    const enumerated = dict.findWords(board);
    expect(enumerated).toContain("café");
    expect(enumerated).not.toContain("bébé");
    expect(enumerated).not.toContain("bébés");
  });
});

/* ---------------- banned words ---------------- */

describe("reviewed banned words", () => {
  const CURATED_LINES = ["Neger", "Negerkuss", "Kongoneger", "Negerant", "Haus", "Café"];
  // Comments, case variants and duplicates are tolerated; the seam folds
  // them to the list's NFC lowercase canonical form.
  const BANNED = ["# content policy", "NEGER", "neger", "", "Negerkuss", "Kongoneger"];
  const dict = createDictionary(CURATED_LINES, [], BANNED);

  it("rejects banned words generically like any other invalid word", () => {
    expect(dict.isValid("Neger")).toBe(false);
    expect(dict.isValid("NEGER")).toBe(false);
    expect(dict.isValid("Negerkuss")).toBe(false);
    expect(dict.isValid("Kongoneger")).toBe(false);
  });

  it("leaves kept and unrelated words accepted", () => {
    expect(dict.isValid("Negerant")).toBe(true);
    expect(dict.isValid("Haus")).toBe(true);
    expect(dict.isValid("Café")).toBe(true);
  });

  it("normalizes and dedupes banned words like exclusions", () => {
    expect(normalizeBannedWords(BANNED)).toEqual(["kongoneger", "neger", "negerkuss"]);
  });

  it("fails loudly when a banned entry is stale or mistyped", () => {
    expect(() => rawLinesToWords(["Haus"], [], ["neger"])).toThrow(/banned word.*not present/);
    expect(() => rawLinesToWords(["Haus"], [], ["fehlt"])).toThrow(/not present/);
    expect(() => rawLinesToWords(["Haus"], [], ["de"])).toThrow(/banned word.*shorter than 3/);
  });

  it("subtracts exclusions and banned words independently", () => {
    const lines = ["Bébé", "Neger", "Haus"];
    const words = rawLinesToWords(lines, ["bébé"], ["neger"]);
    expect(words).toEqual(["haus"]);
    // Calls without the banned argument keep their previous behaviour.
    expect(rawLinesToWords(lines, ["bébé"]).sort()).toEqual(["haus", "neger"]);
  });

  it("does not enumerate banned words on the board", () => {
    const board = ["n", "e", "g", "e", "t", "n", "a", "r", "h", "a", "u", "s", "z", "z", "z", "z"];
    const enumerated = dict.findWords(board);
    expect(enumerated).toContain("negerant");
    expect(enumerated).toContain("haus");
    expect(enumerated).not.toContain("neger");
    expect(enumerated).not.toContain("negerkuss");
    expect(enumerated).not.toContain("kongoneger");
  });
});

/* ---------------- enumeration ---------------- */

describe("findWords", () => {
  it("enumerates exactly the formable list words", () => {
    const dict = createDictionary(["test", "wort"]);
    // Board: t e s t / w o r t / z z a a / b b c c
    const board = ["t", "e", "s", "t", "w", "o", "r", "t", "z", "z", "a", "a", "b", "b", "c", "c"];
    expect(dict.findWords(board).sort()).toEqual(["test", "wort"]);
  });

  it("respects tile-once and 8-way adjacency", () => {
    const dict = createDictionary(["tor", "tort"]);
    // tort: t(3) o(5) r(6) t(7) — distinct cells along the first row pair.
    const board = ["t", "e", "s", "t", "w", "o", "r", "t", "z", "z", "a", "a", "b", "b", "c", "c"];
    const words = dict.findWords(board).sort();
    expect(words).toEqual(["tor", "tort"]);
  });

  it("cannot reuse the same tile twice in a word", () => {
    const dict = createDictionary(["toot"]);
    const board = ["t", "e", "s", "t", "w", "o", "r", "t", "z", "z", "a", "a", "b", "b", "c", "c"];
    expect(dict.findWords(board)).toEqual([]);
  });

  it("spells through digram tiles", () => {
    const dict = createDictionary(["quatsch", "stein", "nord"]);
    // qu a t s / ei n ch r / st o r d / b b c c
    const board = ["qu", "a", "t", "s", "ei", "n", "ch", "r", "st", "o", "r", "d", "b", "b", "c", "c"];
    const words = dict.findWords(board).sort();
    expect(words).toEqual(["nord", "quatsch", "stein"]);
  });

  it("treats either/or tiles as either variant, both spellable", () => {
    // a/e i n / ... : "ein" via e-variant and "ain" via a-variant.
    const dict = createDictionary(["ein", "ain"]);
    const board = ["a/e", "i", "n", "s", "n", "o", "r", "d", "b", "b", "c", "c", "z", "z", "y", "y"];
    expect(dict.findWords(board).sort()).toEqual(["ain", "ein"]);
  });
});
