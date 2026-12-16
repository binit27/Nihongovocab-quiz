// Headless smoke test for the static app.
// Loads index.html in jsdom, evaluates the local scripts in page order, and
// drives the quiz the way a learner would (type + Enter).
//
//   node tools/smoke-test.mjs
//
// Exits non-zero on the first failed assertion.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { JSDOM } from "jsdom";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (file) => readFileSync(join(root, file), "utf8");

let checks = 0;
function ok(condition, label, detail = "") {
  checks += 1;
  if (condition) {
    console.log(`  ok  ${label}`);
    return;
  }
  console.error(`  FAIL ${label}${detail ? `\n       ${detail}` : ""}`);
  process.exit(1);
}

const html = read("index.html");
const scriptSrcs = [...html.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/gi)].map((m) => m[1]);

const dom = new JSDOM(html, {
  url: "https://example.test/",
  runScripts: "outside-only",
  pretendToBeVisual: true,
});

const { window } = dom;
// jsdom has no canvas backend; celebrate.js should bail gracefully when null.
if (window.HTMLCanvasElement) window.HTMLCanvasElement.prototype.getContext = () => null;
// Stub Web Speech so the TTS path can be exercised under jsdom.
const fakeVoices = [{ name: "Test Japanese", lang: "ja-JP" }];
const voiceListeners = new Set();
const spoken = [];
window.SpeechSynthesisUtterance = class {
  constructor(text) {
    this.text = text;
    this.lang = "";
    this.voice = null;
    this.rate = 1;
  }
};
Object.defineProperty(window, "speechSynthesis", {
  configurable: true,
  value: {
    getVoices: () => fakeVoices,
    speak: (utterance) => spoken.push(utterance),
    cancel: () => {},
    addEventListener: (type, listener) => {
      if (type === "voiceschanged") voiceListeners.add(listener);
    },
    removeEventListener: (type, listener) => voiceListeners.delete(listener),
  },
});
const playedAudio = [];
Object.defineProperty(window, "Audio", {
  configurable: true,
  value: class {
    constructor(src) {
      this.src = src;
      this.currentTime = 0;
    }
    play() {
      playedAudio.push(this.src);
      return Promise.resolve();
    }
    pause() {}
  },
});
// Old v2 saves stored romaji: false by default; the v3 migration turns it on once.
window.localStorage.setItem(
  "minna-vocab:v2",
  JSON.stringify({
    lessons: {},
    settings: { romaji: false, theme: "auto", sound: false },
    lastLesson: 1,
    weak: {},
    mixed: { best: 0, runs: 0 },
  }),
);
for (const src of scriptSrcs) {
  if (/^(?:https?:)?\/\//i.test(src)) continue;
  const file = src.replace(/^\.?\//, "");
  let code;
  try {
    code = read(file);
  } catch {
    continue;
  }
  window.eval(code);
}

const doc = window.document;
const $ = (selector) => doc.querySelector(selector);
const VOCAB = window.MINNA_VOCAB;
const toHiragana = (text) => window.wanakana.toHiragana(text, { convertLongVowelMark: false });
const toRomaji = (text) => window.wanakana.toRomaji(text, { convertLongVowelMark: false });

const allEntries = () =>
  Object.keys(VOCAB.lessons).flatMap((n) =>
    VOCAB.lessons[n].entries.map((entry) => ({ ...entry, lesson: Number(n) })),
  );

function activeLesson() {
  const chip = $(".chip.is-active");
  return chip ? Number(chip.dataset.lesson) : null;
}

function currentEntry() {
  const lesson = activeLesson();
  const prompt = $("#prompt").textContent;
  const entries = lesson && VOCAB.lessons[lesson] ? VOCAB.lessons[lesson].entries : allEntries();
  return {
    lesson,
    prompt,
    entry: entries.find((candidate) => candidate.english === prompt),
  };
}

function pressEnter() {
  const input = $("#answer");
  input.dispatchEvent(
    new window.KeyboardEvent("keydown", { key: "Enter", keyCode: 13, bubbles: true, cancelable: true }),
  );
}

function pressEscape() {
  const input = $("#answer");
  input.dispatchEvent(
    new window.KeyboardEvent("keydown", { key: "Escape", keyCode: 27, bubbles: true, cancelable: true }),
  );
}

function type(value) {
  const input = $("#answer");
  input.value = value;
  input.dispatchEvent(new window.Event("input", { bubbles: true }));
  pressEnter();
}

function click(element) {
  element.dispatchEvent(new window.MouseEvent("click", { bubbles: true, cancelable: true }));
}

function clickChip(lesson) {
  const chip = doc.querySelector(`.chip[data-lesson="${lesson}"]`);
  ok(Boolean(chip), `lesson ${lesson} chip exists`);
  click(chip);
}

function answerCorrectly() {
  const { lesson, prompt, entry } = currentEntry();
  ok(Boolean(entry), `prompt maps to an entry in lesson ${lesson}`, `prompt was ${JSON.stringify(prompt)}`);
  ok(entry.kana.length > 0, `entry "${prompt}" has a kana answer`);
  // Feed the hiragana reading, so katakana words are exercised too.
  type(toHiragana(entry.kana[0]));
  ok($("#feedback").textContent.includes("Correct"), `"${prompt}" accepted ${toHiragana(entry.kana[0])}`,
    `feedback was ${JSON.stringify($("#feedback").textContent)}`);
  return entry;
}

function $$count(selector) {
  return doc.querySelectorAll(selector).length;
}

console.log("\nrendering");
ok($$count("#lesson-rail .chip") === 25, "rail renders 25 lesson chips",
  `found ${$$count("#lesson-rail .chip")}`);
ok($("#prompt").textContent.trim().length > 0, "first prompt is populated");
ok(Boolean(currentEntry().entry), "first prompt is a vocab entry");
ok(Boolean(VOCAB) && Object.keys(window.MINNA_AUDIO || {}).length > 800, "pronunciation audio map is loaded");

console.log("\nromaji toggle");
const romajiToggle = $("#romaji-toggle");
ok(Boolean(romajiToggle), "#romaji-toggle exists");
ok(Boolean($("#romaji-note")) && $("#romaji-note").textContent.includes("romaji"),
  "romaji toggle has a small helper note");
ok(romajiToggle.getAttribute("aria-pressed") === "true", "romaji is on by default");
ok(romajiToggle.classList.contains("is-on"), "romaji button starts active");
click(romajiToggle);
ok(romajiToggle.getAttribute("aria-pressed") === "false", "romaji toggles off");
ok(!romajiToggle.classList.contains("is-on"), "romaji button loses .is-on");
click(romajiToggle);
ok(romajiToggle.getAttribute("aria-pressed") === "true", "romaji toggles back on");
ok(romajiToggle.classList.contains("is-on"), "romaji button regains .is-on");

console.log("\ntheme toggle");
const themeToggle = $("#theme-toggle");
ok(Boolean(themeToggle), "#theme-toggle exists");
ok(themeToggle.dataset.mode === "auto", "theme starts in auto mode");
ok(!doc.documentElement.hasAttribute("data-theme"), "auto mode sets no html[data-theme]");
click(themeToggle);
ok(themeToggle.dataset.mode === "light", "theme cycles to light");
ok(doc.documentElement.getAttribute("data-theme") === "light", "light mode sets html[data-theme=light]");
ok(themeToggle.getAttribute("aria-label") === "Theme: light", "theme button aria-label updates");
click(themeToggle);
ok(themeToggle.dataset.mode === "dark", "theme cycles to dark");
ok(doc.documentElement.getAttribute("data-theme") === "dark", "dark mode sets html[data-theme=dark]");
click(themeToggle);
ok(themeToggle.dataset.mode === "auto", "theme cycles back to auto");
ok(!doc.documentElement.hasAttribute("data-theme"), "auto mode removes html[data-theme] again");

console.log("\nsound toggle");
const soundToggle = $("#sound-toggle");
ok(Boolean(soundToggle), "#sound-toggle exists");
ok(soundToggle.hidden === false, "auto pronunciation is shown when a Japanese voice exists");
ok(soundToggle.getAttribute("aria-pressed") === "false", "sound starts off");
click(soundToggle);
ok(soundToggle.getAttribute("aria-pressed") === "true", "sound toggles on");
ok(soundToggle.classList.contains("is-on"), "sound button gains .is-on");
click(soundToggle);
ok(soundToggle.getAttribute("aria-pressed") === "false", "sound toggles off");
ok(!soundToggle.classList.contains("is-on"), "sound button loses .is-on");
fakeVoices.length = 0;
for (const listener of voiceListeners) listener();
ok(soundToggle.hidden === false, "auto pronunciation stays available via bundled audio without a voice");
fakeVoices.push({ name: "Test Japanese", lang: "ja-JP" });
for (const listener of voiceListeners) listener();
ok(soundToggle.hidden === false, "auto pronunciation returns when a Japanese voice appears");

console.log("\ncorrect answer advances");
const progressBar = $(".progress");
ok(Boolean(progressBar), ".progress progressbar exists");
ok(progressBar.getAttribute("aria-valuemin") === "0" && progressBar.getAttribute("aria-valuemax") === "100",
  "progressbar aria range is 0..100");
const first = currentEntry().prompt;
await answerCorrectly();
ok(Number(progressBar.getAttribute("aria-valuenow")) > 0, "progressbar aria-valuenow updates after a correct answer",
  `aria-valuenow was ${JSON.stringify(progressBar.getAttribute("aria-valuenow"))}`);
pressEnter();
ok(currentEntry().prompt !== first, "a new word appears after a correct answer",
  `still showing ${JSON.stringify(currentEntry().prompt)}`);
ok($("#feedback").textContent.trim() === "", "feedback is cleared for the next word",
  `feedback was ${JSON.stringify($("#feedback").textContent)}`);

console.log("\nwrong answer reveals the reading and adds a weak word");
const weakButton = $("#weak-start");
const weakCount = $("#weak-count");
ok(Boolean(weakButton), "#weak-start exists");
ok(Boolean(weakCount), "#weak-count exists");
ok(weakButton.hidden === true, "weak review button starts hidden");
const wrongTarget = currentEntry();
type("zzzz");
const feedback = $("#feedback").textContent;
ok(feedback.includes(wrongTarget.entry.kana[0]), "reveal shows the expected reading",
  `feedback was ${JSON.stringify(feedback)}`);
ok(feedback.includes(toRomaji(wrongTarget.entry.kana[0])), "reveal shows the romaji reading",
  `feedback was ${JSON.stringify(feedback)}`);
ok(feedback.includes("Enter to continue"), "reveal waits for Enter");
const speakButton = $("#feedback .speak");
ok(Boolean(speakButton), "reveal includes a speak button when a voice exists");
click(speakButton);
ok(spoken.length > 0 && spoken.at(-1).text === wrongTarget.entry.kana[0], "speak button speaks the answer",
  `spoken was ${JSON.stringify(spoken.at(-1))}`);
ok(spoken.at(-1).voice?.lang === "ja-JP", "speech selects the Japanese voice");
fakeVoices.length = 0;
click(speakButton);
ok(playedAudio.length > 0 && /^audio\/[0-9a-f]+\.mp3$/.test(playedAudio.at(-1)),
  "speak button falls back to bundled audio when no Japanese voice exists",
  `played was ${JSON.stringify(playedAudio.at(-1))}`);
fakeVoices.push({ name: "Test Japanese", lang: "ja-JP" });
ok(weakButton.hidden === false, "weak review button becomes visible after a wrong answer");
ok(weakCount.textContent.trim() === "1", "#weak-count updates to 1",
  `weak count was ${JSON.stringify(weakCount.textContent)}`);
$("#answer").value = "";
pressEnter();
ok($("#feedback").textContent.trim() === "", "Enter clears the review state");

console.log("\nweak review session clears the word");
ok($("#results").hidden === true, "results are hidden during the quiz");
click(weakButton);
ok($("#lesson-badge").textContent.includes("Weak words"), "weak session shows Weak words badge",
  `badge was ${JSON.stringify($("#lesson-badge").textContent)}`);
ok(activeLesson() === null, "weak session has no active lesson chip");
ok($("#results").hidden === true, "results stay hidden when weak session starts");
const weakPrompt = currentEntry().prompt;
ok(weakPrompt === wrongTarget.prompt, "weak session serves the missed word",
  `prompt was ${JSON.stringify(weakPrompt)}`);
await answerCorrectly();
ok(weakButton.hidden === true, "weak review button hides once the word is cleared");
ok(weakCount.textContent.trim() === "0", "#weak-count returns to 0",
  `weak count was ${JSON.stringify(weakCount.textContent)}`);
pressEnter();
ok($("#results").hidden === false, "results show after the weak session finishes");
ok($("#quiz-card").hidden === true, "quiz card hides when results show");
ok($("#results").textContent.includes("Weak words"), "weak results use the Weak words eyebrow",
  `results were ${JSON.stringify($("#results").textContent.slice(0, 160))}`);

console.log("\nskip reveals the answer and records a weak word");
clickChip(1);
ok($("#results").hidden === true, "starting a lesson hides results again");
ok($("#quiz-card").hidden === false, "starting a lesson shows the quiz card again");
const skipTarget = currentEntry();
pressEscape();
const skipFeedback = $("#feedback").textContent;
ok(skipFeedback.includes(skipTarget.entry.kana[0]), "Esc skip reveals the expected reading",
  `feedback was ${JSON.stringify(skipFeedback)}`);
ok(skipFeedback.includes(toRomaji(skipTarget.entry.kana[0])), "Esc skip reveals the romaji reading",
  `feedback was ${JSON.stringify(skipFeedback)}`);
ok($("#live-status").textContent.includes("Skipped"), "skip announces itself",
  `live status was ${JSON.stringify($("#live-status").textContent)}`);
ok(weakButton.hidden === false, "skipping marks the word as weak");
ok(weakCount.textContent.trim() === "1", "#weak-count updates after a skip",
  `weak count was ${JSON.stringify(weakCount.textContent)}`);
pressEnter();
ok($("#feedback").textContent.trim() === "", "Enter clears the skipped review");

console.log("\nmixed review");
const mixedButton = $("#mixed-start");
ok(Boolean(mixedButton), "#mixed-start exists");
click(mixedButton);
ok($("#lesson-badge").textContent.trim() === "Mixed review", "mixed session shows Mixed review badge",
  `badge was ${JSON.stringify($("#lesson-badge").textContent)}`);
ok($$count(".chip.is-active") === 0, "mixed session has no active lesson chip");
ok($("#results").hidden === true, "results stay hidden when mixed review starts");

console.log("\nkatakana words accept their hiragana reading (lesson 25)");
clickChip(25);
ok(activeLesson() === 25, "lesson 25 is active");
let katakanaSeen = 0;
for (let index = 0; index < VOCAB.lessons[25].entries.length; index += 1) {
  if ($("#results").hidden === false) break;
  const entry = await answerCorrectly();
  if (/[\u30a1-\u30fa]/.test(entry.kana[0])) katakanaSeen += 1;
  if ($("#results").hidden === true) pressEnter();
}
ok(katakanaSeen > 0, `answered ${katakanaSeen} katakana word(s) using hiragana input`);
ok($("#results").hidden === false, "finishing the lesson shows the results card");
ok($("#results").textContent.includes("100%"), "results report perfect accuracy",
  `results were ${JSON.stringify($("#results").textContent.slice(0, 160))}`);
ok(Number(progressBar.getAttribute("aria-valuenow")) === 100, "progressbar reaches 100 at the results");

console.log(`\n${checks} checks passed\n`);
