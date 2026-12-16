// One-time bootstrap: builds data/vocab.js.
//   lessons 1-14  <- tools/legacy-vocab-1-14.json (hand-transcribed by the repo owner)
//   lessons 15-50 <- gogakueducation.com Minna no Nihongo practice page
// Run: node tools/build-vocab.mjs
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const LEGACY = path.join(root, "tools", "legacy-vocab-1-14.json");
const OUT = path.join(root, "data", "vocab.js");
const GOGaku_URL =
  "https://gogakueducation.com/wp-content/uploads/2026/05/Minna-no-Nihongo-Page.html";

// ---------------------------------------------------------------- legacy 1-14
const legacy = JSON.parse(fs.readFileSync(LEGACY, "utf8"));

const lessons = {};
for (const [key, words] of Object.entries(legacy)) {
  const n = Number(key.replace("lesson", ""));
  lessons[n] = words.map((w) => ({
    kana: w.kana.map((k) => k.trim()).filter(Boolean),
    english: w.english.trim(),
  }));
}

// ------------------------------------------------------------- gogaku 15-25
const html = await fetch(GOGaku_URL).then((r) => r.text());
const db = html.slice(html.indexOf("const vocabDatabase"), html.indexOf("currentLessonIdentifier"));
const keys = [...db.matchAll(/^\s*(\d{1,2})\s*:\s*\[/gm)].map((m) => ({ n: +m[1], i: m.index }));

const dropped = [];
const raw = {};
keys.forEach((k, idx) => {
  const chunk = db.slice(k.i, idx + 1 < keys.length ? keys[idx + 1].i : db.length);
  raw[k.n] = [...chunk.matchAll(
    /"japanese": "([^"]*)",\s*"pronunciation_nepali": "([^"]*)"[\s\S]*?"meaning_english": "([^"]*)"/g
  )].map((m) => ({ jp: m[1], kana: m[2], en: m[3] }));
});

const isKanji = (s) => /[\u4e00-\u9fff]/.test(s);

// The source stores numbers and spaces inside a few readings. Replace those
// with the reading a learner actually types, and move usage phrases to notes.
const READING_FIXES = {
  "４ぶんの１": { reading: "よんぶんのいち" },
  "７じをすぎます": { reading: "しちじをすぎます" },
  "しごとに なれます": { reading: "なれます", note: "しごとに" },
  "たべものが くさります": { reading: "くさります", note: "たべものが" },
  "５ねんせい": { reading: "ごねんせい" },
  "しつもんに こたえます": { reading: "こたえます", note: "しつもんに" },
  "１１０ばん": { reading: "ひゃくとうばん" },
  "１１９ばん": { reading: "ひゃくじゅうきゅうばん" },
};

for (let n = 15; n <= 50; n++) {
  const kept = [];
  const seen = new Set();
  for (const e of raw[n] ?? []) {
    const reason =
      e.kana.startsWith("～") || e.jp.startsWith("～") ? "suffix" :
      /[。！？]/.test(e.jp + e.kana) ? "sentence" :
      /fictitious/i.test(e.en) ? "fictitious" :
      !e.kana ? "no reading" :
      !e.en ? "no meaning" : null;
    if (reason) { dropped.push({ lesson: n, reason, ...e }); continue; }
    // The source appends usage hints inside the reading, e.g. のみます（くすりを）.
    // They are untypeable, so move them to a display-only note and strip the
    // sentence punctuation that also appears here.
    let reading = e.kana.trim();
    let note;
    const paren = /^(.*?)（(.+)）$/.exec(reading);
    if (paren) { reading = paren[1].trim(); note = paren[2].trim(); }
    const fix = READING_FIXES[e.kana.trim()] || READING_FIXES[reading];
    if (fix) {
      reading = fix.reading;
      if (fix.note) note = fix.note;
    }
    reading = reading.replace(/[\s\u3000、。！？]/g, "");
    if (!reading) { dropped.push({ lesson: n, reason: "no reading", ...e }); continue; }

    const english = e.en.trim();
    const duplicateKey = `${reading}|${english.toLowerCase()}`;
    if (seen.has(duplicateKey)) { dropped.push({ lesson: n, reason: "duplicate", ...e }); continue; }
    seen.add(duplicateKey);

    kept.push({
      kana: [reading],
      ...(isKanji(e.jp) && e.jp !== e.kana ? { display: e.jp.trim() } : {}),
      english,
      ...(note ? { note } : {}),
    });
  }

  // Same word + same meaning with alternate readings becomes one entry with
  // multiple accepted kana variants, e.g. 毎年（まいとし / まいねん）.
  const merged = [];
  const byMeaning = new Map();
  for (const item of kept) {
    const key = `${item.english.toLowerCase()}|${item.display ?? ""}|${item.note ?? ""}`;
    const existing = byMeaning.get(key);
    if (existing) {
      for (const kana of item.kana) {
        if (!existing.kana.includes(kana)) existing.kana.push(kana);
      }
    } else {
      const copy = { ...item, kana: [...item.kana] };
      byMeaning.set(key, copy);
      merged.push(copy);
    }
  }
  lessons[n] = merged;
}

// ------------------------------------------------------------------- output
const lessonNumbers = Object.keys(lessons).map(Number).sort((a, b) => a - b);
const totals = lessonNumbers.map((n) => lessons[n].length);

const body = lessonNumbers.map((n) => {
  const entries = lessons[n].map((e) => {
    const parts = [`kana: ${JSON.stringify(e.kana)}`];
    if (e.display) parts.push(`display: ${JSON.stringify(e.display)}`);
    parts.push(`english: ${JSON.stringify(e.english)}`);
    if (e.note) parts.push(`note: ${JSON.stringify(e.note)}`);
    return `      { ${parts.join(", ")} }`;
  });
  return `    ${n}: {\n      entries: [\n${entries.join(",\n")}\n      ]\n    }`;
}).join(",\n");

const out = `// Minna no Nihongo I & II vocabulary, lessons 1-50.
// Generated by tools/build-vocab.mjs -- edit that script, not this file.
// See data/SOURCES.md for provenance.
window.MINNA_VOCAB = {
  meta: {
    book: "Minna no Nihongo I & II",
    lessons: ${lessonNumbers.length},
    schema: 2,
    built: ${JSON.stringify(new Date().toISOString().slice(0, 10))},
  },
  lessons: {
${body}
  }
};
`;

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, out, "utf8");

console.log("lessons:", lessonNumbers.length, "(L1-" + lessonNumbers.at(-1) + ")");
console.log("per lesson:", lessonNumbers.map((n) => n + ":" + lessons[n].length).join(" "));
console.log("total:", totals.reduce((a, b) => a + b, 0));
const byReason = {};
for (const d of dropped) byReason[d.reason] = (byReason[d.reason] ?? 0) + 1;
console.log("dropped:", JSON.stringify(byReason));
fs.writeFileSync(path.join(root, "data", "dropped.json"), JSON.stringify(dropped, null, 2));
