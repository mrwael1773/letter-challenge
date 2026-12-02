import { readFile, writeFile } from "node:fs/promises";
import vm from "node:vm";

const SOURCE_URL = "https://raw.githubusercontent.com/MustafaLinux/arabic-words-list/main/arabic-words.txt";
const TARGET_WORDS = 120000;
const MIN_WORDS = 100000;
const DIACRITICS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g;
const MAP = { "أ":"ا", "إ":"ا", "آ":"ا", "ٱ":"ا", "ى":"ي", "ی":"ي", "ک":"ك" };

function normalize(raw) {
  if (typeof raw !== "string") return null;
  const word = Array.from(raw.trim().normalize("NFC").replace(DIACRITICS, "").replace(/\u0640/g, ""), c => MAP[c] ?? c).join("");
  if (!/^[\u0621-\u064A]+$/.test(word)) return null;
  const length = Array.from(word).length;
  if (length < 3 || length > 15) return null;
  return word;
}

function randomGenerator(seed = 0x5eed1234) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

const existingSource = await readFile(new URL("../dictionary.js", import.meta.url), "utf8");
const context = { window: {} };
vm.runInNewContext(existingSource, context, { filename: "dictionary.js" });
const words = new Set((context.window.LETTER_DICTIONARY || []).map(normalize).filter(Boolean));

console.log("Downloading licensed Arabic word corpus...");
const response = await fetch(SOURCE_URL, { headers: { "User-Agent": "letter-challenge-dictionary-builder" } });
if (!response.ok) throw new Error("Could not download Arabic corpus: HTTP " + response.status);
const corpus = await response.text();
console.log("Downloaded " + corpus.length.toLocaleString("en") + " characters.");

const seen = new Set(words);
const reservoir = [];
const random = randomGenerator();
let eligible = 0;
for (const line of corpus.split(/\r?\n/)) {
  const word = normalize(line);
  if (!word || seen.has(word)) continue;
  seen.add(word);
  eligible++;
  if (reservoir.length < TARGET_WORDS - words.size) reservoir.push(word);
  else {
    const index = Math.floor(random() * eligible);
    if (index < reservoir.length) reservoir[index] = word;
  }
}
for (const word of reservoir) words.add(word);

if (words.size < MIN_WORDS) {
  throw new Error("Dictionary contains only " + words.size + " words; at least " + MIN_WORDS + " are required.");
}
const finalWords = Array.from(words).sort();
const output = "/* Generated from the MIT-licensed Arabic word corpus; see DICTIONARY-SOURCES.md. */\nwindow.LETTER_DICTIONARY = " + JSON.stringify(finalWords) + ";\n";
await writeFile(new URL("../dictionary.js", import.meta.url), output, "utf8");
console.log("Generated " + finalWords.length.toLocaleString("en") + " unique Arabic words.");
