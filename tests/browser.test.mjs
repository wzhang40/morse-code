// Checks the page in real browser engines, driven by Playwright.
// Run: npm install && npx playwright install && npm run test:browser
// Choose engines with ENGINES=chromium,firefox,webkit (default: all three).
// CHROMIUM_PATH=/path/to/chrome uses an installed Chrome instead of Playwright's own.
//
// The sound and the flashes are checked independently of the page's own code: the WAV file is
// decoded here, beep by beep, back into dots and dashes, and compared with the ITU table in
// tests/itu-m1677-1.json; the flashes are recorded with a fake clock and compared the same way.
import { describe, test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as playwright from "playwright";

const PAGE_PATH = fileURLToPath(new URL("../index.html", import.meta.url));
const SOURCE = readFileSync(PAGE_PATH, "utf8");
const ENGINES = (process.env.ENGINES || "chromium,firefox,webkit").split(",");
const FILE_URL = pathToFileURL(PAGE_PATH).href;
const ITU = JSON.parse(readFileSync(new URL("itu-m1677-1.json", import.meta.url), "utf8")).codes;
const setting = (name) => Number(SOURCE.match(new RegExp(`const ${name} = (\\d+);`))[1]);
const TONE_HZ = setting("TONE_HZ");
const FLASH_MAX_WPM = setting("FLASH_MAX_WPM");
const LEAD_IN_MS = setting("LEAD_IN_MS");

// A second, independent encoder, written from the standard: Morse with '-' for a dash,
// letters separated by one space and words by ' / '. Characters with no code are left out.
function reference(text) {
  return text.toUpperCase().split(/\s+/)
    .map((word) => [...word].map((c) => ITU[c]).filter(Boolean).join(" "))
    .filter(Boolean).join(" / ");
}

// A small, repeatable random number generator (mulberry32), so a failure can be reproduced.
function randomNumbers(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// What the page should show and say for typed text. Non-ASCII text is written with \u escapes.
const CASES = [
  { text: "SOS", code: "... --- ...", skipped: "" },
  { text: "Hello, world!", code: ".... . .-.. .-.. --- --..-- / .-- --- .-. .-.. -..", skipped: "!" },
  { text: "  two   spaces\n\nand lines  ", code: reference("two spaces and lines"), skipped: "" },
  { text: "0123456789", code: reference("0123456789"), skipped: "" },
  { text: ".,:?'-/()\"=+@", code: reference(".,:?'-/()\"=+@"), skipped: "" },
  { text: "café 3×4", code: "-.-. .- ..-. ..-.. / ...-- -..- ....-", skipped: "" },
  { text: "it’s “ok”", code: reference("it's \"ok\""), skipped: "" },
  { text: "#$%&*;_!", code: "", skipped: "# $ % & * ; _ !" },
  { text: "你好 \u{1F600} A", code: ".-", skipped: "你 好 \u{1F600}" },
  { text: '<img src=x onerror="document.title=1">', code: reference('img src=x onerror="document.title=1"'), skipped: "< >" },
];

// A small local web server that serves only the page, and remembers every request.
const serverRequests = [];
const server = http.createServer((request, response) => {
  serverRequests.push(request.url);
  if (request.url === "/") {
    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    response.end(readFileSync(PAGE_PATH));
  } else {
    response.writeHead(404);
    response.end();
  }
});
let HTTP_URL;
before(async () => {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  HTTP_URL = `http://127.0.0.1:${server.address().port}/`;
});
after(() => server.close());

// Runs in the page before its own script: records policy violations, keeps every sound file the
// page makes (to decode it here), and can make sound playing fail, as iPhone Lockdown Mode does.
function initScript({ refusePlay }) {
  window.__problems = [];
  window.__blobs = [];
  document.addEventListener("securitypolicyviolation", (e) => {
    if (!e.blockedURI.endsWith("/favicon.ico")) window.__problems.push(`policy: ${e.violatedDirective} ${e.blockedURI}`);
  });
  const create = URL.createObjectURL;
  URL.createObjectURL = (blob) => { window.__blobs.push(blob); return create(blob); };
  if (refusePlay) {
    HTMLMediaElement.prototype.play = () => Promise.reject(new DOMException("refused", "NotSupportedError"));
  }
}

async function openPage(browser, { url = FILE_URL, refusePlay = false, clock = false } = {}) {
  const context = await browser.newContext({ viewport: { width: 400, height: 800 } });
  const page = await context.newPage();
  if (clock) await page.clock.install();
  await page.addInitScript(initScript, { refusePlay });
  const problems = [];
  const requests = [];
  const faviconBlocked = (text) => text.includes("FaviconLoader") && text.includes("/favicon.ico");
  page.on("console", (m) => { if (m.type() === "error" && !faviconBlocked(m.text())) problems.push("console: " + m.text()); });
  page.on("pageerror", (e) => problems.push("error: " + e.message));
  page.on("dialog", (d) => { problems.push("dialog: " + d.message()); d.dismiss(); });
  page.on("request", (r) => { if (!r.url().startsWith("blob:")) requests.push(r.url()); });
  await page.goto(url);
  const finish = async () => {
    problems.push(...(await page.evaluate(() => window.__problems)));
    await context.close();
    return { problems, requests };
  };
  return { page, finish };
}

async function type(page, text, wpm) {
  await page.fill("#text", text);
  if (wpm) await page.locator("#speed").fill(String(wpm));
}

// Reads the last sound file the page made, and decodes it: the header fields, and the samples.
// With headerOnly, reads just the 44-byte header and the file's length (a long file is too big to copy).
async function lastSound(page, headerOnly = false) {
  const { head, length } = await page.evaluate(async (headerOnly) => {
    const blob = window.__blobs.at(-1);
    return { head: [...new Uint8Array(await (headerOnly ? blob.slice(0, 44) : blob).arrayBuffer())], length: blob.size };
  }, headerOnly);
  const bytes = head;
  const view = new DataView(Uint8Array.from(bytes).buffer);
  const tag = (at) => String.fromCharCode(...bytes.slice(at, at + 4));
  const header = {
    riff: tag(0), size: view.getUint32(4, true), wave: tag(8), fmt: tag(12), format: view.getUint16(20, true),
    channels: view.getUint16(22, true), rate: view.getUint32(24, true), bits: view.getUint16(34, true),
    data: tag(36), dataSize: view.getUint32(40, true), length,
  };
  const samples = new Int16Array(view.buffer.slice(44));
  return { header, samples };
}

// Splits samples into [loud, length in samples] runs. A beep crosses zero, so a run of quiet samples
// counts as silence only when it is longer than one period of the tone.
function runs(samples, rate) {
  const period = Math.ceil(rate / TONE_HZ) + 1;
  const result = [];
  let quiet = 0;
  let at = 0;
  for (let i = 0; i <= samples.length; i++) {
    const loud = i < samples.length && Math.abs(samples[i]) > 300;
    if (loud) {
      if (quiet > period || result.length === 0) { result.push([false, quiet]); result.push([true, 0]); }
      else result.at(-1)[1] += quiet;
      result.at(-1)[1] += 1;
      quiet = 0;
    } else quiet++;
    at = i;
  }
  result.push([false, quiet]);
  return result;
}

// Turns [on, length] runs into Morse text, measuring every length in units.
// Allows 3% error, as the edges of a faded beep are quiet. Returns the text, or throws.
function decodeRuns(list, unitLength) {
  let out = "";
  for (const [on, length] of list.slice(1, -1)) {
    const units = length / unitLength;
    const n = Math.round(units);
    assert.ok(Math.abs(units - n) < 0.03 * n + 0.15, `a ${on ? "beep" : "gap"} of ${units.toFixed(3)} units`);
    if (on) out += { 1: ".", 3: "-" }[n] ?? "?";
    else out += { 1: "", 3: " ", 7: " / " }[n] ?? "?";
  }
  return out;
}

for (const engine of ENGINES) {
  describe(engine, () => {
    let browser;
    before(async () => {
      const options = engine === "chromium" && process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {};
      browser = await playwright[engine].launch(options);
    });
    after(async () => { await browser?.close(); });

    for (const [how, url] of [["from a file", () => FILE_URL], ["from a web server", () => HTTP_URL]]) {
      test(`opens ${how} with no errors and no requests beyond the page`, async () => {
        serverRequests.length = 0;
        const { page, finish } = await openPage(browser, { url: url() });
        await type(page, "Hello world");
        assert.equal(await page.textContent("#code"), ".... . .-.. .-.. --- / .-- --- .-. .-.. -..".replaceAll("-", "_"));
        await page.click("#play");
        await page.waitForTimeout(300);
        await page.click("#play");
        const { problems, requests } = await finish();
        assert.deepEqual(problems, []);
        // Firefox doesn't report the request for a file: page itself, so only the page may appear.
        assert.deepEqual(requests.filter((r) => r !== url()), []);
        if (how === "from a web server") assert.deepEqual(requests, [url()]);
        if (how === "from a web server") assert.deepEqual(serverRequests.filter((r) => r !== "/favicon.ico"), ["/"]);
      });
    }

    test("shows the ITU code for typed text, and names the characters left out", async () => {
      const { page, finish } = await openPage(browser);
      for (const c of CASES) {
        await type(page, c.text);
        assert.equal(await page.textContent("#code"), c.code.replaceAll("-", "_"), JSON.stringify(c.text));
        const message = await page.textContent("#message");
        assert.equal(message, c.skipped ? `No Morse code for: ${c.skipped} (left out)` : "", JSON.stringify(c.text));
      }
      assert.equal(await page.title(), "Morse Code"); // the HTML-looking text did not run
      assert.equal(await page.locator("img").count(), 0);
      const { problems } = await finish();
      assert.deepEqual(problems, []);
    });

    test("every character of the ITU table, one at a time", async () => {
      const { page, finish } = await openPage(browser);
      for (const [character, dashes] of Object.entries(ITU)) {
        await type(page, character.toLowerCase());
        assert.equal(await page.textContent("#code"), dashes.replaceAll("-", "_"), character);
      }
      await finish();
    });

    test("refuses text beyond 200 characters, and the counter shows the count", async () => {
      const { page, finish } = await openPage(browser);
      await page.focus("#text");
      await page.keyboard.insertText("e".repeat(250));
      assert.equal((await page.inputValue("#text")).length, 200);
      assert.equal(await page.textContent("#count"), "200");
      await finish();
    });

    test("asks for text before playing or flashing nothing", async () => {
      const { page, finish } = await openPage(browser);
      await type(page, "#!");
      for (const button of ["#play", "#flashButton"]) {
        await page.click(button);
        assert.equal(await page.textContent("#message"), "Type some text first");
      }
      assert.equal(await page.isHidden("#flash"), true);
      assert.equal(await page.evaluate(() => window.__blobs.length), 0);
      await finish();
    });

    for (const wpm of [5, 15, 30]) {
      test(`the sound file decodes back to the ITU code at ${wpm} words per minute`, async () => {
        const { page, finish } = await openPage(browser);
        const text = "PARIS 73, de @ (É)";
        await type(page, text, wpm);
        await page.click("#play");
        const { header, samples } = await lastSound(page);
        await page.click("#play"); // stop
        assert.deepEqual(
          { ...header },
          { riff: "RIFF", size: header.length - 8, wave: "WAVE", fmt: "fmt ", format: 1, channels: 1, rate: 8000, bits: 16, data: "data", dataSize: header.length - 44, length: header.length },
        );
        const unitLength = header.rate * 1.2 / wpm;
        const list = runs(samples, header.rate);
        assert.equal(decodeRuns(list, unitLength), reference(text));
        // One unit of silence at each end.
        assert.ok(Math.abs(list[0][1] / unitLength - 1) < 0.05, `starts with ${list[0][1] / unitLength} units of silence`);
        assert.ok(Math.abs(list.at(-1)[1] / unitLength - 1) < 0.05, `ends with ${list.at(-1)[1] / unitLength} units of silence`);
        // The pitch, from the zero crossings of the longest beep.
        let start = 0;
        let longest = [0, 0];
        for (const [on, length] of list) { if (on && length > longest[1]) longest = [start, length]; start += length; }
        let crossings = 0;
        for (let i = longest[0] + 1; i < longest[0] + longest[1]; i++) if ((samples[i - 1] < 0) !== (samples[i] < 0)) crossings++;
        const hz = crossings / 2 / (longest[1] / header.rate);
        assert.ok(Math.abs(hz - TONE_HZ) < 10, `pitch ${hz.toFixed(1)} Hz`);
        // No sample is loud enough to clip.
        assert.ok(samples.every((x) => Math.abs(x) <= 16000));
        assert.deepEqual(await finish().then((r) => r.problems), []);
      });
    }

    test("the longest sound, 200 zeros at 5 words per minute, is made quickly", async () => {
      const { page, finish } = await openPage(browser);
      await type(page, "0".repeat(200), 5);
      const started = Date.now();
      await page.click("#play");
      const { header } = await lastSound(page, true);
      const took = Date.now() - started;
      await page.click("#play");
      const seconds = header.dataSize / 2 / header.rate;
      // 200 letters of 5 dashes: 200 * 19 units, 199 gaps of 3, 2 units of padding, 240 ms each.
      assert.equal(Math.round(seconds * 1000), (200 * 19 + 199 * 3 + 2) * 240);
      assert.ok(took < 5000, `took ${took} ms`);
      console.log(`    ${engine}: longest sound ${(seconds / 60).toFixed(1)} minutes, ${(header.length / 1e6).toFixed(1)} MB, made and read in ${took} ms`);
      await finish();
    });

    test("Play sound turns into Stop sound, and back when stopped or when the speed changes", async () => {
      const { page, finish } = await openPage(browser);
      await type(page, "test");
      await page.click("#play");
      assert.equal(await page.textContent("#play"), "Stop sound");
      // The sound really starts: the player is running, and no error is shown.
      await page.waitForFunction(() => !document.getElementById("audio").paused || document.getElementById("message").textContent);
      assert.equal(await page.textContent("#message"), "");
      await page.click("#play");
      assert.equal(await page.textContent("#play"), "Play sound");
      await page.click("#play");
      await page.locator("#speed").fill("20");
      assert.equal(await page.textContent("#play"), "Play sound");
      assert.equal(await page.textContent("#wpm"), "20");
      assert.equal(await page.evaluate(() => document.getElementById("audio").hasAttribute("src")), false);
      await finish();
    });

    test("when the browser refuses to play (as in iPhone Lockdown Mode) it says so, and the rest still works", async () => {
      const { page, finish } = await openPage(browser, { refusePlay: true });
      await type(page, "sos");
      await page.click("#play");
      await page.waitForFunction(() => document.getElementById("play").textContent === "Play sound");
      assert.match(await page.textContent("#message"), /^This browser would not play the sound \(NotSupportedError\)/);
      assert.equal(await page.textContent("#code"), "... ___ ...");
      const { problems } = await finish();
      assert.deepEqual(problems, []);
    });

    for (const wpm of [5, 30]) {
      test(`the flashes match the ITU code, never faster than 3 a second, at ${wpm} words per minute`, async () => {
        const { page, finish } = await openPage(browser, { clock: true });
        const text = "Hi 5 SOS";
        await type(page, text, wpm);
        // Record the time of every change of the flash panel, from inside the page.
        await page.evaluate(() => {
          window.__changes = [];
          const panel = document.getElementById("flash");
          new MutationObserver(() => window.__changes.push([performance.now(), !panel.hidden && panel.classList.contains("on"), panel.hidden]))
            .observe(panel, { attributes: true });
        });
        const startedAt = await page.evaluate(() => performance.now());
        await page.click("#flashButton");
        assert.equal(await page.isVisible("#flash"), true);
        await page.clock.runFor(60_000);
        assert.equal(await page.isHidden("#flash"), true);
        // Keep only real changes of what is seen: white, black, or gone.
        const seen = [];
        for (const [t, on, hidden] of await page.evaluate(() => window.__changes)) {
          const state = hidden ? "gone" : on ? "white" : "black";
          if (seen.at(-1)?.[1] !== state) seen.push([t - startedAt, state]);
        }
        assert.equal(seen[0][1], "black");
        assert.equal(seen.at(-1)[1], "gone");
        const unit = 1200 / Math.min(wpm, FLASH_MAX_WPM);
        const frame = 1000 / 60 + 1; // the panel changes on the next drawn frame
        assert.ok(Math.abs(seen[1][0] - seen[0][0] - LEAD_IN_MS) <= frame, "lead-in");
        // Decode the white and black times back into Morse, as for the sound.
        const list = [];
        for (let i = 1; i < seen.length - 1; i++) list.push([seen[i][1] === "white", seen[i + 1][0] - seen[i][0]]);
        const trailing = list.pop();
        assert.ok(Math.abs(trailing[1] - LEAD_IN_MS) <= frame, "black after the last flash");
        let out = "";
        for (const [on, ms] of list) {
          const n = Math.round(ms / unit);
          assert.ok(Math.abs(ms - n * unit) <= frame, `${on ? "white" : "black"} for ${ms} ms, ${n} units of ${unit} ms`);
          out += on ? { 1: ".", 3: "-" }[n] : { 1: "", 3: " ", 7: " / " }[n];
        }
        assert.equal(out, reference(text));
        // WCAG 2.3.1: no more than 3 flashes (white then black) in any one second.
        const whites = seen.filter(([, s]) => s === "white").map(([t]) => t);
        for (let i = 3; i < whites.length; i++) assert.ok(whites[i] - whites[i - 3] > 1000, `4 flashes within ${whites[i] - whites[i - 3]} ms`);
        const { problems } = await finish();
        assert.deepEqual(problems, []);
      });
    }

    test("flashing stops at a tap, a key press, or when sound starts", async () => {
      const { page, finish } = await openPage(browser);
      await type(page, "a long message to flash");
      await page.click("#flashButton");
      await page.click("#flash");
      assert.equal(await page.isHidden("#flash"), true);
      await page.click("#flashButton");
      await page.keyboard.press("Escape");
      assert.equal(await page.isHidden("#flash"), true);
      await page.click("#flashButton");
      await page.evaluate(() => document.getElementById("play").click());
      assert.equal(await page.isHidden("#flash"), true);
      await page.click("#play");
      const { problems } = await finish();
      assert.deepEqual(problems, []);
    });

    test("the reference tables and the decoding tree match the ITU table", async () => {
      const { page, finish } = await openPage(browser);
      const read = (id) => page.$$eval(`#${id} li`, (items) => items.map((li) => li.textContent));
      // Text to Morse: every character once, letters first, then digits 1 to 0.
      const toCode = (await read("toCode")).map((line) => line.split(/ +/));
      assert.deepEqual(Object.fromEntries(toCode.map(([c, s]) => [c, s.replaceAll("_", "-")])), ITU);
      assert.equal(toCode.length, Object.keys(ITU).length);
      assert.deepEqual(toCode.slice(0, 37).map(([c]) => c).join(""), "ABCDEFGHIJKLMNOPQRSTUVWXYZ\u00c91234567890");
      // Morse to text: every code once, with every character that has it, sorted by length then dots first.
      const inverse = {};
      for (const [c, s] of Object.entries(ITU)) (inverse[s] ||= []).push(c);
      const toText = (await read("toText")).map((line) => line.trim().split(/ +/));
      assert.deepEqual(Object.fromEntries(toText.map(([s, ...cs]) => [s.replaceAll("_", "-"), cs])), inverse);
      const order = toText.map(([s]) => s);
      assert.deepEqual(order, [...order].sort((a, b) => a.length - b.length || (a < b ? -1 : 1)));
      // The tree: each labelled node sits where its code leads (one column per symbol, dot up, dash down),
      // every letter and digit is there, and nothing else is.
      const nodes = await page.$$eval("#tree text[data-code]", (texts) => texts.map((t) => ({
        code: t.getAttribute("data-code"), label: t.textContent, x: Number(t.getAttribute("x")), y: Number(t.getAttribute("y")) })));
      const at = Object.fromEntries(nodes.map((n) => [n.code, n]));
      const labels = nodes.filter((n) => n.code && n.label);
      assert.deepEqual(labels.map((n) => n.label).sort(), [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ\u00c91234567890"].sort());
      for (const n of labels) assert.equal(ITU[n.label], n.code.replaceAll("_", "-"), n.label);
      assert.equal(at[""].label, "start");
      for (const n of nodes.filter((n) => n.code)) {
        const parent = at[n.code.slice(0, -1)];
        assert.ok(parent, `no parent for ${n.code}`);
        assert.ok(n.x > parent.x, `${n.code} is not right of its parent`);
        assert.ok(n.code.endsWith(".") ? n.y < parent.y : n.y > parent.y, `${n.code} is on the wrong side`);
      }
      // No two nodes share a row.
      assert.equal(new Set(nodes.map((n) => n.y)).size, nodes.length);
      // Every branch is marked in its middle: a round dot for a dot, a bar for a dash. And there is a legend.
      const marks = await page.$$eval("#tree [data-branch]", (elements) => elements.map((e) => {
        const box = e.getBBox();
        return { branch: e.getAttribute("data-branch"), kind: e.getAttribute("class"), x: box.x + box.width / 2, y: box.y + box.height / 2, width: box.width, height: box.height };
      }));
      assert.equal(marks.length, nodes.length - 1);
      for (const m of marks) {
        const child = at[m.branch];
        const parent = at[m.branch.slice(0, -1)];
        assert.equal(m.kind, m.branch.endsWith(".") ? "dot" : "dash", m.branch);
        // Labels are 6 pixels right of their node, so the node is at x - 6.
        assert.ok(Math.abs(m.x - (child.x + parent.x - 12) / 2) < 0.5 && Math.abs(m.y - (child.y + parent.y) / 2) < 0.5, `mark of ${m.branch} not in the middle`);
        assert.ok(m.kind === "dot" ? m.width === m.height : m.width >= 3 * m.height, `mark of ${m.branch} has the wrong shape`);
      }
      const legend = await page.$$eval("#tree text:not([data-code])", (texts) => texts.map((t) => t.textContent));
      assert.deepEqual(legend, ["dot: branch up", "dash: branch down"]);
      // In the tables, symbols are spaced so that dashes don't run together.
      const spacing = await page.$eval("#toCode li", (li) => parseFloat(getComputedStyle(li).letterSpacing) / parseFloat(getComputedStyle(li).fontSize));
      assert.ok(spacing >= 0.2, `letter spacing ${spacing} em`);
      // The timing line follows the speed.
      await page.locator("#speed").fill("12");
      assert.equal(await page.textContent("#unitMs"), "100");
      assert.equal(await page.textContent("#refWpm"), "12");
      const { problems } = await finish();
      assert.deepEqual(problems, []);
    });

    test("decodes every code in the ITU table, and the X code as the letter X", async () => {
      const { page, finish } = await openPage(browser);
      for (const [character, dashes] of Object.entries(ITU)) {
        await page.fill("#morseIn", dashes);
        assert.equal(await page.textContent("#decoded"), character === "×" ? "X" : character, dashes);
        assert.equal(await page.textContent("#decodeMessage"), "");
      }
      await finish();
    });

    test("decodes hand-typed Morse: either dash, extra spaces, new lines, iPhone punctuation, and bad input", async () => {
      const { page, finish } = await openPage(browser);
      const cases = [
        ["... --- ...", "SOS", ""],
        ["..._ ___ ._..", "VOL", ""],
        ["   .... ..  /  - .... . .-. .   ", "HI THERE", ""],
        [".... ..\n\n- .... . .-. .", "HI THERE", ""],
        ["//.-//-...//", "A B", ""],
        ["… —- …", "SOS", ""], // an iPhone turns ... into an ellipsis and -- into a long dash
        ["–", "T", ""],
        ["...... .-", "?A", "No character for: ...... (shown as ?)"],
        ["..x .- ..​", "?A?", "Not dots or dashes: x U+200B (shown as ?)"],
        ["<b>.-</b>", "? ?", "Not dots or dashes: < b > (shown as ?)"],
        ["*-* ........", "??", "Not dots or dashes: * (shown as ?). No character for: ........ (shown as ?)"],
        ["", "", ""],
      ];
      for (const [input, text, message] of cases) {
        await page.fill("#morseIn", input);
        assert.equal(await page.textContent("#decoded"), text, JSON.stringify(input));
        assert.equal(await page.textContent("#decodeMessage"), message, JSON.stringify(input));
      }
      assert.equal(await page.locator("b").count(), 0);
      const { problems } = await finish();
      assert.deepEqual(problems, []);
    });

    test("round trip: 300 random texts, encoded by the page, decode back to the same text", async () => {
      const { page, finish } = await openPage(browser);
      const random = randomNumbers(20261216);
      const characters = Object.keys(ITU).filter((c) => c !== "×");
      for (let n = 0; n < 300; n++) {
        let text = "";
        const length = 1 + Math.floor(random() * 60);
        for (let i = 0; i < length; i++) {
          text += random() < 0.15 ? " " : characters[Math.floor(random() * characters.length)];
          if (random() < 0.5) text = text.toLowerCase();
        }
        await page.fill("#text", text);
        await page.fill("#morseIn", await page.textContent("#code"));
        assert.equal(await page.textContent("#decoded"), text.toUpperCase().trim().split(/\s+/).join(" "), JSON.stringify(text));
      }
      await finish();
    });

    test("refuses more than 1500 characters of dots and dashes", async () => {
      const { page, finish } = await openPage(browser);
      await page.focus("#morseIn");
      await page.keyboard.insertText(".- ".repeat(600));
      assert.equal((await page.inputValue("#morseIn")).length, 1500);
      assert.equal(await page.textContent("#morseCount"), "1500");
      assert.equal(await page.textContent("#decoded"), "A".repeat(500));
      await finish();
    });

    test("invisible characters the encoder leaves out are named by their Unicode number", async () => {
      const { page, finish } = await openPage(browser);
      await type(page, "a​b­ c️");
      assert.equal(await page.textContent("#message"), "No Morse code for: U+200B U+00AD U+FE0F (left out)");
      assert.equal(await page.textContent("#code"), "._ _... / _._.");
      await finish();
    });

    test("each emergency button fills in its message; <SOS> is one signal with no gaps, and decodes back", async () => {
      const { page, finish } = await openPage(browser);
      const expected = {
        "<SOS>": "...---...", XXX: reference("XXX"), TTT: reference("TTT"), HELP: reference("HELP"),
        INJURED: reference("INJURED"), "NEED WATER": reference("NEED WATER"), LOST: reference("LOST"), "ALL OK": reference("ALL OK"),
      };
      const buttons = page.locator("#emergency button");
      assert.equal(await buttons.count(), Object.keys(expected).length);
      for (const [label, code] of Object.entries(expected)) {
        await page.click(`#emergency button:text-is("${label}")`);
        assert.equal(await page.inputValue("#text"), label);
        assert.equal(await page.textContent("#code"), code.replaceAll("-", "_"), label);
        assert.equal(await page.textContent("#message"), "");
      }
      // Run-together groups in general, and odd brackets.
      for (const [input, code, message] of [
        ["<AR> <SK>", "._._. / ..._._", ""],
        ["a<b", "._ _...", "No Morse code for: < (left out)"],
        ["<s#s>", "......", "No Morse code for: # (left out)"],
      ]) {
        await type(page, input);
        assert.equal(await page.textContent("#code"), code, input);
        assert.equal(await page.textContent("#message"), message, input);
      }
      await page.fill("#morseIn", "...___... / ... ___ ...");
      assert.equal(await page.textContent("#decoded"), "<SOS> SOS");
      // The sound of <SOS>: nine beeps, no letter gaps.
      await type(page, "<SOS>", 20);
      await page.click("#play");
      const { header, samples } = await lastSound(page);
      await page.click("#play");
      assert.equal(decodeRuns(runs(samples, header.rate), header.rate * 1.2 / 20), "...---...");
      const { problems } = await finish();
      assert.deepEqual(problems, []);
    });

    test("Repeat: the sound loops with a word gap between passes, and the button stops it", async () => {
      const { page, finish } = await openPage(browser);
      await type(page, "SOS", 20);
      await page.check("#repeat");
      await page.click("#play");
      assert.equal(await page.evaluate(() => document.getElementById("audio").loop), true);
      const { header, samples } = await lastSound(page);
      const unitLength = header.rate * 1.2 / 20;
      const list = runs(samples, header.rate);
      assert.equal(decodeRuns(list, unitLength), "... --- ...");
      // Silence at the start and the end add up to the 7-unit gap between words.
      assert.ok(Math.abs((list[0][1] + list.at(-1)[1]) / unitLength - 7) < 0.05, `gap ${(list[0][1] + list.at(-1)[1]) / unitLength} units`);
      await page.waitForTimeout(200);
      assert.equal(await page.textContent("#play"), "Stop sound");
      await page.click("#play");
      assert.equal(await page.textContent("#play"), "Play sound");
      assert.equal(await page.evaluate(() => document.getElementById("audio").paused), true);
      // Changing Repeat while playing stops the sound, so the new choice takes effect at the next Play.
      await page.click("#play");
      await page.uncheck("#repeat");
      assert.equal(await page.textContent("#play"), "Play sound");
      await page.click("#play");
      assert.equal(await page.evaluate(() => document.getElementById("audio").loop), false);
      await page.click("#play");
      await finish();
    });

    test("Repeat: flashing loops with a word gap, stays under 3 flashes a second, and a tap stops it", async () => {
      const { page, finish } = await openPage(browser, { clock: true });
      await type(page, "<SOS>", 30);
      await page.check("#repeat");
      await page.evaluate(() => {
        window.__changes = [];
        const panel = document.getElementById("flash");
        new MutationObserver(() => window.__changes.push([performance.now(), !panel.hidden && panel.classList.contains("on"), panel.hidden]))
          .observe(panel, { attributes: true });
      });
      const startedAt = await page.evaluate(() => performance.now());
      await page.click("#flashButton");
      const unit = 1200 / FLASH_MAX_WPM;
      const pass = (6 * 1 + 3 * 3 + 8 + 7) * unit; // 6 dots, 3 dashes, 8 gaps of 1 unit, then the 7-unit word gap
      await page.clock.runFor(LEAD_IN_MS + 3 * pass - 3 * unit); // stop in the gap after the third pass
      assert.equal(await page.isVisible("#flash"), true, "still flashing after three passes");
      const seen = [];
      for (const [t, on, hidden] of await page.evaluate(() => window.__changes)) {
        const state = hidden ? "gone" : on ? "white" : "black";
        if (seen.at(-1)?.[1] !== state) seen.push([t - startedAt, state]);
      }
      const frame = 1000 / 60 + 1;
      let out = "";
      for (let i = 1; i < seen.length - 1; i++) {
        const ms = seen[i + 1][0] - seen[i][0];
        const n = Math.round(ms / unit);
        assert.ok(Math.abs(ms - n * unit) <= frame, `${seen[i][1]} for ${ms} ms`);
        out += seen[i][1] === "white" ? { 1: ".", 3: "-" }[n] : { 1: "", 3: " ", 7: " / " }[n];
      }
      assert.equal(out, "...---... / ...---... / ...---...");
      const whites = seen.filter(([, s]) => s === "white").map(([t]) => t);
      for (let i = 3; i < whites.length; i++) assert.ok(whites[i] - whites[i - 3] > 1000, `4 flashes within ${whites[i] - whites[i - 3]} ms`);
      await page.click("#flash");
      assert.equal(await page.isHidden("#flash"), true);
      await page.clock.runFor(5000);
      assert.equal(await page.isHidden("#flash"), true);
      const { problems } = await finish();
      assert.deepEqual(problems, []);
    });

    test("works in dark mode and on a narrow phone screen without sideways scrolling", async () => {
      const context = await browser.newContext({ viewport: { width: 320, height: 568 }, colorScheme: "dark" });
      const page = await context.newPage();
      await page.goto(FILE_URL);
      await page.fill("#text", "x".repeat(200));
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      assert.ok(overflow <= 0, `${overflow} px wider than the screen`);
      await context.close();
    });
  });
}
