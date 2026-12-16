# Notes for Claude

This project follows https://github.com/wzhang40/workbench/blob/main/PRINCIPLES.md (the `safe-dev-principles` skill). In order of priority: safety, the core function, simplicity, portability. MIT licence. Discuss proposed directions briefly before building, and record decisions in DECISIONS.md and lessons in LESSONS.md.

## This project

- **What it is:** a one-file web page that turns text into International Morse code (ITU-R M.1677-1) as dots and dashes, a sound, and full-screen flashes, and decodes typed dots and dashes back into text. Live at https://wzhang40.github.io/morse-code/
- **Files:**
  - `index.html`: the whole tool
  - `TUTORIAL.md`: how it works, with excerpts by line number
  - `tests/itu-m1677-1.json`: the ITU table, typed separately, with `-` for a dash
  - `tests/page.test.mjs`: safety rules, the table, README limits and tutorial excerpts (Node only)
  - `tests/browser.test.mjs`: code, decoded sound, decoded flashes and safety in real browsers (Playwright)
  - `tests/page-check.mjs`: copied from workbench/tools/page-check at commit 062ded3 (14 December 2026)
- **Where to test:** on this project's own test computer and on GitHub's (read results through GitHub's REST API). Don't use the person's own computers or browsers. Locally, `CHROMIUM_PATH=$(which google-chrome) ENGINES=chromium npm run test:browser` if Playwright's browsers can't be downloaded.
- **Before every commit:** `npm test` passes, and `npm run test:browser` passes in every engine available. After editing the script or style block, run `node tests/page-check.mjs index.html --fix-fingerprints`. After any edit to `index.html`, update TUTORIAL.md's line numbers and excerpts.
- **Must stay true:**
  - The table is exactly ITU-R M.1677-1 section 1.1, and nothing else unless recorded in DECISIONS.md.
  - Flashing never exceeds 3 flashes in any one second (WCAG 2.3.1), also when repeating; it starts only on the button, with the warning beside it, and any tap or key stops it.
  - `<SOS>` is sent as one signal, `...___...`, with no gaps between the letters.
  - No Web Audio: sound is one WAV file played by `<audio>`, allowed only by `media-src blob:`.
  - The reference tables, the decoding tree and the decoder are made from `CODE`, never written by hand.
  - The page loads nothing, sends nothing, saves nothing, and never turns text into HTML.
  - The README's limits and "What has been checked" table match the code and what has actually been run.
