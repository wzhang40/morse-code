# Lessons

What building this taught, especially surprises and mistakes. Lessons marked **(general)** are also in https://github.com/wzhang40/workbench/blob/main/LESSONS.md.

## Standards and correctness

- **(general) A published package can be wrong about the standard.** The `morse-talk` Python package gives `(` the code for `)` (`-.--.-`). The ITU table has `-.--.` for `(`. Check a reference against the standard itself before trusting it.
- **(general) Decode the output instead of re-running the encoder.** The tests turn the WAV samples and the recorded flash times back into dots and dashes, so they check what a listener or viewer actually gets, not what the code meant to make.
- **(general) Five faults put in on purpose were all caught** (word gap, flash cap, one wrong code, pitch, end silence). Doing this before trusting the tests stays worth it.

## Platforms

- **(general) Safety limits can come from accessibility standards.** WCAG 2.3.1 (no more than 3 flashes a second) turns directly into a speed cap for anything that flashes the screen in a pattern: 2 units ≥ 333 ms.
- **(general) iPhones type curly quotes by default.** A page that looks characters up in a table should accept `’` and `“ ”` as `'` and `"`.

## Testing

- **(general) Playwright's fake clock also drives `requestAnimationFrame` and `performance.now()`.** A `MutationObserver` in the page recorded every change of the flash panel with its time, and `page.clock.runFor` ran a minute of flashing in moments.
- **(general) Don't pass large arrays to `Math.max(...array)`.** A 1.3-million-sample array overflowed the call stack in a test; use a loop or `every`.
- **(general) Copying a large file out of the page through `page.evaluate` can crash the page.** For a 17 MB sound file, read the header and the size only.
- **Firefox doesn't report the request for a `file:` page itself** to Playwright's `request` event, while Chromium does. Tests that list requests should allow for it.
- **The first CI run in Firefox couldn't play any sound** (GitHub's computers have no sound card), which showed a test that only checked the button's label, not that the sound started. The test now waits for the player to run or an error to show, and the workflow adds a silent virtual sound card, as grid-piano does.
- **Local Chrome for Testing sometimes crashed ("Target crashed") while a test started and stopped the sound,** about once in ten full runs on this project's test computer, which has no sound card; the same test passed on retry and on GitHub, which has a virtual sound card. A page can't crash a browser by playing sound, so it is noted here rather than worked around.

## Unicode

- **(general) Invisible characters need a visible name.** A zero-width space or a lone variation selector shows as a blank in an error message; name characters in Unicode's control, format, mark and separator categories (`/[\p{C}\p{M}\p{Z}]/u`) by their number, such as U+200B.
- **(general) iPhones change punctuation as you type:** `...` becomes one ellipsis character and `--` a long dash. Anything that reads typed dots and dashes must turn them back.
