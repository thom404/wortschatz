/**
 * On-demand word-list audit (ADR-0001 amendment, #107; ADR-0033).
 * Deterministic and offline: it reads the vendored raw list, the reviewed
 * Exclusion list, the reviewed Banned word list, the reviewed stem/keep
 * assets, the vendored upstream `enz` blacklist and the two banned-word
 * candidate sources (#333), then prints candidates grouped by reason. Nothing
 * is removed automatically — a human curates.
 *
 *   npm run build && npm run audit-words
 *   node --experimental-strip-types packages/server/scripts/audit-word-list.ts \
 *        [--words <path>] [--exclusions <path>] [--banned <path>] \
 *        [--stems <path>] [--keeps <path>] [--blacklist <path>] \
 *        [--ldnoobw <path>] [--hatecheck <path>]
 *
 * Like board-sim, full-list runs are ad hoc and stay out of the default
 * vitest run.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { runWordListAudit, formatWordListAudit } from "../dist/audit/index.js";
import {
  defaultBannedWordsPath,
  defaultBannedWordKeepsPath,
  defaultBannedWordStemsPath,
  defaultExclusionsPath,
  defaultWordsPath,
} from "../dist/dictionary/loader.js";

const BLACKLIST_SHA256 = "7feaaed9b39473f01de967caf2da7e3f5cf34a2dad49fb6a5d5b6840d51acf68";
const LDNOOBW_SHA256 = "ebe44d7772897390e27f7bec412fdcdf0efc294e4db157f8487c4cd8d4fabd55";
const HATECHECK_SHA256 = "f7b78480c18bd4abc631f8d3118436aa4ffeea723dafc576436b969ae0c6ba7b";

const here = dirname(fileURLToPath(import.meta.url)); // packages/server/scripts
const argv = process.argv.slice(2);
const arg = (name: string, fallback: string): string => {
  const i = argv.indexOf(name);
  if (i >= 0 && argv[i + 1]) return resolve(argv[i + 1]!);
  return isAbsolute(fallback) ? fallback : resolve(join(here, fallback));
};

const wordsPath = arg("--words", defaultWordsPath());
const exclusionsPath = arg("--exclusions", defaultExclusionsPath());
const bannedWordsPath = arg("--banned", defaultBannedWordsPath());
const stemsPath = arg("--stems", defaultBannedWordStemsPath());
const keepsPath = arg("--keeps", defaultBannedWordKeepsPath());
const defaultBlacklistPath = resolve(join(here, "..", "data", "enz-blacklist"));
const blacklistPath = arg("--blacklist", defaultBlacklistPath);
const defaultLdnoobwPath = resolve(join(here, "..", "data", "ldnoobw-de"));
const ldnoobwPath = arg("--ldnoobw", defaultLdnoobwPath);
const defaultHatecheckPath = resolve(join(here, "..", "data", "hatecheck-de-slurs"));
const hatecheckPath = arg("--hatecheck", defaultHatecheckPath);

const readLines = (path: string): string[] => readFileSync(path, "utf8").split("\n");

/**
 * Read a vendored source, checking its pinned SHA-256 when it is the committed
 * file (an explicit override path is a fixture and stays unchecked). A
 * tampered input must fail loudly, never silently shrink the audit.
 */
const readPinned = (path: string, defaultPath: string, sha256: string, label: string): string => {
  const raw = readFileSync(path, "utf8");
  if (path === defaultPath) {
    const digest = createHash("sha256").update(raw).digest("hex");
    if (digest !== sha256) {
      console.error(`audit-words: vendored ${label} checksum mismatch (${digest})`);
      process.exit(1);
    }
  }
  return raw;
};

const blacklistRaw = readPinned(blacklistPath, defaultBlacklistPath, BLACKLIST_SHA256, "blacklist");
const ldnoobwRaw = readPinned(ldnoobwPath, defaultLdnoobwPath, LDNOOBW_SHA256, "LDNOOBW `de`");
const hatecheckRaw = readPinned(
  hatecheckPath,
  defaultHatecheckPath,
  HATECHECK_SHA256,
  "HateCheck token index"
);

const report = runWordListAudit({
  words: readLines(wordsPath),
  exclusions: readLines(exclusionsPath),
  bannedWords: readLines(bannedWordsPath),
  stems: readLines(stemsPath),
  keeps: readLines(keepsPath),
  upstreamBlacklist: blacklistRaw.split("\n"),
  profanityCandidates: [...ldnoobwRaw.split("\n"), ...hatecheckRaw.split("\n")],
});

process.stdout.write(formatWordListAudit(report));
