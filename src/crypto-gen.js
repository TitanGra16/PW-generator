import { WORDS } from "./wordlist.js";

export const CHARSETS = Object.freeze({
  upper: "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
  lower: "abcdefghijklmnopqrstuvwxyz",
  digits: "0123456789",
  symbolsFull: "!@#$%^&*()-_=+[]{};:,.<>?/~|",
  symbolsSafe: "!@#$%-_+=?",
});

const AMBIGUOUS_CHARS = new Set(["0", "O", "o", "1", "l", "I", "|"]);

/**
 * Cryptographically uniform integer in [0, max - 1] via rejection sampling.
 * Eliminates modulo bias completely.
 */
export function randomInt(max, cryptoObj = globalThis.crypto) {
  if (!Number.isInteger(max) || max <= 0) {
    throw new RangeError("max must be a positive integer");
  }
  if (max === 1) return 0;
  if (!cryptoObj || typeof cryptoObj.getRandomValues !== "function") {
    throw new Error("Web Crypto API (crypto.getRandomValues) is unavailable");
  }

  const range = 0x100000000; // 2^32
  const limit = range - (range % max);
  const buffer = new Uint32Array(1);
  let value = 0;

  do {
    cryptoObj.getRandomValues(buffer);
    value = buffer[0];
  } while (value >= limit);

  return value % max;
}

/**
 * In-place cryptographic Fisher-Yates shuffle on subarray [startIndex..len-1].
 */
export function cryptoShuffle(items, startIndex = 0, cryptoObj = globalThis.crypto) {
  for (let i = items.length - 1; i > startIndex; i--) {
    const j = startIndex + randomInt(i - startIndex + 1, cryptoObj);
    const tmp = items[i];
    items[i] = items[j];
    items[j] = tmp;
  }
  return items;
}

function filterChars(source, noAmbiguous) {
  if (!noAmbiguous) return source;
  let out = "";
  for (const ch of source) {
    if (!AMBIGUOUS_CHARS.has(ch)) out += ch;
  }
  return out;
}

function uniqueString(str) {
  return Array.from(new Set(str)).join("");
}

export function classifyChar(ch, separator = "") {
  if (separator && ch === separator) return "sep";
  if (ch >= "0" && ch <= "9") return "digit";
  if ((ch >= "a" && ch <= "z") || (ch >= "A" && ch <= "Z")) return "letter";
  return "symbol";
}

export function classifyEntropy(bits) {
  if (bits <= 0) return { level: "empty", segments: 0 };
  const segments = Math.max(1, Math.min(16, Math.round((bits / 128) * 16)));
  if (bits < 45) return { level: "weak", segments: Math.min(segments, 5) };
  if (bits < 68) return { level: "fair", segments: Math.max(5, Math.min(segments, 9)) };
  if (bits < 98) return { level: "strong", segments: Math.max(9, Math.min(segments, 13)) };
  return { level: "vault", segments: Math.max(13, segments) };
}

/**
 * Formats 2^bits combinations in readable scientific notation (e.g. "2.6 × 10³⁹").
 */
export function formatCombinations(bits) {
  if (bits <= 0) return "—";
  const log10 = bits * Math.LOG10E * Math.LN2;
  if (log10 < 6) {
    return Math.round(Math.pow(2, bits)).toLocaleString("en-US");
  }
  const exponent = Math.floor(log10);
  const mantissa = Math.pow(10, log10 - exponent);
  return `${mantissa.toFixed(1)} × 10^${exponent}`;
}

/**
 * Estimates average time to brute-force (50% keyspace = 2^(bits-1) guesses)
 * against a 10 billion guesses/sec offline GPU array.
 */
export function estimateCrackTime(bits, lang = "it") {
  if (bits <= 0) return "—";
  const guessesPerSec = 1e10;
  const seconds = Math.pow(2, Math.max(0, bits - 1)) / guessesPerSec;
  const it = lang === "it";

  if (seconds < 0.001) return it ? "istantaneo" : "instant";
  if (seconds < 1) return it ? "< 1 secondo" : "< 1 second";
  if (seconds < 60) {
    const s = Math.round(seconds);
    return it ? `~${s} sec` : `~${s} sec`;
  }
  const minutes = seconds / 60;
  if (minutes < 60) {
    const m = Math.round(minutes);
    return it ? `~${m} min` : `~${m} min`;
  }
  const hours = minutes / 60;
  if (hours < 24) {
    const h = Math.round(hours);
    return it ? `~${h} ore` : `~${h} hours`;
  }
  const days = hours / 24;
  if (days < 365.25) {
    const d = Math.round(days);
    return it ? `~${d} giorni` : `~${d} days`;
  }
  const years = days / 365.25;
  if (years < 1e3) {
    const y = Math.round(years);
    return it ? `~${y} anni` : `~${y} years`;
  }
  if (years < 1e6) {
    const ky = Math.round(years / 1e3);
    return it ? `~${ky} mila anni` : `~${ky}k years`;
  }
  if (years < 1e9) {
    const my = Math.round(years / 1e6);
    return it ? `~${my} Mln anni` : `~${my}M years`;
  }
  if (years < 1e12) {
    const by = Math.round(years / 1e9);
    return it ? `~${by} Mld anni` : `~${by}B years`;
  }
  const exp = Math.floor(Math.log10(years));
  return it ? `> 10^${exp} anni` : `> 10^${exp} years`;
}

