# Morse Code

Type text, and see it in International Morse code as dots and dashes, hear it as beeps, or watch it as the whole screen flashing white and black. Or type dots and dashes, and read them as text. One HTML file that works offline.

Live: https://wzhang40.github.io/morse-code/ (or download `index.html` and open it in a browser).

- **One file, no dependencies.** Plain HTML, CSS and JavaScript, with the device's own fonts.
- **Private and safe by design.** A Content Security Policy lets only the page's own script and styles run, matched by SHA-256 fingerprint, and allows sound only from the page's own memory (`blob:`). The page loads nothing from other sites, sends nothing anywhere, saves nothing, and never turns text into HTML.
- **The standard code.** The table is the one in [Recommendation ITU-R M.1677-1](https://www.itu.int/rec/R-REC-M.1677-1-200910-I/en) (International Morse code), with its timing: a dash is 3 dots, and the gaps are 1 dot inside a letter, 3 between letters and 7 between words.

## How to use it

Type in the Text box. The code appears below it as you type: `.` for a dot, `_` for a dash, a space between letters and ` / ` between words. Choose a speed, then press **Play sound** or **Flash screen**. Press the same button again (it now says **Stop sound**) to stop the sound; tap the screen or press any key to stop the flashing.

**Decode.** Type dots and dashes in the Decode box, and the text appears below it as you type. A dot is `.`; a dash is `_` or `-`. Put a space between letters, and `/` or a new line between words, as the encoder writes them. Extra spaces don't matter.

**Reference.** Below the buttons are brief sending instructions (the timing of dots, dashes and gaps, with the length of one unit at the chosen speed), a table from text to Morse, a table from Morse to text (sorted by length, dots first), and a decoding tree for letters and digits: start at the left, go up for a dot and down for a dash. Every branch of the tree is marked with its symbol (a round dot or a bar), with a legend at its top left. In the tables and the code, dots and dashes are spaced apart so that dashes don't run together. All of it is made from the same table the page sends with.

**Flash warning.** Flash screen turns the whole screen white and black. It flashes at most 3 times a second, the limit in the Web Content Accessibility Guidelines (WCAG 2.3.1) for flashing that can trigger seizures, so it plays no faster than 7 words per minute whatever speed is chosen. If flashing lights affect you, use the sound or the dots and dashes instead.

## Limits

Each limit is shown on the page, and enforced.

- **Characters.** Letters A to Z (either case), digits 0 to 9, `. , : ? ' - / ( ) " = + @`, and `é` and `×` (the multiplication sign, sent as X), which are all the characters in the ITU table. Curly quotes, as phone keyboards type them, are sent as straight ones. Anything else is left out, and the page says so: "No Morse code for: # (left out)". The ITU's procedure signals (such as "understood" and "error") are not characters, so they are not included.
- **Length.** At most 200 characters; the browser stops typing and pasting beyond that. The counter shows how many are used.
- **Speed.** 5 to 30 words per minute, by the standard word PARIS (50 units), so one unit is 1200 ÷ speed milliseconds: 80 ms at 15 words per minute. No extra spacing between letters (the "Farnsworth" method) is offered.
- **Sound.** A 600 Hz tone, each beep faded in and out over 5 ms so it doesn't click. The whole message is made into one WAV file in memory and played by the browser; the longest message (200 zeros at 5 words per minute) lasts 17.6 minutes and takes 16.9 MB of memory while it plays. The volume is the device's.
- **Flashing.** At most 3 times a second, so at most 7 words per minute (see the warning above), after one second of black. The phone's own torch can't be used from a web page without asking for the camera, so the page doesn't.
- **Decoding.** At most 1500 characters of dots and dashes; the browser stops typing and pasting beyond that. A pattern with no character becomes `?`, and the page names it: "No character for: ........ (shown as ?)". Anything other than dots, dashes, spaces, `/` and new lines also becomes `?`: "Not dots or dashes: x (shown as ?)". `_.._` is decoded as X, not as the multiplication sign, which has the same code. Text comes out in capitals, as Morse code has no small letters. On an iPhone, typing `...` gives one ellipsis character and `--` a long dash; the page reads them back as three dots and two dashes. (Expected from how iPhones change punctuation; simulated in the tests, not tried on a device.)
- **Invisible characters.** Characters that can't be seen, such as a zero-width space, are named by their Unicode number in messages: "No Morse code for: U+200B (left out)".
- **Empty.** With no text to send, the buttons say "Type some text first".
- **iPhone Lockdown Mode** blocks WAV sound. The page then says "This browser would not play the sound (...)"; the dots and dashes and the flashing still work. (Lockdown Mode only allows AAC and MP3 sound: see [grid-piano's lessons](https://github.com/wzhang40/grid-piano/blob/main/LESSONS.md). Simulated in the tests, not tried on a device.)
- **Screen and switching away.** The page doesn't keep the screen awake. Switching to another tab or app stops the sound and the flashing.
- **Nothing is saved.** Reloading or closing the page clears the text, on purpose.

## What has been checked, and how

Every check here runs on computers anyone can use: this project's own test computer (Linux) and GitHub's, from the tests in `tests/` and the workflow in `.github/workflows/test.yml`. None was run on a personal device.

| Claim | How it is known |
| --- | --- |
| The table is the ITU-R M.1677-1 table | `npm test` compares it with `tests/itu-m1677-1.json`, typed separately and compared with the ITU document on 15 December 2026 (through a web page reader, character by character). A second, independent list (the `morse-talk` Python package) agreed except for `(`, where that package is wrong |
| The code shown for typed text is right, and unknown characters are named | Tested automatically in Chrome for Testing 158 on 15 December 2026: every character of the table, and 10 hand-picked texts (spaces, line breaks, curly quotes, Chinese, emoji, HTML-looking text) |
| The sound is the right code, timing and pitch | Tested automatically at 5, 15 and 30 words per minute: the WAV file is decoded beep by beep, back into dots and dashes, and compared with an independent encoder; every beep and gap is within 3% of its length in units, and the pitch is within 10 Hz of 600 |
| The flashes are the right code and timing, and never faster than 3 a second | Tested automatically at 5 and 30 words per minute with a fake clock: every change of the screen is recorded and decoded in the same way |
| The reference tables and the decoding tree match the ITU table | Tested automatically in Chrome for Testing 158 on 16 December 2026: both tables are read back from the page and compared with `tests/itu-m1677-1.json`, and every node of the tree is checked to sit one column right of its parent, above it for a dot and below for a dash, with the right mark (dot or bar) in the middle of its branch, and the legend shown. Six faults put in on purpose (tree branches swapped, dashes sorted first, one digit left out of the tree, every branch marked as a dot, marks not in the middle, no spacing in the tables) each made the test fail |
| Decoding is right | Tested automatically in Chrome for Testing 158 on 16 December 2026: every code in the ITU table decodes to its character, 12 hand-typed cases (both dashes, extra spaces, new lines, iPhone punctuation, unknown patterns, other characters, HTML-looking text), and 300 random texts encoded by the page decode back to the same text. Four faults put in on purpose (X decoded as the multiplication sign, a long dash read as one dash, new lines not ending words, invisible characters not named) each made the tests fail |
| Loads nothing and sends nothing, from a file or a web server | Tested automatically |
| When the browser refuses to play the sound, the page says so and the rest still works | Simulated automatically (playing made to fail). Not tried in Lockdown Mode on a device |
| The tests catch real faults | Five faults put in on purpose, and each made the tests fail: a 5-unit word gap, no flash speed limit, a wrong code for `(`, a 700 Hz tone, and no silence at the ends of the sound |
| The same in Firefox and Safari's engine | All the browser tests above passed on GitHub on 15 December 2026 in Chrome for Testing, Firefox 155 and WebKit 26.6 (Safari's engine); they run after each push, see [Actions](https://github.com/wzhang40/morse-code/actions) |
| The live page is the tested file | After each push to main, the GitHub workflow waits until https://wzhang40.github.io/morse-code/ is byte-for-byte the committed `index.html` |
| How it sounds and looks on real phones, and in Lockdown Mode | Not tried |

## Files

| Path | What it is |
| --- | --- |
| `index.html` | The whole tool |
| `TUTORIAL.md` | How it works, step by step, with excerpts of the code |
| `SECURITY.md` | What it protects against, and what it can't |
| `DECISIONS.md`, `LESSONS.md` | Why it is built this way, and what was learned |
| `tests/` | The tests (see below) and the ITU table they check against |

## How to edit it

Edit `index.html` in any text editor. After changing the script or the style block, update the fingerprints in the security policy, or the browser will refuse to run them:

```bash
node tests/page-check.mjs index.html --fix-fingerprints
```

Then update the line numbers and excerpts in TUTORIAL.md (the tests check them), and run the tests.

## How to test it

With Node.js 18 or later:

```bash
npm test                                   # safety rules, the ITU table, README and tutorial; no browser needed
npm install && npx playwright install      # once: the browser test tool, pinned to one version
npm run test:browser                       # in Chromium, Firefox and WebKit
ENGINES=chromium npm run test:browser      # one engine only
```

## Licence

MIT, copyright wzhang40. See `LICENSE`. The Morse code table is from Recommendation ITU-R M.1677-1 by the International Telecommunication Union.
