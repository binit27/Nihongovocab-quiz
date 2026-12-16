// Validates data/vocab.js. Errors fail the build, warnings are informational.
// Run: node tools/validate-vocab.mjs
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const src = fs.readFileSync(path.join(root, "data", "vocab.js"), "utf8");

globalThis.window = {};
new Function(src)();
const vocab = globalThis.window.MINNA_VOCAB;

const errors = [];
const warnings = [];
const KANA = /^[\u3041-\u3096\u30a1-\u30fa\u30fc\u30fd-\u30fe\u3099-\u309c\uff70]+$/;
const KANJI = /[\u4e00-\u9fff\u3005]/;

if (!vocab || !vocab.lessons) errors.push("data/vocab.js did not define window.MINNA_VOCAB.lessons");

const lessons = vocab?.lessons ?? {};
const expected = vocab?.meta?.lessons ?? 25;

for (let n = 1; n <= expected; n++) {
  const lesson = lessons[n];
  if (!lesson) { errors.push(`lesson ${n} is missing`); continue; }
  const entries = lesson.entries ?? [];
  if (!entries.length) { errors.push(`lesson ${n} has no entries`); continue; }

  const seenKana = new Map();
  const seenEnglish = new Map();

  entries.forEach((entry, i) => {
    const at = `lesson ${n} entry ${i + 1} (${entry.english ?? "?"})`;

    if (!Array.isArray(entry.kana) || entry.kana.length === 0) {
      errors.push(`${at}: kana must be a non-empty array`);
      return;
    }
    for (const option of entry.kana) {
      if (typeof option !== "string" || !option.trim()) {
        errors.push(`${at}: empty kana option`);
      } else if (KANJI.test(option)) {
        errors.push(`${at}: kana option "${option}" contains kanji and can never be typed`);
      } else if (!KANA.test(option)) {
        errors.push(`${at}: kana option "${option}" is not kana`);
      }
    }

    if (typeof entry.english !== "string" || !entry.english.trim()) {
      errors.push(`${at}: english is required`);
    }

    if (entry.display !== undefined) {
      if (!KANJI.test(entry.display)) errors.push(`${at}: display "${entry.display}" has no kanji`);
      if (entry.kana.includes(entry.display)) errors.push(`${at}: display duplicates a kana option`);
    }

    const extra = Object.keys(entry).filter((k) => !["kana", "display", "english", "note"].includes(k));
    if (extra.length) errors.push(`${at}: unexpected field(s) ${extra.join(", ")}`);
    if (entry.note !== undefined && typeof entry.note !== "string") errors.push(`${at}: note must be a string`);

    const kanaKey = entry.kana[0];
    const englishKey = (entry.english ?? "").toLowerCase();
    const englishNorm = englishKey.trim();
    if (seenKana.has(kanaKey)) {
      const meanings = seenKana.get(kanaKey);
      if (meanings.has(englishNorm)) {
        warnings.push(`lesson ${n}: "${kanaKey}" with meaning "${entry.english}" is defined twice`);
      } else {
        meanings.add(englishNorm);
      }
    } else {
      seenKana.set(kanaKey, new Set([englishNorm]));
    }

    if (seenEnglish.has(englishKey)) warnings.push(`lesson ${n}: english "${entry.english}" repeats`);
    else seenEnglish.set(englishKey, kanaKey);
  });
}

const total = Object.values(lessons).reduce((sum, l) => sum + (l.entries?.length ?? 0), 0);

if (warnings.length) {
  console.log(`\n${warnings.length} warning(s):`);
  for (const w of warnings) console.log("  ! " + w);
}

if (errors.length) {
  console.log(`\n${errors.length} error(s):`);
  for (const e of errors) console.log("  x " + e);
  process.exitCode = 1;
} else {
  console.log(`\nOK - ${Object.keys(lessons).length} lessons, ${total} entries`);
}
