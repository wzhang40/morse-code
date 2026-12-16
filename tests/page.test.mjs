// Checks index.html's safety rules, its Morse table against the ITU standard, and that the README
// and TUTORIAL still match the code. No browser needed.
// Run from the project folder: npm test  (or: node --test tests/page.test.mjs)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { checkPage } from "./page-check.mjs";

const read = (name) => readFileSync(new URL("../" + name, import.meta.url), "utf8");
const html = read("index.html");
const readme = read("README.md");
const tutorial = read("TUTORIAL.md");
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const setting = (name) => Number(script.match(new RegExp(`const ${name} = (\\d+);`))[1]);
const ITU = JSON.parse(read("tests/itu-m1677-1.json")).codes;

test("the page passes every page-check rule, with nothing allowed as an exception", () => {
  const failed = checkPage(html, []).filter((r) => !r.ok);
  assert.deepEqual(failed, []);
});

test("the only extra policy directive is media-src blob:, for the generated sound", () => {
  const policy = html.match(/http-equiv="Content-Security-Policy" content="([^"]*)"/)[1];
  const directives = policy.split(";").map((d) => d.trim().split(" ")[0]).sort();
  assert.deepEqual(directives, ["base-uri", "default-src", "form-action", "media-src", "require-trusted-types-for", "script-src", "style-src"]);
  assert.match(policy, /media-src blob:(;|$)/);
});

test("the script asks the browser for nothing beyond playing sound: no Web Audio, storage, clipboard or screen lock", () => {
  const found = script.match(/AudioContext|webkitAudio|requestFullscreen|wakeLock|localStorage|sessionStorage|indexedDB|document\.cookie|clipboard|vibrate|getUserMedia|geolocation|Notification|download/g);
  assert.equal(found, null);
});

test("both text boxes have spell-check, autocomplete and autocorrect off, and the limits in the HTML match the code", () => {
  for (const [id, limit] of [["text", "MAX_CHARACTERS"], ["morseIn", "MAX_MORSE"]]) {
    const tag = html.match(new RegExp(`<textarea id="${id}"[^>]*>`))[0];
    for (const attribute of ['spellcheck="false"', 'autocomplete="off"', 'autocorrect="off"', 'autocapitalize="off"']) assert.ok(tag.includes(attribute), id + " " + attribute);
    assert.ok(tag.includes(`maxlength="${setting(limit)}"`), id);
    assert.ok(html.includes(`/ ${setting(limit)} characters`), id);
  }
});

test("the Morse table is exactly the ITU-R M.1677-1 table, with '_' for a dash", () => {
  const table = vm.runInNewContext("(" + script.match(/const CODE = (\{[\s\S]*?\});/)[1] + ")");
  const asDashes = Object.fromEntries(Object.entries(table).map(([k, v]) => [k, v.replaceAll("_", "-")]));
  assert.deepEqual(asDashes, ITU);
  assert.equal(Object.keys(table).length, 51); // 27 letters (with \u00c9), 10 digits, 14 signs
});

test("flashing is limited to 3 flashes a second (WCAG 2.3.1)", () => {
  // The fastest flashing is a run of dots: 1 unit on, 1 unit off.
  const unit = 1200 / setting("FLASH_MAX_WPM");
  assert.ok(2 * unit >= 1000 / 3, `shortest flash cycle ${2 * unit} ms`);
  const range = html.match(/<input id="speed" type="range" min="(\d+)" max="(\d+)"/);
  assert.ok(Number(range[1]) <= setting("FLASH_MAX_WPM"));
});

test("the README and the page state the limits the code enforces", () => {
  const range = html.match(/<input id="speed" type="range" min="(\d+)" max="(\d+)" step="1" value="(\d+)"/);
  const facts = [
    `${setting("MAX_CHARACTERS")} characters`,
    `${setting("MAX_MORSE")} characters of dots and dashes`,
    `${range[1]} to ${range[2]} words per minute`,
    `${setting("TONE_HZ")} Hz`,
    `${setting("FLASH_MAX_WPM")} words per minute`,
    "at most 3 times a second",
  ];
  for (const fact of facts) assert.ok(readme.includes(fact), `README should say "${fact}"`);
  assert.ok(html.includes(`no faster than ${setting("FLASH_MAX_WPM")} words per minute`));
  for (const quoted of script.match(/'(No Morse code for: |Type some text first|This browser would not play the sound|Not dots or dashes: |No character for: )/g).map((m) => m.slice(1))) {
    assert.ok(readme.includes(quoted), `README should quote "${quoted}"`);
  }
});

test("every code excerpt in TUTORIAL.md matches the lines of index.html it names", () => {
  // "..." alone on a line stands for any number of lines; inside a line, for anything on that line.
  const lines = html.split("\n");
  const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = /\*\*Lines (\d+)-(\d+)[^\n]*\*\*\n\n```\w*\n([\s\S]*?)\n```/g;
  let excerpts = 0;
  for (const [, from, to, code] of tutorial.matchAll(pattern)) {
    excerpts++;
    const actual = lines.slice(from - 1, to).join("\n");
    const expected = new RegExp("^" + code.split("\n").map((line) =>
      line === "..." ? "(?:[^\\n]*\\n)*?[^\\n]*" : line.split("...").map(escape).join("[^\\n]*")).join("\\n") + "$");
    assert.match(actual, expected, `TUTORIAL.md excerpt for lines ${from}-${to}`);
  }
  assert.ok(excerpts >= 8, `only ${excerpts} excerpts found`);
});
