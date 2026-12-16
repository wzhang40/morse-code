# Security

Morse Code turns typed text into dots and dashes, a sound and screen flashes, and typed dots and dashes back into text, and does nothing else with either.

## What it protects against

- **Typed or pasted text running as code.** Text is only read with `.value` and written with `.textContent`, never as HTML. Each character is looked up in a fixed table, and only the table's own dots and dashes reach the sound and the flashes. The decoder works the same way: each typed pattern is looked up in the same table, and only the table's own characters, or `?`, are shown. As a second lock, the Content Security Policy (line 5 of `index.html`) lets only the page's own script and styles run, matched by SHA-256 fingerprint, and `require-trusted-types-for 'script'` makes Chrome and Edge refuse to turn text into HTML. The browser tests type HTML-looking text and check that nothing runs or loads.
- **Text leaving the device.** `default-src 'none'` blocks every request, `form-action 'none'` blocks form submission, and the page has no links. The one extra permission, `media-src blob:`, lets the sound player play only a file the page made in its own memory. Spell-check, autocomplete, autocorrect and writing suggestions are off, because some browsers send text to a server to check it. The browser tests check that the only request is for the page itself.
- **Text left behind.** Nothing is saved: no storage, no cookies, no downloads, no clipboard. Text is not put in the address bar. The sound file lives in memory only while it plays, and is released when it ends or is stopped.
- **Seizures from flashing.** Flash screen never flashes more than 3 times in any one second (WCAG 2.3.1), whatever speed is chosen; the cap is in one place in the code and the tests check it with a fake clock. Flashing starts only when the button is pressed, a warning sits next to the button, there is one second of black first, and a tap, any key, or switching away stops it, also when repeating; the gap between repeats keeps within the limit. It uses white and black, not saturated red.
- **Freezing the device or using up memory.** The decoder takes at most 1500 characters and does one table lookup per letter. The 200-character limit caps the sound file at 17.6 minutes and 16.9 MB; the tests check it is made in under 5 seconds (about 0.25 s on the test computer).
- **Unwanted permissions.** No Web Audio, microphone, camera, torch, screen lock, storage or clipboard. `npm test` checks the script for them.
- **Changed dependencies.** The page has none. The test tool (Playwright) is pinned to an exact version with an integrity hash in `package-lock.json`, and the GitHub workflow pins its actions to commit SHAs, with read-only permissions.

## What it can't protect against

- **An emergency.** The emergency signals help only if someone sees or hears them and reads Morse code. Call the emergency services or use a distress beacon if you can.
- **Sound left playing.** A repeating sound goes on when the screen locks, on purpose. It stops with Stop sound, the device's media controls, or closing the page.

- **Anyone who can see or hear the device.** Sending the message is the point.
- **People sensitive to any flashing.** Even flashing within the WCAG limit can bother some people. The warning says so; the dots and dashes and the sound don't flash.
- **The device's keyboard.** On phones, the on-screen keyboard (especially a third-party one) may learn from or send what you type.
- **The browser and everything with power over it:** extensions, screen recorders, a compromised computer.
- **A changed copy.** Someone could host a modified `index.html`. Compare the file with the one in this repository.
- **Framing.** A web page can't forbid other sites from showing it inside a frame without a server header (`frame-ancestors`), which GitHub Pages doesn't send. A framing site could only make the page beep or flash with text it typed itself.

## Reporting a problem

Please report security problems privately. On GitHub, open this repository's **Security** tab and choose **Report a vulnerability**. If that option isn't there, open an issue asking for a private contact, and leave out the details of the problem.
