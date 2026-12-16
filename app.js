/* Minna no Nihongo I & II — vocabulary drill.
   English prompt, typed romaji, checked against the kana reading. */
(() => {
  "use strict";

  const vocab = window.MINNA_VOCAB;
  if (!vocab || !vocab.lessons) {
    document.getElementById("prompt").textContent = "Vocabulary data failed to load.";
    return;
  }

  const hasWanakana = typeof window.wanakana !== "undefined";
  const audioMap =
    window.MINNA_AUDIO && typeof window.MINNA_AUDIO === "object" ? window.MINNA_AUDIO : null;
  const lessonNumbers = Object.keys(vocab.lessons).map(Number).sort((a, b) => a - b);
  const LEVEL_LESSONS = {
    N5: lessonNumbers.filter((n) => n <= 25),
    N4: lessonNumbers.filter((n) => n > 25),
  };
  const STORE_KEY = "minna-vocab:v2";
  const ADVANCE_DELAY = 520;
  const THEMES = ["auto", "light", "dark"];

  const $ = (id) => document.getElementById(id);
  const els = {
    rail: $("lesson-rail"),
    railRange: $("rail-range"),
    prompt: $("prompt"),
    promptNote: $("prompt-note"),
    answer: $("answer"),
    mirror: $("mirror-romaji"),
    feedback: $("feedback"),
    progress: $("progress-fill"),
    progressBar: document.querySelector(".progress"),
    remaining: $("remaining"),
    score: $("score"),
    badge: $("lesson-badge"),
    card: $("quiz-card"),
    results: $("results"),
    romajiToggle: $("romaji-toggle"),
    live: $("live-status"),
    themeToggle: $("theme-toggle"),
    soundToggle: $("sound-toggle"),
    mixedStart: $("mixed-start"),
    weakStart: $("weak-start"),
    weakCount: $("weak-count"),
    levelButtons: Array.from(document.querySelectorAll(".level-btn")),
  };

  // ---------------------------------------------------------------- storage
  const STORE_VERSION = 4;
  const defaults = {
    lessons: {},
    settings: { romaji: true, theme: "auto", sound: true },
    lastLesson: lessonNumbers[0],
    lastByLevel: {
      N5: LEVEL_LESSONS.N5[0] ?? 1,
      N4: LEVEL_LESSONS.N4[0] ?? 26,
    },
    level: "N5",
    weak: {},
    mixed: {
      N5: { best: 0, runs: 0 },
      N4: { best: 0, runs: 0 },
    },
  };
  let store = readStore();

  function normalizeBest(value) {
    const best = Number(value && value.best);
    const runs = Number(value && value.runs);
    return {
      best: Number.isFinite(best) && best > 0 ? Math.min(best, 1) : 0,
      runs: Number.isFinite(runs) && runs > 0 ? runs : 0,
    };
  }

  function readStore() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORE_KEY) || "{}");
      const parsed = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
      const settings = parsed.settings && typeof parsed.settings === "object" ? parsed.settings : {};
      const lastLessonRaw = Number(parsed.lastLesson);
      const lastLesson = lessonNumbers.includes(lastLessonRaw) ? lastLessonRaw : defaults.lastLesson;
      const parsedVersion = Number(parsed.version) || 0;
      const legacyRomaji = parsedVersion < 3;

      const rawLastByLevel =
        parsed.lastByLevel && typeof parsed.lastByLevel === "object" ? parsed.lastByLevel : {};
      const lastByLevel = {};
      for (const [level, lessons] of Object.entries(LEVEL_LESSONS)) {
        const candidate = Number(rawLastByLevel[level]);
        lastByLevel[level] = lessons.includes(candidate) ? candidate : lessons[0] ?? defaults.lastByLevel[level];
      }
      for (const [level, lessons] of Object.entries(LEVEL_LESSONS)) {
        if (lessons.includes(lastLesson) && !lessons.includes(Number(rawLastByLevel[level]))) {
          lastByLevel[level] = lastLesson;
        }
      }

      const rawMixed = parsed.mixed && typeof parsed.mixed === "object" ? parsed.mixed : {};
      const mixed = {
        N5: normalizeBest(rawMixed.N5 ?? (rawMixed.best !== undefined ? rawMixed : null)),
        N4: normalizeBest(rawMixed.N4),
      };

      let level = typeof parsed.level === "string" && LEVEL_LESSONS[parsed.level] ? parsed.level : null;
      if (!level) level = lastLessonRaw > 25 && LEVEL_LESSONS.N4.length ? "N4" : "N5";

      return {
        ...defaults,
        ...parsed,
        version: STORE_VERSION,
        level,
        lastLesson,
        lastByLevel,
        lessons: parsed.lessons && typeof parsed.lessons === "object" ? { ...parsed.lessons } : {},
        settings: {
          ...defaults.settings,
          ...settings,
          ...(legacyRomaji ? { romaji: true } : {}),
        },
        weak: parsed.weak && typeof parsed.weak === "object" ? { ...parsed.weak } : {},
        mixed,
      };
    } catch {
      return {
        ...defaults,
        version: STORE_VERSION,
        lessons: {},
        settings: { ...defaults.settings },
        lastLesson: defaults.lastLesson,
        lastByLevel: { ...defaults.lastByLevel },
        level: "N5",
        weak: {},
        mixed: {
          N5: { best: 0, runs: 0 },
          N4: { best: 0, runs: 0 },
        },
      };
    }
  }

  function lessonLevel(lessonNumber) {
    for (const [level, lessons] of Object.entries(LEVEL_LESSONS)) {
      if (lessons.includes(Number(lessonNumber))) return level;
    }
    return null;
  }

  function currentLevel() {
    return LEVEL_LESSONS[store.level] ? store.level : "N5";
  }

  function levelLessons(level = currentLevel()) {
    return LEVEL_LESSONS[level] ?? LEVEL_LESSONS.N5;
  }

  function saveStore() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(store));
    } catch {
      /* private mode — progress just won't persist */
    }
  }

  // ------------------------------------------------------------------ helpers
  function shuffle(list) {
    const out = [...list];
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  // Wanakana only ever emits hiragana, so katakana answers such as ノート could
  // never be typed. Fold both sides to hiragana before comparing, but keep the
  // long vowel mark: converting it turns のーと into のうと.
  function normalise(value) {
    const text = String(value ?? "").normalize("NFKC").trim();
    const kana = hasWanakana ? wanakana.toHiragana(text, { convertLongVowelMark: false }) : text;
    return kana.replace(/[\s\u3000]/g, "");
  }

  function matches(input, entry) {
    const attempt = normalise(input);
    return attempt.length > 0 && entry.kana.some((option) => normalise(option) === attempt);
  }

  function romajiOf(kana) {
    return hasWanakana ? wanakana.toRomaji(kana, { convertLongVowelMark: false }) : "";
  }

  function primaryKana(entry) {
    return entry.kana.join(" / ");
  }

  function setFeedback(kind, html) {
    els.feedback.className = "feedback" + (kind ? " " + kind : "");
    els.feedback.innerHTML = html || "";
  }

  function announce(text) {
    els.live.textContent = text;
  }

  function setProgress(percent, ariaText) {
    if (els.progress) els.progress.style.width = `${percent}%`;
    if (!els.progressBar) return;
    els.progressBar.setAttribute("aria-valuenow", String(Math.round(percent)));
    if (ariaText !== undefined) els.progressBar.setAttribute("aria-valuetext", ariaText);
  }

  function currentTheme() {
    return THEMES.includes(store.settings.theme) ? store.settings.theme : "auto";
  }

  function applyTheme() {
    const theme = currentTheme();
    if (theme === "auto") document.documentElement.removeAttribute("data-theme");
    else document.documentElement.setAttribute("data-theme", theme);
    if (els.themeToggle) {
      els.themeToggle.dataset.mode = theme;
      els.themeToggle.setAttribute("aria-label", `Theme: ${theme}`);
      els.themeToggle.title = `Theme: ${theme}`;
    }
  }

  function japaneseVoice() {
    if (!("speechSynthesis" in window) || typeof window.SpeechSynthesisUtterance !== "function") return null;
    try {
      const voices = window.speechSynthesis.getVoices() || [];
      return voices.find((voice) => /^ja(?:[-_]|$)/i.test(voice.lang || "")) || null;
    } catch {
      return null;
    }
  }

  function audioUrl(entry) {
    if (!audioMap || !entry) return null;
    const url = audioMap[entry.kana[0]];
    return typeof url === "string" && url ? url : null;
  }

  function speechAvailable() {
    return Boolean(japaneseVoice() || (audioMap && Object.keys(audioMap).length > 0));
  }

  function canSpeak(entry) {
    return Boolean(japaneseVoice() || audioUrl(entry));
  }

  function syncRomajiToggle() {
    if (!els.romajiToggle) return;
    els.romajiToggle.setAttribute("aria-pressed", String(Boolean(store.settings.romaji)));
    els.romajiToggle.classList.toggle("is-on", Boolean(store.settings.romaji));
  }

  function syncSpeechControls() {
    if (!els.soundToggle) return;
    const available = speechAvailable();
    els.soundToggle.hidden = !available;
    els.soundToggle.setAttribute("aria-pressed", String(Boolean(store.settings.sound)));
    els.soundToggle.classList.toggle("is-on", Boolean(store.settings.sound));
  }

  let activeAudio = null;

  function playAudio(url) {
    try {
      if (typeof window.Audio !== "function") return false;
      if (activeAudio) {
        try {
          activeAudio.pause();
          activeAudio.currentTime = 0;
        } catch {}
      }
      const audio = new window.Audio(url);
      activeAudio = audio;
      const played = audio.play();
      if (played && typeof played.catch === "function") played.catch(() => {});
      return true;
    } catch {
      return false;
    }
  }

  function speakEntry(entry) {
    const voice = japaneseVoice();
    if (voice) {
      try {
        const utterance = new window.SpeechSynthesisUtterance(entry.kana[0]);
        utterance.voice = voice;
        utterance.lang = voice.lang || "ja-JP";
        utterance.rate = 0.85;
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(utterance);
        return;
      } catch {}
    }
    const url = audioUrl(entry);
    if (url) playAudio(url);
  }

  const SPEAK_ICON =
    '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M4.5 9.6v4.8h3.2L12.8 18V6L7.7 9.6H4.5Z"/><path d="M15.8 9.5a3.6 3.6 0 0 1 0 5"/>' +
    '<path d="M18.3 7.2a7 7 0 0 1 0 9.6"/></svg>';

  function makeSpeakButton(label, entry) {
    const speak = document.createElement("button");
    speak.type = "button";
    speak.className = "speak";
    speak.setAttribute("aria-label", label);
    speak.innerHTML = SPEAK_ICON;
    speak.addEventListener("click", () => speakEntry(entry));
    return speak;
  }

  let speakTimer = 0;

  function scheduleSpeak(entry, delay = 0) {
    clearTimeout(speakTimer);
    if (!store.settings.sound) return;
    if (delay > 0) {
      speakTimer = window.setTimeout(() => speakEntry(entry), delay);
    } else {
      speakEntry(entry);
    }
  }

  function playEffect(name, ...args) {
    if (!store.settings.sound) return;
    const sfx = window.nihongoSfx;
    if (sfx && typeof sfx[name] === "function") {
      try {
        sfx[name](...args);
      } catch {}
    }
  }

  // ----------------------------------------------------------------- weakest
  function weakKey(entry) {
    return `${entry.lesson}|${entry.kana[0]}|${entry.english}`;
  }

  function weakCount() {
    const lessons = new Set(levelLessons());
    return Object.entries(store.weak).filter(([key, count]) => {
      if (!(Number(count) > 0)) return false;
      const lesson = Number(key.slice(0, key.indexOf("|")));
      return lessons.has(lesson);
    }).length;
  }

  function entriesForLessons(lessons) {
    return lessons.flatMap((n) => (vocab.lessons[n]?.entries ?? []).map((entry) => ({ ...entry, lesson: n })));
  }

  function levelEntries(level = currentLevel()) {
    return entriesForLessons(levelLessons(level));
  }

  function allEntries() {
    return entriesForLessons(lessonNumbers);
  }

  function weakEntries() {
    return levelEntries()
      .map((entry) => ({ entry, count: Number(store.weak[weakKey(entry)]) || 0 }))
      .filter((item) => item.count > 0)
      .sort((a, b) => b.count - a.count || a.entry.lesson - b.entry.lesson)
      .map((item) => item.entry);
  }

  function syncModeCards() {
    const active = state ? (state.mode === "retry" ? state.origin : state.mode) : null;
    const tabs = [
      [els.mixedStart, "mixed"],
      [els.weakStart, "weak"],
    ];
    for (const [el, mode] of tabs) {
      if (!el) continue;
      const on = active === mode;
      el.classList.toggle("is-active", on);
      el.setAttribute("aria-pressed", String(on));
    }
  }

  function renderReviewButtons() {
    const count = weakCount();
    if (els.weakStart) {
      els.weakStart.disabled = count === 0;
      els.weakStart.classList.toggle("is-empty", count === 0);
      const label =
        count === 0
          ? "No weak words to review yet"
          : `Review ${count} weak word${count === 1 ? "" : "s"} in ${currentLevel()}`;
      els.weakStart.title = label;
      els.weakStart.setAttribute("aria-label", label);
    }
    if (els.weakCount) els.weakCount.textContent = String(count);
    syncModeCards();
  }

  function renderLevelSwitch() {
    const level = currentLevel();
    for (const button of els.levelButtons) {
      const active = button.dataset.level === level;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    }
    if (els.railRange) {
      const list = levelLessons();
      els.railRange.textContent = list.length ? `${list[0]}–${list[list.length - 1]}` : "";
    }
  }

  // -------------------------------------------------------------- lesson rail
  function renderRail() {
    renderLevelSwitch();
    els.rail.replaceChildren();
    for (const n of levelLessons()) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "chip";
      button.textContent = String(n);
      button.dataset.lesson = String(n);
      button.setAttribute("aria-label", `Lesson ${n}`);
      if (state && state.lesson === n) button.classList.add("is-active");
      const saved = store.lessons[n];
      if (saved && saved.best > 0) {
        const best = Math.round(saved.best * 100);
        button.classList.add("is-seen");
        button.dataset.best = String(best);
        button.style.setProperty("--best", `${best}%`);
        button.title = `best ${best}%`;
      }
      button.addEventListener("click", () => startLesson(n));
      els.rail.append(button);
    }
    const active = els.rail.querySelector(".is-active");
    if (active) {
      active.setAttribute("aria-current", "true");
      if (typeof active.scrollIntoView === "function") {
        try {
          active.scrollIntoView({ block: "nearest", inline: "center" });
        } catch {}
      }
    }
    renderReviewButtons();
  }

  function setLevel(level) {
    if (!LEVEL_LESSONS[level] || level === currentLevel()) return;
    store.level = level;
    saveStore();
    const lessons = levelLessons(level);
    const target = lessons.includes(Number(store.lastByLevel?.[level]))
      ? Number(store.lastByLevel[level])
      : lessons[0];
    if (target != null) startLesson(target);
    else renderRail();
  }

  // ------------------------------------------------------------------- state
  let state = null;
  let advanceTimer = 0;

  function badgeText(mode, lessonNumber) {
    if (mode === "lesson") return `Lesson ${lessonNumber}`;
    if (mode === "retry") return lessonNumber != null ? `Lesson ${lessonNumber} · retry` : "Retry";
    if (mode === "mixed") return "Mixed practice";
    return "Weak words";
  }

  function eyebrowText(mode, lessonNumber) {
    if (mode === "lesson") return `Lesson ${lessonNumber}`;
    if (mode === "retry") return lessonNumber != null ? `Retry · Lesson ${lessonNumber}` : "Retry";
    if (mode === "mixed") return "Mixed practice";
    return "Weak words";
  }

  function tierTitle(accuracy) {
    if (accuracy >= 1) return "完璧！";
    if (accuracy >= 0.9) return "すごい！";
    if (accuracy >= 0.7) return "よくできました";
    return "おつかれさま";
  }

  function startSession(mode, lessonNumber, entries, origin = null) {
    clearTimeout(advanceTimer);
    const sessionLevel =
      mode === "mixed" || mode === "weak"
        ? currentLevel()
        : lessonLevel(lessonNumber) ?? currentLevel();
    state = {
      mode,
      origin: origin ?? mode,
      level: sessionLevel,
      lesson: lessonNumber,
      entries,
      queue: shuffle(entries),
      total: entries.length,
      completed: 0,
      misses: 0,
      streak: 0,
      phase: "ask",
      current: null,
      missed: new Map(),
    };

    if ((mode === "lesson" || mode === "retry") && lessonNumber != null) {
      store.level = sessionLevel;
      store.lastLesson = lessonNumber;
      if (LEVEL_LESSONS[sessionLevel]) store.lastByLevel[sessionLevel] = lessonNumber;
      saveStore();
    }

    let hash = null;
    if (mode === "mixed") hash = "#mixed";
    else if (mode === "weak") hash = "#weak";
    else if (lessonNumber != null) hash = `#lesson-${lessonNumber}`;
    if (hash && location.hash !== hash) {
      history.replaceState(null, "", hash);
    }

    els.card.hidden = false;
    els.results.hidden = true;
    els.answer.disabled = false;
    els.answer.value = "";
    els.mirror.textContent = "";
    setFeedback("", "");
    els.results.setAttribute("aria-label", "Lesson results");
    els.badge.textContent = badgeText(mode, lessonNumber);
    renderRail();
    nextQuestion();
  }

  function startLesson(lessonNumber, options = {}) {
    const lesson = vocab.lessons[lessonNumber];
    if (!lesson) return;
    const source = options.only ?? lesson.entries;
    const entries = source.map((entry) => ({ ...entry, lesson: lessonNumber }));
    startSession(options.only ? "retry" : "lesson", lessonNumber, entries);
  }

  function startRetry(entries, lessonNumber, origin) {
    const list = entries.map((entry) => ({ ...entry, lesson: entry.lesson ?? lessonNumber }));
    startSession("retry", lessonNumber, list, origin ?? (lessonNumber != null ? "lesson" : "mixed"));
  }

  function startMixed() {
    const entries = shuffle(levelEntries()).slice(0, 20);
    if (!entries.length) return;
    startSession("mixed", null, entries);
  }

  function startWeak() {
    const entries = weakEntries().slice(0, 20);
    if (!entries.length) return;
    startSession("weak", null, entries);
  }

  function nextQuestion() {
    clearTimeout(advanceTimer);
    clearTimeout(speakTimer);
    setFeedback("", "");
    els.mirror.textContent = "";
    els.answer.value = "";

    if (!state.queue.length) return finish();

    state.current = state.queue[0];
    state.phase = "ask";
    els.prompt.textContent = state.current.english;
    els.prompt.classList.remove("prompt-in");
    void els.prompt.offsetWidth;
    els.prompt.classList.add("prompt-in");
    els.promptNote.hidden = !state.current.note;
    els.promptNote.textContent = state.current.note ? `（${state.current.note}）` : "";
    els.remaining.textContent = `${state.queue.length} left`;
    els.score.classList.remove("pop");
    els.score.textContent = state.streak > 1 ? `${state.streak} in a row` : "";
    if (state.streak > 1) {
      void els.score.offsetWidth;
      els.score.classList.add("pop");
    }
    const percent = state.total ? (state.completed / state.total) * 100 : 0;
    setProgress(percent, `${state.queue.length} left`);
    els.answer.disabled = false;
    els.answer.focus();
  }

  function reveal(entry, kind) {
    const parts = [
      `<span class="answer-kana jp">${primaryKana(entry)}</span>`,
      entry.display ? `<span class="answer-kanji jp">${entry.display}</span>` : "",
      store.settings.romaji ? `<span class="answer-romaji">${romajiOf(entry.kana[0])}</span>` : "",
      entry.note ? `<span class="answer-note jp">（${entry.note}）</span>` : "",
    ].filter(Boolean);

    const wrapper = document.createElement("span");
    wrapper.className = "reveal " + kind;
    wrapper.innerHTML = parts.join("");
    if (canSpeak(entry)) {
      wrapper.append(" ", makeSpeakButton("Hear the answer", entry));
    }
    return wrapper;
  }

  function recordCorrect(entry) {
    const key = weakKey(entry);
    if (state.missed.has(key)) return;
    if (!Object.prototype.hasOwnProperty.call(store.weak, key)) return;
    const next = (Number(store.weak[key]) || 0) - 1;
    if (next > 0) store.weak[key] = next;
    else delete store.weak[key];
    saveStore();
    renderReviewButtons();
  }

  function markMissed(entry) {
    const key = weakKey(entry);
    state.missed.set(key, entry);
    store.weak[key] = (Number(store.weak[key]) || 0) + 1;
    saveStore();
    renderReviewButtons();
  }

  function submit() {
    if (!state || state.phase !== "ask") return;
    const raw = els.answer.value.trim();
    if (!raw) return;

    const entry = state.current;

    if (matches(raw, entry)) {
      state.queue.shift();
      state.completed++;
      state.streak++;
      state.phase = "wait";
      els.answer.value = "";
      els.feedback.replaceChildren();
      const line = document.createElement("span");
      line.className = "verdict ok";
      line.textContent = state.streak > 2 ? `Correct · ${state.streak} in a row` : "Correct";
      els.feedback.className = "feedback correct";
      els.feedback.append(line);
      announce("Correct");
      recordCorrect(entry);
      playEffect("correct", state.streak);
      scheduleSpeak(entry, 240);
      setProgress(state.total ? (state.completed / state.total) * 100 : 0);
      advanceTimer = window.setTimeout(nextQuestion, ADVANCE_DELAY);
      return;
    }

    state.misses++;
    state.streak = 0;
    markMissed(entry);
    state.phase = "review";
    els.feedback.className = "feedback incorrect";
    els.feedback.replaceChildren(reveal(entry, "bad"));
    const hint = document.createElement("span");
    hint.className = "advance-hint";
    hint.textContent = "Enter to continue";
    els.feedback.append(hint);
    announce(`Incorrect. The answer is ${entry.kana[0]}`);
    playEffect("wrong");
    scheduleSpeak(entry, 200);

    // Retry this word later in the run instead of dropping it.
    const failed = state.queue.shift();
    state.queue.push(failed);
    els.answer.select();
  }

  function skip() {
    if (!state || state.phase !== "ask") return;
    state.misses++;
    state.streak = 0;
    const entry = state.current;
    markMissed(entry);
    state.phase = "review";
    els.feedback.className = "feedback incorrect";
    els.feedback.replaceChildren(reveal(entry, "bad"));
    const hint = document.createElement("span");
    hint.className = "advance-hint";
    hint.textContent = "Enter to continue";
    els.feedback.append(hint);
    announce(`Skipped. The answer is ${entry.kana[0]}`);
    scheduleSpeak(entry, 0);
    state.queue.push(state.queue.shift());
    els.answer.select();
    els.answer.focus();
  }

  // ----------------------------------------------------------------- results
  function buildMissedList(missedList) {
    const wrap = document.createElement("div");
    wrap.className = "missed";
    const title = document.createElement("p");
    title.className = "missed-title";
    title.textContent = "Worth another pass";
    wrap.append(title);
    const ul = document.createElement("ul");
    for (const entry of missedList) {
      const li = document.createElement("li");
      const kana = document.createElement("span");
      kana.className = "jp kana";
      kana.textContent = primaryKana(entry);
      li.append(kana);
      if (entry.display) {
        const kanji = document.createElement("span");
        kanji.className = "jp kanji";
        kanji.textContent = entry.display;
        li.append(" ", kanji);
      }
      const meaning = document.createElement("span");
      meaning.className = "meaning";
      meaning.textContent = entry.english;
      li.append(" ", meaning);
      if (store.settings.romaji) {
        const romaji = document.createElement("span");
        romaji.className = "missed-romaji";
        romaji.textContent = romajiOf(entry.kana[0]);
        li.append(" ", romaji);
      }
      if (canSpeak(entry)) {
        li.append(" ", makeSpeakButton("Hear word", entry));
      }
      ul.append(li);
    }
    wrap.append(ul);
    return wrap;
  }

  function finish() {
    state.phase = "done";
    const accuracy = state.total / (state.total + state.misses);
    const mode = state.mode;
    const origin = state.origin ?? mode;
    const lessonNumber = state.lesson;
    const sessionLevel = state.level ?? currentLevel();

    if (mode === "lesson" && lessonNumber != null) {
      const saved = store.lessons[lessonNumber] ?? { best: 0, runs: 0 };
      store.lessons[lessonNumber] = {
        best: Math.max(saved.best ?? 0, accuracy),
        runs: (saved.runs ?? 0) + 1,
      };
      saveStore();
    } else if (mode === "mixed") {
      const saved = store.mixed?.[sessionLevel] ?? { best: 0, runs: 0 };
      store.mixed = {
        ...store.mixed,
        [sessionLevel]: {
          best: Math.max(saved.best ?? 0, accuracy),
          runs: (saved.runs ?? 0) + 1,
        },
      };
      saveStore();
    }

    renderRail();

    const missedList = [...state.missed.values()];
    const eyebrow = eyebrowText(mode, lessonNumber);

    els.results.replaceChildren();

    const heading = document.createElement("div");
    heading.className = "results-head";
    const eyebrowEl = document.createElement("p");
    eyebrowEl.className = "eyebrow";
    eyebrowEl.textContent = eyebrow;
    const title = document.createElement("h2");
    title.className = "jp";
    title.textContent = tierTitle(accuracy);
    const sub = document.createElement("p");
    sub.className = "results-sub";
    sub.textContent = `${state.total} words · ${state.misses} miss${state.misses === 1 ? "" : "es"}`;
    heading.append(eyebrowEl, title, sub);
    els.results.append(heading);

    const rows = [["Accuracy", `${Math.round(accuracy * 100)}%`]];
    if ((mode === "lesson" || mode === "retry") && lessonNumber != null) {
      const best = store.lessons[lessonNumber]?.best ?? 0;
      rows.push(["Best", `${Math.round(best * 100)}%`]);
    } else if (mode === "mixed" || (mode === "retry" && origin === "mixed")) {
      rows.push(["Best", `${Math.round((store.mixed?.[sessionLevel]?.best ?? 0) * 100)}%`]);
    } else {
      rows.push(["Weak left", String(weakCount())]);
    }
    rows.push(["Words", String(state.total)]);

    const stats = document.createElement("dl");
    stats.className = "stats";
    for (const [label, value] of rows) {
      const wrap = document.createElement("div");
      const dt = document.createElement("dt");
      dt.textContent = label;
      const dd = document.createElement("dd");
      dd.textContent = value;
      wrap.append(dt, dd);
      stats.append(wrap);
    }
    els.results.append(stats);

    if (missedList.length) els.results.append(buildMissedList(missedList));

    const actions = document.createElement("div");
    actions.className = "actions";

    if (missedList.length) {
      const retry = document.createElement("button");
      retry.type = "button";
      retry.className = "primary";
      retry.textContent = `Retry ${missedList.length} missed`;
      retry.addEventListener("click", () => startRetry(missedList, lessonNumber, origin));
      actions.append(retry);
    }

    const again = document.createElement("button");
    again.type = "button";
    again.className = missedList.length ? "secondary" : "primary";
    again.textContent = "Play again";
    again.addEventListener("click", () => {
      if (mode === "mixed" || (mode === "retry" && origin === "mixed")) startMixed();
      else if (mode === "weak" || (mode === "retry" && origin === "weak")) startWeak();
      else if (lessonNumber != null) startLesson(lessonNumber);
      else startMixed();
    });
    actions.append(again);

    const next = lessonNumber != null ? lessonNumbers.find((n) => n > lessonNumber) : undefined;
    if (next) {
      const nextButton = document.createElement("button");
      nextButton.type = "button";
      nextButton.className = "secondary";
      nextButton.textContent = `Lesson ${next} →`;
      nextButton.addEventListener("click", () => startLesson(next));
      actions.append(nextButton);
    } else if (mode === "weak") {
      const mixedButton = document.createElement("button");
      mixedButton.type = "button";
      mixedButton.className = "secondary";
      mixedButton.textContent = "Mixed practice";
      mixedButton.addEventListener("click", () => startMixed());
      actions.append(mixedButton);
    } else if (mode === "mixed" && weakCount() > 0) {
      const weakButton = document.createElement("button");
      weakButton.type = "button";
      weakButton.className = "secondary";
      weakButton.textContent = `Weak words (${weakCount()})`;
      weakButton.addEventListener("click", () => startWeak());
      actions.append(weakButton);
    }

    els.results.append(actions);

    els.results.setAttribute("aria-label", `${eyebrow} results`);
    els.answer.disabled = true;
    els.card.hidden = true;
    els.results.hidden = false;
    setProgress(100, "0 left");
    els.results.tabIndex = -1;
    try {
      els.results.focus({ preventScroll: true });
    } catch {}
    announce(`${eyebrow} complete. Accuracy ${Math.round(accuracy * 100)} percent.`);
    playEffect("finish", accuracy);
    if (typeof window.nihongoCelebrate === "function") {
      try {
        window.nihongoCelebrate(accuracy);
      } catch {}
    }
  }

  // ------------------------------------------------------------------ events
  els.answer.addEventListener("input", () => {
    const value = els.answer.value;
    els.mirror.textContent = value && hasWanakana ? wanakana.toRomaji(value, { convertLongVowelMark: false }) : "";
  });

  els.answer.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      skip();
      return;
    }
    if (event.key !== "Enter") return;
    // Enter that confirms an IME candidate is not a submission.
    if (event.isComposing || event.keyCode === 229) return;
    event.preventDefault();

    if (!state) return;
    if (state.phase === "review") {
      nextQuestion();
      return;
    }
    if (state.phase === "wait") {
      clearTimeout(advanceTimer);
      nextQuestion();
      return;
    }
    submit();
  });

  if (els.romajiToggle) {
    els.romajiToggle.addEventListener("click", () => {
      store.settings.romaji = !store.settings.romaji;
      syncRomajiToggle();
      saveStore();
    });
  }

  if (els.themeToggle) {
    els.themeToggle.addEventListener("click", () => {
      store.settings.theme = THEMES[(THEMES.indexOf(currentTheme()) + 1) % THEMES.length];
      saveStore();
      applyTheme();
    });
  }

  if (els.soundToggle) {
    els.soundToggle.addEventListener("click", () => {
      store.settings.sound = !store.settings.sound;
      syncSpeechControls();
      saveStore();
    });
  }

  if ("speechSynthesis" in window && typeof window.speechSynthesis.addEventListener === "function") {
    window.speechSynthesis.addEventListener("voiceschanged", syncSpeechControls);
  }

  if (els.mixedStart) {
    els.mixedStart.addEventListener("click", () => startMixed());
  }

  if (els.weakStart) {
    els.weakStart.addEventListener("click", () => startWeak());
  }

  for (const button of els.levelButtons) {
    button.addEventListener("click", () => setLevel(button.dataset.level));
  }

  document.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === "Escape") return;
    if (document.activeElement === els.answer) return;
    if (state && state.phase === "ask" && /^[a-zA-Z]$/.test(event.key)) els.answer.focus();
  });

  window.addEventListener("hashchange", () => {
    startFromHash();
  });

  function startFromHash() {
    const hash = location.hash;
    const lessonMatch = hash.match(/^#lesson-(\d+)$/);
    if (lessonMatch) {
      const n = Number(lessonMatch[1]);
      if (vocab.lessons[n]) {
        startLesson(n);
        return true;
      }
    }
    if (hash === "#mixed") {
      startMixed();
      return true;
    }
    if (hash === "#weak" && weakCount() > 0) {
      startWeak();
      return true;
    }
    return false;
  }

  // --------------------------------------------------------------------- boot
  if (hasWanakana) {
    wanakana.bind(els.answer);
  } else {
    els.answer.placeholder = "type in kana";
    setFeedback("incorrect", "Kana conversion failed to load — you can still type kana directly.");
  }

  applyTheme();
  syncRomajiToggle();
  syncSpeechControls();
  if (els.progressBar) {
    els.progressBar.setAttribute("aria-valuemin", "0");
    els.progressBar.setAttribute("aria-valuemax", "100");
  }
  renderReviewButtons();

  if (!startFromHash()) {
    const level = currentLevel();
    const lessons = levelLessons(level);
    const savedForLevel = Number(store.lastByLevel?.[level]);
    const savedLast = Number(store.lastLesson);
    const initial = lessons.includes(savedForLevel)
      ? savedForLevel
      : lessons.includes(savedLast)
        ? savedLast
        : lessons[0];
    startLesson(initial);
  }
})();
