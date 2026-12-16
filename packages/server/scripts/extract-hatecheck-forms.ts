/**
 * On-demand extraction of the banned-word candidate token index from
 * Multilingual HateCheck (German), CC BY 4.0 (#333, decided in #330).
 *
 * The sentence corpus is deliberately not vendored. This script reads a
 * caller-supplied CSV, keeps the hateful cases aimed at the in-scope target
 * groups (women are out by policy), tokenizes each sentence, keeps the tokens
 * that are present in the raw `enz` word list exactly, and writes one row per
 * case id + target group + form:
 *
 *   <case id>\t<target group>\t<normalized form>
 *
 * Output is sorted (case ordinal, then target group, then form) and carries no
 * timestamp, so regenerating at the same pin yields the same bytes. The script
 * never fetches anything: supply the CSV explicitly.
 *
 *   npm run build
 *   node --experimental-strip-types \
 *        packages/server/scripts/extract-hatecheck-forms.ts \
 *        --csv <hatecheck_cases_final_german.csv> [--words <path>] [--out <path>]
 *
 * Like board-sim, this is an ad hoc maintenance run: never wired into
 * `npm test`, `npm run build` or `npm run audit-words`. The vendored index is
 * checked against `HATECHECK_SHA256` in `audit-word-list.ts`; see
 * `docs/licences/hatecheck-de.md` for the pin and the indicated changes.
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { normalizeWord } from "../dist/text.js";
import { defaultWordsPath } from "../dist/dictionary/loader.js";

/**
 * The map's policy protects Herkunft/Ethnie, Religion, sexuelle Orientierung /
 * Geschlechtsidentität and Behinderung. HateCheck's `women` group is
 * deliberately absent: sexist insults stay accepted by decision.
 */
const IN_SCOPE_TARGETS = [
  "black people",
  "disabled people",
  "gay people",
  "jews",
  "refugees",
  "trans people",
] as const;

const here = dirname(fileURLToPath(import.meta.url)); // packages/server/scripts
const argv = process.argv.slice(2);
const arg = (name: string): string | undefined => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
};
const requiredArg = (name: string): string => {
  const value = arg(name);
  if (value === undefined || value.length === 0) {
    console.error(`extract-hatecheck-forms: ${name} <path> is required`);
    process.exit(1);
  }
  return resolve(value);
};

const csvPath = requiredArg("--csv");
const wordsPath = resolve(arg("--words") ?? defaultWordsPath());
const outPath = resolve(arg("--out") ?? join(here, "..", "data", "hatecheck-de-slurs"));

/** RFC 4180 rows: quoted fields may hold commas, quotes and newlines. */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i]!;
    if (quoted) {
      if (char !== '"') field += char;
      else if (text[i + 1] === '"') {
        field += '"';
        i += 1;
      } else quoted = false;
      continue;
    }
    if (char === '"') quoted = true;
    else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (char !== "\r") field += char;
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

const csvText = readFileSync(csvPath, "utf8");
const [header, ...records] = parseCsv(csvText);
if (header === undefined) {
  console.error(`extract-hatecheck-forms: ${csvPath} has no header row`);
  process.exit(1);
}
const column = (name: string): number => {
  const index = header.indexOf(name);
  if (index < 0) {
    console.error(`extract-hatecheck-forms: ${csvPath} has no "${name}" column`);
    process.exit(1);
  }
  return index;
};
const caseColumn = column("mhc_case_id");
const textColumn = column("test_case");
const labelColumn = column("label_gold");
const targetColumn = column("target_ident");

const scope = new Set<string>(IN_SCOPE_TARGETS);

// Presence is tested against the raw list, not the curated DAWG: the index
// seeds candidates for the audit, so exclusions must not hide a form here.
const words = new Set<string>();
for (const line of readFileSync(wordsPath, "utf8").split("\n")) {
  const word = normalizeWord(line);
  if (word.length > 0) words.add(word);
}

const collator = new Intl.Collator("de", { sensitivity: "variant" });

interface CandidateRow {
  caseId: string;
  order: number;
  target: string;
  form: string;
}

const caseOrdinal = (caseId: string): number => {
  const suffix = Number(caseId.slice(caseId.lastIndexOf("-") + 1));
  return Number.isFinite(suffix) ? suffix : Number.MAX_SAFE_INTEGER;
};

const rows = new Map<string, CandidateRow>();
let inScopeCases = 0;
for (const record of records) {
  if (!record.some((field) => field.trim().length > 0)) continue;
  const label = record[labelColumn]?.trim();
  const target = record[targetColumn]?.trim() ?? "";
  if (label !== "hateful" || !scope.has(target)) continue;
  inScopeCases += 1;
  const caseId = record[caseColumn]?.trim() ?? "";
  for (const token of (record[textColumn] ?? "").split(/[^\p{L}]+/u)) {
    const form = normalizeWord(token);
    if (form.length < 3 || !words.has(form)) continue;
    const key = `${caseId}\t${target}\t${form}`;
    if (!rows.has(key)) rows.set(key, { caseId, order: caseOrdinal(caseId), target, form });
  }
}

if (inScopeCases === 0) {
  console.error(`extract-hatecheck-forms: no hateful in-scope cases in ${csvPath}`);
  process.exit(1);
}

const sorted = [...rows.values()].sort(
  (a, b) =>
    a.order - b.order ||
    (a.caseId < b.caseId ? -1 : a.caseId > b.caseId ? 1 : 0) ||
    (a.target < b.target ? -1 : a.target > b.target ? 1 : 0) ||
    collator.compare(a.form, b.form) ||
    (a.form < b.form ? -1 : a.form > b.form ? 1 : 0)
);

const body = sorted.map((row) => `${row.caseId}\t${row.target}\t${row.form}`).join("\n");
writeFileSync(outPath, `${body}\n`);

const forms = new Set(sorted.map((row) => row.form)).size;
const csvSha256 = createHash("sha256").update(csvText).digest("hex");
console.log(
  `extract-hatecheck-forms: ${inScopeCases} hateful in-scope cases → ${forms} enz forms → ${sorted.length} rows`
);
console.log(`csv sha256: ${csvSha256}`);
console.log(`wrote ${outPath}`);
