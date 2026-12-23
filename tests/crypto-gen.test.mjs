import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { WORDS } from "../src/wordlist.js";
import {
  CHARSETS,
  classifyEntropy,
  estimateCrackTime,
  formatCombinations,
  generateCredential,
  generatePassphrase,
  generatePassword,
  generatePin,
  randomInt,
} from "../src/crypto-gen.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

test("wordlist contains 1,192 unique pure-ASCII lowercase words", () => {
  assert.equal(WORDS.length, 1192);
  const unique = new Set(WORDS);
  assert.equal(unique.size, WORDS.length);
  for (const w of WORDS) {
    assert.match(w, /^[a-z]{3,14}$/, `Invalid word entry: ${w}`);
  }
});

test("randomInt performs unbiased rejection sampling above modulo limit", () => {
  // For max = 3, 2^32 % 3 === 1, so limit = 0xFFFFFFFF (4294967295).
  // A draw of 0xFFFFFFFF must be rejected, followed by 5 -> 5 % 3 === 2.
  const sequence = [0xffffffff, 5];
  let calls = 0;
  const mockCrypto = {
    getRandomValues(buf) {
      buf[0] = sequence[calls++];
      return buf;
    },
  };

  const result = randomInt(3, mockCrypto);
  assert.equal(calls, 2, "Expected out-of-range uint32 draw to be rejected");
  assert.equal(result, 2);
});

test("generatePassword guarantees each selected character set and length", () => {
  for (let i = 0; i < 100; i++) {
    const res = generatePassword({
      length: 16,
      upper: true,
      lower: true,
      digits: true,
      symbols: true,
      symbolProfile: "full",
      guaranteeEach: true,
      noAmbiguous: false,
      startWithLetter: false,
    });

    assert.equal(res.value.length, 16);
    assert.match(res.value, /[A-Z]/);
    assert.match(res.value, /[a-z]/);
    assert.match(res.value, /[0-9]/);
    assert.ok(
      [...res.value].some((ch) => CHARSETS.symbolsFull.includes(ch)),
      `Expected symbol in ${res.value}`,
    );
    assert.equal(res.poolSize, 90);
    assert.ok(res.entropyBits > 100);
  }
});

test("generatePassword respects noAmbiguous and startWithLetter rules", () => {
  const forbidden = new Set(["0", "O", "o", "1", "l", "I", "|"]);
  for (let i = 0; i < 120; i++) {
    const res = generatePassword({
      length: 20,
      upper: true,
      lower: true,
      digits: true,
      symbols: true,
      symbolProfile: "safe",
      guaranteeEach: true,
      noAmbiguous: true,
      startWithLetter: true,
    });

    assert.equal(res.value.length, 20);
    assert.match(res.value[0], /[A-Za-z]/, "First char must be a letter");
    for (const ch of res.value) {
      assert.ok(!forbidden.has(ch), `Ambiguous char ${ch} leaked into ${res.value}`);
    }
  }
});

test("generatePassphrase produces expected word count, separator, and extra chars", () => {
  const res = generatePassphrase({
    length: 5,
    separator: ".",
    capitalize: true,
    includeExtra: true,
  });

  const parts = res.value.split(".");
  assert.equal(parts.length, 5);
  for (const p of parts) {
    assert.match(p[0], /[A-Z]/);
  }
  assert.match(res.value, /[0-9]/);
  assert.ok(res.entropyBits > 55);
});

test("generatePin respects length and noAdjacentRepeat invariant", () => {
  for (let i = 0; i < 120; i++) {
    const res = generatePin({ length: 8, noAdjacentRepeat: true });
    assert.match(res.value, /^[0-9]{8}$/);
    for (let j = 1; j < res.value.length; j++) {
      assert.notEqual(
        res.value[j],
        res.value[j - 1],
        `Adjacent duplicate digits in ${res.value}`,
      );
    }
  }
});

test("entropy classification and formatting behave consistently", () => {
  assert.equal(classifyEntropy(0).level, "empty");
  assert.equal(classifyEntropy(30).level, "weak");
  assert.equal(classifyEntropy(56).level, "fair");
  assert.equal(classifyEntropy(80).level, "strong");
  assert.equal(classifyEntropy(128).level, "vault");
  assert.match(formatCombinations(128), /× 10\^38/);
  assert.match(estimateCrackTime(128, "it"), /anni/);
  assert.match(estimateCrackTime(128, "en"), /years/);
  assert.equal(generateCredential({ mode: "pin", length: 6 }).value.length, 6);
});

test("zero-persistence & strict CSP audit across HTML and JS sources", () => {
  const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  assert.ok(
    html.includes("connect-src 'none'"),
    "CSP must block all outbound network connections",
  );
  assert.ok(
    html.includes("form-action 'none'"),
    "CSP must block form submissions",
  );
  assert.ok(
    !/\sstyle="/i.test(html),
    "index.html must not use inline style attributes under style-src 'self'",
  );

  const jsFiles = ["app.js", "crypto-gen.js", "wordlist.js"];
  const bannedApis = [
    /\blocalStorage\b/,
    /\bsessionStorage\b/,
    /\bindexedDB\b/,
    /\bdocument\.cookie\b/,
    /\bfetch\s*\(/,
    /\bXMLHttpRequest\b/,
    /\bsendBeacon\b/,
    /\.innerHTML\b/,
  ];

  for (const file of jsFiles) {
    const code = fs.readFileSync(path.join(ROOT, "src", file), "utf8");
    for (const pattern of bannedApis) {
      assert.ok(
        !pattern.test(code),
        `Forbidden persistence/network/XSS API ${pattern} found in src/${file}`,
      );
    }
  }
});