export function generatePassword(opts, cryptoObj = globalThis.crypto) {
  const length = Math.max(4, Math.min(64, Number(opts.length) || 20));
  const noAmbiguous = Boolean(opts.noAmbiguous);
  const sets = [];

  if (opts.upper) {
    const s = filterChars(CHARSETS.upper, noAmbiguous);
    if (s) sets.push({ key: "upper", chars: s, isLetter: true });
  }
  if (opts.lower) {
    const s = filterChars(CHARSETS.lower, noAmbiguous);
    if (s) sets.push({ key: "lower", chars: s, isLetter: true });
  }
  if (opts.digits) {
    const s = filterChars(CHARSETS.digits, noAmbiguous);
    if (s) sets.push({ key: "digits", chars: s, isLetter: false });
  }
  if (opts.symbols) {
    const rawSym =
      opts.symbolProfile === "safe" ? CHARSETS.symbolsSafe : CHARSETS.symbolsFull;
    const s = filterChars(rawSym, noAmbiguous);
    if (s) sets.push({ key: "symbols", chars: s, isLetter: false });
  }

  if (sets.length === 0) {
    throw new Error("At least one character set must be enabled");
  }

  const pool = uniqueString(sets.map((s) => s.chars).join(""));
  const letterPool = uniqueString(
    sets
      .filter((s) => s.isLetter)
      .map((s) => s.chars)
      .join(""),
  );

  const chars = [];
  const pinFirstLetter = Boolean(opts.startWithLetter) && letterPool.length > 0;
  let satisfiedSetKey = null;

  if (pinFirstLetter) {
    const first = letterPool[randomInt(letterPool.length, cryptoObj)];
    chars.push(first);
    const matching = sets.find((s) => s.chars.includes(first));
    if (matching) satisfiedSetKey = matching.key;
  }

  if (opts.guaranteeEach) {
    for (const set of sets) {
      if (chars.length >= length) break;
      if (set.key === satisfiedSetKey) continue;
      chars.push(set.chars[randomInt(set.chars.length, cryptoObj)]);
    }
  }

  while (chars.length < length) {
    chars.push(pool[randomInt(pool.length, cryptoObj)]);
  }

  // Shuffle uniformly; keep index 0 pinned only if startWithLetter was requested.
  cryptoShuffle(chars, pinFirstLetter ? 1 : 0, cryptoObj);

  const value = chars.join("");
  const entropyBits = pinFirstLetter
    ? Math.log2(letterPool.length) + (length - 1) * Math.log2(pool.length)
    : length * Math.log2(pool.length);

  return {
    value,
    entropyBits,
    poolSize: pool.length,
    separator: "",
    ...classifyEntropy(entropyBits),
  };
}

export function generatePassphrase(opts, cryptoObj = globalThis.crypto) {
  const count = Math.max(3, Math.min(8, Number(opts.length) || 4));
  const separator = typeof opts.separator === "string" ? opts.separator : "-";
  const capitalize = Boolean(opts.capitalize);
  const includeExtra = Boolean(opts.includeExtra);

  const picked = [];
  for (let i = 0; i < count; i++) {
    let word = WORDS[randomInt(WORDS.length, cryptoObj)];
    if (capitalize) {
      word = word[0].toUpperCase() + word.slice(1);
    }
    picked.push(word);
  }

  let extraBits = 0;
  if (includeExtra) {
    const targetIdx = randomInt(count, cryptoObj);
    const digit = CHARSETS.digits[randomInt(CHARSETS.digits.length, cryptoObj)];
    const sym =
      CHARSETS.symbolsSafe[randomInt(CHARSETS.symbolsSafe.length, cryptoObj)];
    picked[targetIdx] = `${picked[targetIdx]}${digit}${sym}`;
    extraBits = Math.log2(
      CHARSETS.digits.length * CHARSETS.symbolsSafe.length * count,
    );
  }

  const value = picked.join(separator);
  const entropyBits = count * Math.log2(WORDS.length) + extraBits;

  return {
    value,
    entropyBits,
    poolSize: WORDS.length,
    separator,
    ...classifyEntropy(entropyBits),
  };
}

export function generatePin(opts, cryptoObj = globalThis.crypto) {
  const length = Math.max(4, Math.min(16, Number(opts.length) || 6));
  const noRepeat = Boolean(opts.noAdjacentRepeat);
  const digits = [];

  for (let i = 0; i < length; i++) {
    if (i === 0 || !noRepeat) {
      digits.push(String(randomInt(10, cryptoObj)));
    } else {
      const prev = Number(digits[i - 1]);
      const r = randomInt(9, cryptoObj);
      digits.push(String(r >= prev ? r + 1 : r));
    }
  }

  const value = digits.join("");
  const entropyBits = noRepeat
    ? Math.log2(10) + (length - 1) * Math.log2(9)
    : length * Math.log2(10);

  return {
    value,
    entropyBits,
    poolSize: noRepeat ? 9 : 10,
    separator: "",
    ...classifyEntropy(entropyBits),
  };
}

export function generateCredential(state, cryptoObj = globalThis.crypto) {
  if (state.mode === "passphrase") {
    return generatePassphrase(state, cryptoObj);
  }
  if (state.mode === "pin") {
    return generatePin(state, cryptoObj);
  }
  return generatePassword(state, cryptoObj);
}
