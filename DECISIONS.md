# Decisions

Major decisions in this project, newest last. Small, obvious choices don't need an entry. Principles: https://github.com/wzhang40/workbench/blob/main/PRINCIPLES.md

## D1. The ITU table only, written with `.` and `_` (15 December 2026)

- **Context:** Several Morse tables are in use. The request asked for output "as . and _".
- **Options:** (a) the international standard, ITU-R M.1677-1; (b) add common extras from American practice (`! & ; _ $`); (c) American Morse, a different code.
- **Decision:** (a), all 51 characters of section 1.1, and nothing else. Curly quotes are sent as straight quotes, as iPhones type curly ones by default. Other characters are left out and named on screen. Dashes are written `_`, as asked; `-` would be the usual choice elsewhere, and is a one-line change (TUTORIAL section 10). Letters are separated by a space and words by ` / `.
- **Trade-offs:** No `!` or `&`, which some operators use. Easy to add later, and then recorded here.

## D2. Sound as one WAV file played by `<audio>`, not Web Audio (15 December 2026)

- **Context:** The principles rule out Web Audio (iPhone Lockdown Mode turns it off). Morse needs exact timing. grid-piano found that iPhone Lockdown Mode plays only AAC and MP3, and that starting sounds one by one on an iPhone takes 0.29 to 1.07 s.
- **Options:** (a) one WAV file for the whole message, made in memory and played once; (b) short beeps started one by one; (c) one MP3 file, which needs an MP3 encoder (a large dependency, or a hand-written one) or pre-encoded MP3 pieces whose length would fix the unit to multiples of 24 ms; (d) Web Audio.
- **Decision:** (a). The browser plays a file at a steady rate, so timing is exact, and it is about 40 lines of code with no dependency. It needs `media-src blob:` in the policy.
- **Trade-offs:** Sound doesn't play in iPhone Lockdown Mode; the page says so, and the dots and dashes and flashing still work. This relaxes the Lockdown rule for one feature. Revisit with (c) if Lockdown sound is wanted. Memory: up to 16.9 MB for the longest message.

## D3. Flashing capped at 7 words per minute (15 December 2026)

- **Context:** Full-screen white and black flashing can trigger seizures. WCAG 2.3.1 allows no more than 3 flashes in any one second. A run of dots flashes once per 2 units.
- **Options:** (a) cap the flash speed so 2 units ≥ 333 ms, which is 7 words per minute; (b) flash at any speed with a warning; (c) lower the contrast so it doesn't count as a flash, which would make it hard to see.
- **Decision:** (a), with the warning beside the button, one second of black first, and stop on any tap or key.
- **Trade-offs:** Flashing is slower than the sound at most speeds. Signalling by light at sea is slow anyway.

## D4. Length limit of 200 characters, speeds 5 to 30 words per minute (15 December 2026)

- **Context:** The sound file grows with the message and with slowness.
- **Decision:** 200 characters, the speed slider from 5 to 30 words per minute (15 by default). The worst case (200 zeros at 5 words per minute) is 17.6 minutes, 16.9 MB, made in about 0.25 s.
- **Trade-offs:** Longer texts must be split. Faster than 30 words per minute is for experts, and can be added by changing one number.

## D5. Tests in three browser engines, checked against independent decoders (15 December 2026)

- **Context:** The table, the sound and the flashes must be checked by something other than the page's own code.
- **Decision:** `tests/itu-m1677-1.json` is the table typed separately and compared with the ITU document. The browser tests decode the WAV file and the recorded flashes back into dots and dashes and compare them with a second encoder written in the test. Playwright 1.63.0 drives Chromium, Firefox and WebKit, locally and on GitHub. Same structure as fullscreen-text, so the projects stay alike.
- **Trade-offs:** Playwright is a development-only dependency, pinned with integrity hashes. The browser downloads it needs were blocked on this project's test computer, so the local runs use an installed Chrome for Testing (`CHROMIUM_PATH`); Firefox and WebKit run on GitHub.

## D6. A reference section, made from the code table (16 December 2026)

- **Context:** Z asked for brief sending instructions, a table from text to Morse, one from Morse to text, and a decoding tree, at the end of the page.
- **Options:** (a) write the tables and tree by hand in the HTML; (b) make them in the script from `CODE`; (c) a picture of the tree.
- **Decision:** (b). The tables are lists made with `textContent`; the tree is drawn as SVG elements with `createElementNS`, left to right (one column per symbol, dot up, dash down), which fits a phone screen. The tree shows the 27 letters and 10 digits; the signs are in the tables, as they would make it twice as tall. Nothing is fetched, and the policy needs no change.
- **Trade-offs:** About 55 more lines of script. Without JavaScript the reference is empty, but so is the rest of the page.

## D7. A text decoder on the same page (16 December 2026)

- **Context:** Z asked for a text decoder. Options discussed: on the same page or a separate one; typed dots and dashes, a tap key, or listening through the microphone or camera.
- **Options:** (a) typed dots and dashes on the same page, read with the same table; (b) a separate page; (c) a tap key that times presses; (d) microphone or camera, which need permissions and signal processing.
- **Decision:** (a), as offered in the project chat. It reuses the table and the Morse to text list, needs no new permission or policy change, and matches the encoder's own output (`.`, `_`, ` `, ` / `), also accepting `-`, new lines and iPhone smart punctuation. Unknown patterns and other characters become `?` and are named. At most 1500 characters, enough for the longest encoder output of ordinary text. (c) and (d) are not wanted yet.
- **Trade-offs:** About 35 more lines of script. Decoding sound or light is still to be done by ear and eye.

## D8. Readable dashes and a marked tree (16 December 2026)

- **Context:** Z found that dashes (`_`) run together in the tables, so they are hard to count, and that the tree needs its own key.
- **Options:** for the tables, (a) letter spacing, (b) a different dash character such as `−`, (c) a space between symbols in the text; for the tree, (d) a mark on each branch and a legend, (e) dotted and dashed lines.
- **Decision:** (a), `letter-spacing: 0.25em` on the tables and on the encoder's output: it changes only how the code looks, so `_` stays as asked and copied text is unchanged. (d), a filled round dot or a bar in the middle of each branch, nodes drawn as hollow rings so they don't look like dots, and a legend at the top left.
- **Trade-offs:** The tables are wider: two columns on a phone instead of three.

## D9. Emergency signals and Repeat (16 December 2026)

- **Context:** Z asked for SOS and other emergency messages, and a loop, so no separate SOS app is needed.
- **Options:** for SOS, (a) send it as the letters S O S with letter gaps, as plain text would; (b) as one signal `...___...`, the standard form, written `<SOS>` with the radio operators' angle-bracket notation for run-together signals. For looping sound, (c) start the file again in code; (d) the player's own `loop`. When the page is hidden, (e) stop everything, as before; (f) stop only the flashing.
- **Decision:** (b), with `<...>` working for any letters, and the decoder reading `...___...` back as `<SOS>`. The list has the three standard signals (SOS distress, XXX urgency, TTT safety) and five plain-word messages. (d), with silence at the end of the file making a 7-unit gap between passes; flashing repeats the same way, so its limit of 3 flashes a second holds. (f): a repeating distress sound is most useful when it goes on with the screen locked; flashing can't be seen then anyway.
- **Trade-offs:** No screen wake lock (it would be a new permission); the README tells people to lengthen auto-lock. Sound that goes on when the page is hidden must be stopped by the button or the media controls. Revisit the wake lock if flashing a long signal turns out to need it.
