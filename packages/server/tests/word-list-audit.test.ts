import { describe, expect, it } from "vitest";
import {
  AUDIT_REASONS,
  formatWordListAudit,
  runWordListAudit,
  type WordListAuditReport,
} from "../src/audit/index.js";

const group = (report: WordListAuditReport, reason: (typeof AUDIT_REASONS)[number]): string[] =>
  report.groups.find((entry) => entry.reason === reason)?.words ?? [];

describe("runWordListAudit", () => {
  it("seeds from the upstream blacklist, skipping already-reviewed exclusions", () => {
    const report = runWordListAudit({
      words: ["Bébé", "Café", "Google", "Haus", "Iban", "Pkw"],
      exclusions: ["bébé"],
      upstreamBlacklist: ["Bébé", "Google", "Haus", "Iban", "Pkw"],
    });
    expect(group(report, "upstream-blacklist")).toEqual(["google", "haus", "iban", "pkw"]);
    expect(group(report, "upstream-blacklist")).not.toContain("bébé");
  });

  it("flags non-German codepoints for review without removing loanwords", () => {
    const report = runWordListAudit({
      words: ["Bébé", "Café", "Cliché", "Coupé", "Haus", "Straße", "Äpfel"],
      exclusions: ["bébé"],
      upstreamBlacklist: [],
    });
    expect(group(report, "non-german-codepoints")).toEqual(["café", "cliché", "coupé"]);
    expect(group(report, "non-german-codepoints")).not.toContain("straße");
    expect(group(report, "non-german-codepoints")).not.toContain("äpfel");
  });

  it("flags leading uppercase pairs and short capitalised tokens", () => {
    const report = runWordListAudit({
      words: ["ABCTest", "Aids", "Haus", "Iban", "Pkw"],
      exclusions: [],
      upstreamBlacklist: [],
    });
    expect(group(report, "abbreviation-patterns")).toEqual(["abctest", "pkw"]);
  });

  it("flags inner uppercase and raw-list ordering violations", () => {
    const report = runWordListAudit({
      words: ["Zebra", "Apfel", "JavaScript"],
      exclusions: [],
      upstreamBlacklist: [],
    });
    expect(group(report, "input-anomalies")).toEqual(["apfel", "javascript"]);
  });

  it("matches banned-word candidates exactly, never by prefix", () => {
    const report = runWordListAudit({
      words: ["Neger", "Negerant", "Negerkuss", "Schwuchtel", "Schwuchtelhaft", "Schwuchteln"],
      exclusions: [],
      upstreamBlacklist: [],
      profanityCandidates: [
        "Neger",
        "german-2\ttrans people\tschwuchteln",
        "german-2\ttrans people\tschwuchteln",
      ],
    });
    expect(group(report, "profanity-candidates")).toEqual(["neger", "schwuchteln"]);
    expect(group(report, "profanity-candidates")).not.toContain("negerant");
    expect(group(report, "profanity-candidates")).not.toContain("negerkuss");
    expect(group(report, "profanity-candidates")).not.toContain("schwuchtel");
    expect(report.candidateForms).toBe(2);
  });

  it("skips blank and commented candidate lines but counts the entries", () => {
    const report = runWordListAudit({
      words: ["Haus", "Neger"],
      exclusions: [],
      upstreamBlacklist: [],
      profanityCandidates: ["", "# provenance header", "Neger", "  "],
    });
    expect(group(report, "profanity-candidates")).toEqual(["neger"]);
    expect(report.candidateEntries).toBe(1);
  });

  it("leaves the group empty when no candidate sources are wired in", () => {
    const report = runWordListAudit({
      words: ["Haus", "Neger"],
      exclusions: [],
      upstreamBlacklist: [],
    });
    expect(group(report, "profanity-candidates")).toEqual([]);
    expect(report.candidateEntries).toBe(0);
    expect(report.candidateForms).toBe(0);
  });

  it("is deterministic across runs", () => {
    const input = {
      words: ["Bébé", "Café", "Google", "Haus", "Pkw", "JavaScript"],
      exclusions: ["bébé"],
      upstreamBlacklist: ["Google", "Haus"],
    };
    const first = formatWordListAudit(runWordListAudit(input));
    const second = formatWordListAudit(runWordListAudit(input));
    expect(second).toBe(first);
    expect(first).toContain("## upstream-blacklist (2)\ngoogle\nhaus");
    expect(first).toContain("## non-german-codepoints (1)\ncafé");
  });

  it("reports the reasons in a stable order with counts", () => {
    const report = runWordListAudit({
      words: ["Bébé", "Café", "Haus", "de"],
      exclusions: ["bébé"],
      upstreamBlacklist: ["Haus"],
    });
    expect(report.groups.map((entry) => entry.reason)).toEqual([...AUDIT_REASONS]);
    expect(report.rawWords).toBe(4);
    expect(report.acceptedWords).toBe(2);
    expect(report.excludedWords).toBe(1);
    expect(report.blacklistEntries).toBe(1);
  });

  it("probes reviewed stems with prefix and word modes", () => {
    const input = {
      words: ["Kongoneger", "Neger", "Negerant", "Nickneger", "Haus"],
      exclusions: [],
      upstreamBlacklist: [],
    };
    const prefix = runWordListAudit({ ...input, stems: ["neger\tprefix"] });
    expect(group(prefix, "profanity-candidates")).toEqual(["neger", "negerant"]);
    const word = runWordListAudit({ ...input, stems: ["neger\tword"] });
    expect(group(word, "profanity-candidates")).toEqual(["kongoneger", "neger", "negerant", "nickneger"]);
  });

  it("unions exact candidate matches with stem-probe matches deterministically", () => {
    const input = {
      words: ["Bébé", "Haus", "Neger", "Negerant", "Negerkuss", "Schwuchtel"],
      exclusions: ["bébé"],
      bannedWords: ["neger", "negerkuss"],
      keeps: ["negerant"],
      stems: ["neger\tword", "schwuchtel\tprefix"],
      upstreamBlacklist: [],
      profanityCandidates: ["Neger", "Haus"],
    };
    const first = runWordListAudit(input);
    const second = runWordListAudit(input);
    expect(group(first, "profanity-candidates")).toEqual(["haus", "negerant", "schwuchtel"]);
    expect(group(first, "profanity-candidates")).not.toContain("bébé");
    expect(group(first, "profanity-candidates")).not.toContain("neger");
    expect(group(first, "profanity-candidates")).not.toContain("negerkuss");
    expect(first.acceptedWords).toBe(3);
    expect(formatWordListAudit(second)).toBe(formatWordListAudit(first));
  });

  it("skips excluded forms in the stem probe", () => {
    const report = runWordListAudit({
      words: ["Neger", "Negerant"],
      exclusions: ["neger"],
      upstreamBlacklist: [],
      stems: ["neger\tword"],
    });
    expect(group(report, "profanity-candidates")).toEqual(["negerant"]);
  });

  it("fails loudly on malformed stems and stale keep entries", () => {
    expect(() =>
      runWordListAudit({
        words: ["Neger"],
        exclusions: [],
        upstreamBlacklist: [],
        stems: ["neger\tregex"],
      })
    ).toThrow(/malformed/);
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
        bannedWords: ["fehlt"],
      })
    ).toThrow(/banned word.*not present/);
  });

  it("fails loudly on a stale exclusion", () => {
    expect(() =>
      runWordListAudit({
        words: ["Haus"],
        exclusions: ["bébé"],
        upstreamBlacklist: [],
      })
    ).toThrow(/not present/);
  });
});
