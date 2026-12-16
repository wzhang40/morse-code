# How Morse Code works

This walks through `index.html` from top to bottom. It needs no background in Morse code or programming beyond high school. Each excerpt names its lines in `index.html`; `npm test` checks that every excerpt still matches, so this file can't quietly drift from the code. In an excerpt, `...` stands for text left out.

## 1. Morse code in one paragraph

International Morse code sends each character as a pattern of short and long signals: a **dot** and a **dash**. The standard is [Recommendation ITU-R M.1677-1](https://www.itu.int/rec/R-REC-M.1677-1-200910-I/en). All timing is counted in **units**, the length of one dot: a dash is 3 units; the gap between the dots and dashes of one letter is 1 unit; between letters, 3; between words, 7. Speed is given in words per minute, using the word PARIS, which is exactly 50 units long with its gap after it. So at 1 word per minute a unit is 60,000 ms ÷ 50 = 1200 ms, and at *w* words per minute it is 1200 ÷ *w* ms.

## 2. The safety lock

**Lines 5-5: the Content Security Policy**

```html
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-...'; style-src 'sha256-...'; media-src blob:; form-action 'none'; base-uri 'none'; require-trusted-types-for 'script'">
```

The browser reads this before anything else and enforces it:

- `default-src 'none'`: load nothing (no images, fonts, scripts, connections) unless named below.
- `script-src` and `style-src` list a SHA-256 fingerprint of the page's one script and one style block. Any other code, including code an attacker might slip in as text, is refused. After an edit, `node tests/page-check.mjs index.html --fix-fingerprints` recomputes them.
- `media-src blob:`: sound may play only from a file the page made in its own memory (a "blob"). This is the one thing this page needs beyond the usual rules.
- `form-action 'none'` and `base-uri 'none'` close two doors `default-src` doesn't cover; `require-trusted-types-for 'script'` makes Chrome and Edge refuse to turn text into HTML.

## 3. The page

**Lines 39-41: the text box**

```html
<label for="text">Text</label>
<textarea id="text" rows="3" maxlength="200" spellcheck="false" autocomplete="off" autocapitalize="off" autocorrect="off" writingsuggestions="false"></textarea>
<p class="note"><span id="count">0</span> / 200 characters. Letters A-Z, digits and . , : ? ' - / ( ) " = + @ &#233; &#215;. Letters in &lt; &gt;, such as &lt;SOS&gt;, are sent as one signal.</p>
```

`maxlength` makes the browser itself stop typing and pasting past 200 characters. Spell-check, autocomplete, autocorrect and writing suggestions are off: some browsers send text to a server to check it, and Morse text doesn't need correcting. The note lists every character that has a code.

**Lines 52-80: the warning, the emergency signals, the decoder, the reference, the sound player and the flash panel**

```html
<p class="note">Flash warning: the whole screen turns white and black. It flashes at most 3 times a second, ...</p>
...
<audio id="audio" preload="none"></audio>
<div id="flash" hidden></div>
```

The warning is next to the button, so it is read before flashing starts. The `<audio>` element is the browser's ordinary sound player; the page never uses the Web Audio programming interface, which iPhone Lockdown Mode turns off. The flash panel is hidden until used; its style (lines 24-25) makes it cover the whole window, black, or white with the class `on`.

## 4. Settings

**Lines 87-92: the numbers that set the limits**

```js
const MAX_CHARACTERS = 200;  // the most characters of text, also the text box's maxlength
const TONE_HZ = 600;         // the pitch of the sound
const SAMPLE_RATE = 8000;    // sound samples per second: plenty for a 600 Hz tone
const RAMP_MS = 5;           // each beep fades in and out over this time, so it doesn't click
const FLASH_MAX_WPM = 7;     // 7 words per minute: the shortest flash cycle is 343 ms, under 3 flashes a second
const LEAD_IN_MS = 1000;     // the screen stays black this long before the first flash
```

The tests read these lines, and check that the README states the same numbers.

- A sound file holds the loudness of the sound sampled many times a second. To describe a tone, there must be more than two samples per wave (the Nyquist rule), so 8000 samples a second can describe tones up to 4000 Hz: plenty for 600 Hz, and small.
- The flash limit: the fastest flashing is a run of dots, 1 unit white and 1 unit black. The Web Content Accessibility Guidelines ([WCAG 2.3.1, Three Flashes or Below Threshold](https://www.w3.org/WAI/WCAG22/Understanding/three-flashes-or-below-threshold.html)) allow no more than 3 flashes in any one second. So 2 units must be at least 1000 ÷ 3 = 333 ms, a unit at least 167 ms, and the speed at most 1200 ÷ 167 = 7.2 words per minute. 7 gives 171 ms per unit and 343 ms per flash.

## 5. The code table

**Lines 95-108: every character, and its dots and dashes**

```js
// The code for each character, from Recommendation ITU-R M.1677-1, section 1.1.
// '.' is a dot, '_' is a dash.
const CODE = {
  A: '._', B: '_...', C: '_._.', D: '_..', E: '.', '\u00c9': '.._..', F: '.._.', G: '__.', H: '....',
...
  '\u00d7': '_.._', '@': '.__._.',
};
// Phone keyboards type curly quotes; they are sent as the straight ones.
const SAME_AS = { '\u2018': "'", '\u2019': "'", '\u201c': '"', '\u201d': '"' };
```

`\u00c9` is É and `\u00d7` is ×, written as codes so the file stays plain ASCII. To verify the table, compare it with section 1.1 of the ITU document, or run `npm test`, which compares it with `tests/itu-m1677-1.json` (typed separately, with `-` for a dash).

## 6. From text to code

**Lines 125-145: `encode` splits the text into words, and each word into letters' codes**

```js
function encode(input) {
  const words = [];
  const skipped = new Set();
  const codeOf = character => {
    const symbols = CODE[SAME_AS[character] || character];
    if (!symbols) skipped.add(character);
    return symbols || '';
  };
  for (const part of input.toUpperCase().split(/\s+/)) {
    const letters = [];
    // Each piece is a group in angle brackets, or one whole character (emoji included, thanks to the u flag).
    for (const piece of part.match(/<[^<>]+>|[\s\S]/gu) || []) {
      const symbols = piece.length > 2 && piece.startsWith('<')
        ? [...piece.slice(1, -1)].map(codeOf).join('')
        : codeOf(piece);
      if (symbols) letters.push(symbols);
    }
    if (letters.length) words.push(letters);
  }
  return { words, skipped: [...skipped] };
}
```

`toUpperCase()` turns `é` into `É` too. `split(/\s+/)` splits at any run of spaces, tabs or line breaks, so several spaces count as one word gap. Each word is then cut into pieces by `match`: either a group in angle brackets, such as `<SOS>`, or a single character (the `u` flag keeps emoji whole). A group's letters are joined with no gap at all, so `<SOS>` becomes the one signal `...___...`, as the distress signal is sent; radio operators write such run-together signals with angle brackets or a line over the letters. A `<` with no matching `>` is just a character with no code. A character with no code goes in `skipped` (a `Set`, so each is listed once), and a word with no codes at all is dropped, so it doesn't leave a double gap.

**Lines 147-152: `shown`, for naming characters in a message**

```js
// A character as it can be shown in a message: invisible ones (spaces of other kinds, joiners,
// control characters, accents on their own) as their Unicode number, such as U+200B.
function shown(character) {
  return /^[\p{C}\p{M}\p{Z}]$/u.test(character)
    ? 'U+' + character.codePointAt(0).toString(16).toUpperCase().padStart(4, '0') : character;
}
```

Some characters can't be seen: a zero-width space (U+200B), a soft hyphen (U+00AD), the marker that asks for an emoji's colour form (U+FE0F). Listed as they are, they would show as blanks. `\p{C}`, `\p{M}` and `\p{Z}` are Unicode's categories of control and format characters, marks such as accents, and separators; any character in them is named by its number in Unicode, as written in the [Unicode Standard](https://www.unicode.org/charts/).

**Lines 155-157: `codeText` writes the code as text**

```js
function codeText(words) {
  return words.map(letters => letters.join(' ')).join(' / ');
}
```

**Lines 161-174: `timeline` turns the code into timed steps**

```js
function timeline(words) {
  const steps = [];
  words.forEach((letters, w) => {
    if (w > 0) steps.push([false, 7]);
    letters.forEach((symbols, l) => {
      if (l > 0) steps.push([false, 3]);
      [...symbols].forEach((symbol, s) => {
        if (s > 0) steps.push([false, 1]);
        steps.push([true, symbol === '.' ? 1 : 3]);
      });
    });
  });
  return steps;
}
```

Each step is `[on, units]`. For "SO": `[true,1] [false,1] [true,1] [false,1] [true,1] [false,3] [true,3] [false,1] [true,3] [false,1] [true,3]`. A gap goes *before* every word, letter and signal except the first, so there are no gaps at the start or end. The sound and the flashing both use this one list, so they can't disagree.

## 7. Sound

**Lines 184-211: `wav` builds a WAV sound file in memory**

```js
function wav(steps, unit) {
  const perUnit = SAMPLE_RATE * unit / 1000;
  const units = steps.reduce((sum, [, n]) => sum + n, 2);
  const total = Math.round(units * perUnit);
  const bytes = new DataView(new ArrayBuffer(44 + total * 2));
...
  ascii(36, 'data'); bytes.setUint32(40, total * 2, true);
  const ramp = SAMPLE_RATE * RAMP_MS / 1000;
  let at = 1; // in units
  for (const [on, n] of steps) {
    const start = Math.round(at * perUnit);
    const end = Math.round((at + n) * perUnit);
    if (on) {
      for (let i = start; i < end; i++) {
        const edge = Math.min(i - start, end - 1 - i); // samples to the nearer end of the beep
        const fade = edge < ramp ? (1 - Math.cos(Math.PI * edge / ramp)) / 2 : 1;
        bytes.setInt16(44 + i * 2, Math.round(16000 * fade * Math.sin(2 * Math.PI * TONE_HZ * (i - start) / SAMPLE_RATE)), true);
      }
    }
    at += n;
  }
  return new Blob([bytes], { type: 'audio/wav' });
}
```

A WAV file is a 44-byte header followed by the samples. The header (lines 190-195) says: "RIFF" and the file's size, "WAVE", a "fmt " section (format 1 = plain samples, 1 channel, 8000 samples a second, 2 bytes per sample, 16 bits), and a "data" section with its size. This follows Microsoft's [WAVE format](https://learn.microsoft.com/en-us/windows/win32/multimedia/waveformatex); numbers are stored lowest byte first (`true`).

The file starts and ends with one unit of silence (the `2` in `units`, and `at = 1`), so the first beep isn't cut by a slow-starting speaker. Every sample of silence is 0, because a new buffer is all zeros. For each beep, each sample is a sine wave at 600 Hz, at 16000 out of the 32767 a 16-bit sample allows (about half volume, never clipped). Starting a tone at full loudness makes a click, so the first and last 5 ms rise and fall along half a cosine curve. Start and end samples are rounded from units, so rounding never adds up along a long message.

Why a whole file, and not beeps started one by one: the browser plays a file at an exact, steady rate, so every gap is exact. Starting separate sounds on time is unreliable, especially on iPhones (see `DECISIONS.md`, D2).

**Lines 234-250: Play sound**

```js
playButton.addEventListener('click', () => {
  if (soundUrl) { stopSound(); return; }
  const words = update();
  if (!words.length) { message.textContent = 'Type some text first'; return; }
  stopFlash();
  // To repeat, the file ends with 5 more units of silence: with the unit at each end, 7 units, a word gap.
  const steps = repeat.checked ? timeline(words).concat([[false, 5]]) : timeline(words);
  soundUrl = URL.createObjectURL(wav(steps, unitMs(Number(speed.value))));
  audio.src = soundUrl;
  audio.loop = repeat.checked;
  playButton.textContent = 'Stop sound';
  audio.play().catch(error => {
    stopSound();
    message.textContent = 'This browser would not play the sound (' + error.name + '). This is expected in iPhone Lockdown Mode.';
  });
});
audio.addEventListener('ended', stopSound);
```

`URL.createObjectURL` gives the in-memory file a `blob:` address that only this page can use, which the policy's `media-src blob:` allows. `stopSound` (lines 227-233) stops the player and releases the memory with `URL.revokeObjectURL`. If the browser refuses to play (Lockdown Mode refuses WAV), the error's name is shown and the page goes back to its ready state.

With **Repeat** ticked, the player's `loop` setting plays the file again and again until Stop sound is pressed. The file then ends with 5 extra units of silence: with the one unit at each end, that makes 7 units between passes, the gap between words.

## 8. Flashing

**Lines 274-288: Flash screen**

```js
flashButton.addEventListener('click', () => {
  const words = update();
  if (!words.length) { message.textContent = 'Type some text first'; return; }
  stopSound();
  const unit = unitMs(Math.min(Number(speed.value), FLASH_MAX_WPM));
  let end = LEAD_IN_MS;
  flashSteps = [[end, false]];
  for (const [on, n] of timeline(words)) flashSteps.push([end += n * unit, on]);
  // Repeating: a 7-unit word gap, then the message again. Otherwise, a second of black, then stop.
  flashSteps.push([end += repeat.checked ? 7 * unit : LEAD_IN_MS, false]);
  flashCycle = repeat.checked ? end - LEAD_IN_MS : 0;
  flash.hidden = false;
  flashStart = performance.now();
  frameRequest = requestAnimationFrame(flashFrame);
});
```

The speed is capped at `FLASH_MAX_WPM` here, the one place the flash speed is set. The steps become a list of end times in milliseconds, with one second of black first, so the eye has time to find the screen. Without Repeat, one more second of black ends it. With Repeat, a 7-unit gap ends each pass, and `flashCycle` holds the length of one pass.

**Lines 265-273: `flashFrame`, once per frame the screen draws**

```js
function flashFrame(now) {
  if (!flashSteps) return;
  let t = now - flashStart;
  if (flashCycle && t >= LEAD_IN_MS) t = LEAD_IN_MS + (t - LEAD_IN_MS) % flashCycle;
  const step = flashSteps.find(([end]) => t < end);
  if (!step) { stopFlash(); return; }
  flash.classList.toggle('on', step[1]);
  frameRequest = requestAnimationFrame(flashFrame);
}
```

`requestAnimationFrame` calls a function just before the screen next draws (usually 60 times a second, so within about 17 ms). Each time, the step is looked up by the time since the start, so a late frame never pushes the rest of the message back. When repeating, the time after the lead-in is taken modulo one pass (`%`, the remainder), so the passes follow each other exactly, and the gap between them is a full word gap: the limit of 3 flashes a second holds across the join too. Tapping the panel, pressing any key, starting the sound, or switching away all call `stopFlash` (lines 289-293). Switching away does not stop the sound, so a repeating signal keeps sounding with the screen locked.

**Emergency signals.** Each button in the Emergency signals list (lines 53-60) carries its message in a `data-text` attribute. A click puts that text in the Text box, updates the code, and scrolls the Play and Flash buttons into view (lines 299-306). The messages are standard ones: `<SOS>` is the distress signal, sent as one signal `...___...`, and `XXX` and `TTT` are the urgency and safety signals, each sent as three letters (see [SOS on Wikipedia](https://en.wikipedia.org/wiki/SOS) and the [EU's Standardised European Rules of the Air, Appendix 1](https://regulatorylibrary.caa.co.uk/923-2012/Content/Regs/03800_1._DISTRESS_AND_URGENCY_SIGNALS.htm)). The others are plain words.

## 9. The reference at the bottom

**Lines 68-78: the headings and the empty places the script fills**

```html
<h2>How to send</h2>
<p>Morse code is counted in units, the length of one dot ("dit"). A dash ("dah") is 3 units. ... At <span id="refWpm"></span> words per minute, 1 unit is <span id="unitMs"></span> ms.</p>
...
<ul id="toCode" class="pairs"></ul>
...
<ul id="toText" class="pairs"></ul>
...
<svg id="tree" role="img" aria-label="Decoding tree for letters and digits"></svg>
```

The sending instructions are plain text, and `update()` keeps the speed and the unit length in them current. The two lists and the tree are made by the script from `CODE`, so they can never disagree with the code the page sends.

**Lines 318-327: the two tables**

```js
// Letters, then digits 1 to 0, then signs. (Object.entries would put the digits first.)
const entries = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ\u00c91234567890', ...Object.keys(CODE).filter(c => !/^[A-Z\d\u00c9]$/.test(c))]
  .map(character => [character, CODE[character]]);
listPairs(document.getElementById('toCode'), entries);
// Morse to text: codes sorted by length, then dots before dashes ('.' sorts before '_').
// X and the multiplication sign share a code, so a code can name two characters.
const byCode = new Map();
for (const [character, symbols] of entries) byCode.set(symbols, (byCode.get(symbols) || []).concat(character));
const codes = [...byCode.keys()].sort((a, b) => a.length - b.length || (a < b ? -1 : 1));
listPairs(document.getElementById('toText'), codes.map(symbols => [symbols.padEnd(7), byCode.get(symbols).join(' ')]));
```

JavaScript lists keys that look like whole numbers before all others, so the order is spelled out. `listPairs` (lines 311-317) makes one list item per pair, with `textContent`, padded with spaces so the columns line up in a monospace font. The CSS `columns: 8rem` (line 28) flows the list into as many columns as fit the screen, and `letter-spacing: 0.25em` puts a gap after every character, so that dashes (`_`), which fill the whole width of their place in a monospace font, don't run together into one line. Sorting codes by length, then with `.` before `_`, puts them in the order of the tree read from top to bottom, level by level: E, T, then I, A, N, M, and so on.

**Lines 334-344: placing the tree's nodes**

```js
const named = new Map(entries.slice(0, 37).map(([c, s]) => [s, c])); // the 27 letters and 10 digits
const used = new Set(['']);                           // every code that starts a letter's code
for (const symbols of named.keys()) for (let i = 1; i <= symbols.length; i++) used.add(symbols.slice(0, i));
const place = new Map();                              // code -> [x, y]
let rows = 0;
(function layout(prefix) {
  if (!used.has(prefix)) return;
  layout(prefix + '.');
  place.set(prefix, [10 + prefix.length * COLUMN, TOP + ROW / 2 + ROW * rows++]);
  layout(prefix + '_');
})('');
```

The tree is a binary tree: from each node, a dot leads to one child and a dash to the other. A node's column is the number of symbols in its code. Its row comes from visiting the tree in order: first everything reached by a dot (drawn above), then the node itself, then everything reached by a dash (drawn below). So every node has a row of its own and sits between its two branches. Nodes that are only a step on the way (such as `.._._`, on the way to nothing among letters and digits) are not drawn; nodes like `..__` that lead somewhere but name nothing are drawn as small rings without a label. `TOP` leaves room above the tree for the legend.

**Lines 351-368: marking each branch, and the legend**

```js
// A dot or a dash, drawn as a filled round dot or a short bar, centred on (x, y).
function mark(symbol, x, y, attributes = {}) {
  if (symbol === '.') draw('circle', { class: 'dot', cx: x, cy: y, r: 3, ...attributes });
  else draw('rect', { class: 'dash', x: x - 6, y: y - 1.5, width: 12, height: 3, ...attributes });
}
...
mark('.', 16, 14);
draw('text', { x: 28, y: 14 }, 'dot: branch up');
mark('_', 16, 36);
draw('text', { x: 28, y: 36 }, 'dash: branch down');
```

Each branch is a line from a node to its parent, with its symbol drawn in the middle: a filled round dot for a dot, a bar four times as long as it is thick for a dash. The legend at the top left shows both, so the tree can be read on its own. Nodes are drawn as hollow rings, so they can't be mistaken for dots. Everything is an SVG element made with `createElementNS` (`draw`, lines 345-350), and named with `textContent`. The signs are left out of the tree to keep it narrow enough for a phone; they are in the tables.

## 10. Decoding

**Lines 380-402: `decode`, dots and dashes back into text**

```js
// Signals sent as one, which are not in the table: SOS ('...___...').
const SIGNALS = new Map([[encode('<SOS>').words[0][0], '<SOS>']]);
const SAME_SYMBOLS = { '-': '_', '\u2026': '...', '\u2014': '__', '\u2013': '_' };
...
function decode(input) {
  const unknown = new Set(); // codes with no character
  const wrong = new Set();   // characters that are not dots, dashes, spaces or /
  const symbols = [...input].map(c => SAME_SYMBOLS[c] || c).join('');
  const words = [];
  for (const word of symbols.split(/\s*[\/\n]\s*/)) {
    const letters = word.trim().split(/\s+/).filter(Boolean).map(letter => {
      for (const c of letter.replace(/[._]/g, '')) wrong.add(c);
      if (/[^._]/.test(letter)) return '?';
      const characters = byCode.get(letter) || (SIGNALS.has(letter) ? [SIGNALS.get(letter)] : null);
      if (!characters) unknown.add(letter);
      return characters ? characters[0] : '?';
    });
    if (letters.length) words.push(letters.join(''));
  }
  return { text: words.join(' '), unknown: [...unknown], wrong: [...wrong] };
}
```

This is the encoder run backwards, in three steps:

1. **Tidy the symbols.** `-` becomes `_`, so either dash works. iPhones change punctuation as it is typed ("smart punctuation"): three dots become one ellipsis character (U+2026) and two hyphens a long dash (U+2014), so those are turned back. A medium dash (U+2013) counts as one dash.
2. **Split.** A `/` or a new line, with any spaces around it, ends a word; spaces inside a word separate letters. Empty words (from `//` or blank lines) are dropped.
3. **Look up each letter** in `byCode`, the Morse to text table made for the reference (section 9). A letter with anything but dots and dashes in it becomes `?`, and the odd characters are collected; a pattern with no character, such as eight dots (the ITU's "error" signal), also becomes `?`. `_.._` names both X and ×, and `characters[0]` is X, as letters come first in the table. `...___...` is not in the table: it is SOS sent as one signal, so `SIGNALS` turns it into `<SOS>`, the way the encoder writes it.

`updateDecoded` (lines 403-411) shows the text with `textContent` and names what became `?`, using `shown` for invisible characters. The page never runs or shows the typed text as HTML: `<b>` is just three characters that aren't dots or dashes.

## 11. How to verify it yourself

- **By ear or eye:** type `PARIS` at 12 words per minute. A unit is 100 ms, PARIS is 43 units without its final word gap, so the sound lasts 4.3 s plus 0.2 s of silence.
- **The tests:** `npm test` checks the table and the safety rules; `npm run test:browser` decodes the sound file and the flashes back into dots and dashes in three browser engines, checks every timing, checks the tables and the tree against the ITU table, and decodes 300 random messages back to their text (see `tests/browser.test.mjs`).
- **The file:** in a browser's developer tools, the WAV file can be saved from the `blob:` address and opened in any sound editor, where the beeps and gaps can be measured.

## 12. How to change it

- **Pitch, flash lead-in or length limit:** change the setting on lines 87-92. For the length, also change `maxlength` and the note on lines 40-41.
- **Use `-` for a dash:** change the `_` in the table (lines 98-105). The tests compare with `-` after turning `_` into `-`, so update `page.test.mjs` and `browser.test.mjs` too.
- **Add a character:** add it to `CODE` and to the note on line 41, and to `tests/itu-m1677-1.json` if it is in the standard. Characters outside the standard should be recorded as a decision.
- After any change: `node tests/page-check.mjs index.html --fix-fingerprints`, then update this file's line numbers, then `npm test` and `npm run test:browser`.
