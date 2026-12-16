# Minna no Nihongo I & II: vocabulary drill

A no-build, offline-capable vocabulary quiz for *Minna no Nihongo Shokyū I & II*
(lessons 1-50), split into JLPT levels: **N5** covers lessons 1-25 and **N4**
covers lessons 26-50. An English meaning is shown; you type the Japanese reading
in romaji and it is converted to kana as you type. Katakana is part of the
vocabulary, so katakana words accept both katakana and hiragana input.

Live: <https://binit27.github.io/Nihongovocab-quiz/>

## Using it

- Pick **N5** (lessons 1-25) or **N4** (lessons 26-50) above the lesson list,
  then pick a lesson (on mobile: scroll the lesson strip). Seen lessons show a
  mastery bar based on your best score.
- Use the two cards below the lesson numbers for extra practice:
  - **Mixed practice**: 20 random words from the selected level, with its own
    best score per level.
  - **Weak words**: every word you miss or skip in the selected level is
    tracked here. The card enables when you have weak words and drills up to
    20 at a time, most-missed first, until you answer them cleanly in a later
    pass.
- Type the reading, press **Enter**. `ノート` and `のーと` both work.
- Wrong answer or **Esc** reveals the reading, **Enter** continues. Missed
  words come back later in the same run.
- The results card shows accuracy, best score, the words you missed, and
  one-click retry, replay, and next-lesson actions.
- The reveal and the missed list show the romaji reading alongside the kana,
  kanji, and usage note. **romaji** in the header turns this on and off; it is
  on by default.
- **Sound** in the header (on by default) plays a short win chime with each
  correct answer, a soft low tone for a miss, a small fanfare on strong
  results, and auto-pronounces words. It uses the browser's Japanese speech
  voice when one exists and falls back to bundled eSpeak NG MP3 clips, so
  pronunciation works in any browser. The speaker button in each reveal and
  missed-list row uses the same path. Turning Sound off mutes effects and auto
  pronunciation; manual speaker buttons still work.
- Zip through correct answers to keep the streak going; the win chimes vary
  each time and lift with your streak.
- The theme button cycles auto, light, and dark.
- Progress, weak words, and settings are kept in `localStorage`.
- The app is installable and works offline: it ships a web app manifest and a
  service worker that caches the app shell on first visit. Add it to your home
  screen on a phone, or just open `index.html` from disk.

## Layout

```
index.html                markup for the drill (loads the local scripts)
style.css                 washi/sumi theme, light + dark, manual theme override
app.js                    quiz engine: queue, matching, scoring, weak words, results
effects.js                Web Audio win/lose/finish tones (no audio files)
data/vocab.js             window.MINNA_VOCAB, the whole dataset (50 lessons)
data/audio-map.js         kana reading -> bundled pronunciation clip
audio/                    eSpeak NG MP3 pronunciation clips (1711 readings)
data/SOURCES.md           where the words and audio come from
vendor/wanakana.min.js    Wanakana 5.3.1, MIT, vendored (no CDN at runtime)
manifest.webmanifest      installable app metadata
sw.js                     offline app-shell cache
celebrate.js              paper-confetti flourish on strong results (optional hook)
icons/                    app icons, favicon, maskable icon, apple-touch-icon
tools/build-vocab.mjs     regenerates data/vocab.js from the source snapshots
tools/build-audio.mjs     regenerates audio/ and data/audio-map.js (espeak-ng + ffmpeg)
tools/validate-vocab.mjs  data invariants (kana-only readings, required fields)
tools/smoke-test.mjs      jsdom test that drives the real UI
```

There is no bundler and no framework: open `index.html` from disk and it works,
because the vocabulary is a plain `<script>` rather than a `fetch`ed JSON file.
The service worker and manifest only activate over `http(s)` (for example
GitHub Pages).

## Answer matching

Both the typed answer and every `kana` variant are normalised: NFKC, trimmed,
converted to hiragana with Wanakana, whitespace stripped. That single rule is
what makes katakana words, half-width katakana, full-width romaji and long-vowel
marks (`ー`) all compare correctly.

`convertLongVowelMark: false` is required: Wanakana's default rewrites `ノート`
to `のうと`, which would make the textbook spelling untypeable.

Kanji never appears in a `kana` array; it lives in `display` and is only shown,
never matched.

## Working on it

```sh
npm install
npm test          # validate data, then run the jsdom UI smoke test
npm run build       # re-extract data/vocab.js (needs network, for lessons 15-25)
npm run build:audio # regenerate audio/ and data/audio-map.js (needs espeak-ng + ffmpeg)
```

Regenerating data is a one-time operation and is committed; the site itself has
no build step and no network dependencies. Pronunciation clips are fetched on
demand and cached by the service worker after first play.

When shipping changes to the shell files (`index.html`, `style.css`, `app.js`,
data, icons), bump `CACHE_NAME` in `sw.js` so installed copies clear their old
precache. The worker fetches network-first with `cache: "no-store"` while
online, so new deploys are not mixed with stale cached assets, and activates
new versions immediately.

## Content and licensing

Vocabulary and translations belong to 3A Corporation and are used here for
personal, non-commercial study only. Pronunciation audio is synthesized
offline from the kana readings with eSpeak NG. See
[`data/SOURCES.md`](data/SOURCES.md).
