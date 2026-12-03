import vm from "node:vm";
import { readFile } from "node:fs/promises";

const AYASPELL_COMMIT = "36a90abb22c5033be58e709c8980160e0ce6c88c";
const AYASPELL_URL =
  `https://raw.githubusercontent.com/linuxscout/ayaspell/${AYASPELL_COMMIT}/dict/arb_alias.dic`;

const DIACRITICS = /[\\u0610-\\u061A\\u064B-\\u065F\\u0670\\u06D6-\\u06ED]/g;
const MAP = { "أ": "ا", "إ": "ا", "آ": "ا", "ٱ": "ا", "ى": "ي", "ی": "ي", "ک": "ك" };

function normalize(raw) {
  if (typeof raw !== "string") return null;
  const word = Array.from(
    raw.trim().normalize("NFC").replace(DIACRITICS, "").replace(/\\u0640/g, ""),
    character => MAP[character] ?? character
  ).join("");
  if (!/^[\\u0621-\\u064A]+$/.test(word)) return null;
  const length = Array.from(word).length;
  return length >= 2 && length <= 15 ? word : null;
}

const dictionarySource = await readFile(new URL("../dictionary.js", import.meta.url), "utf8");
const context = { window: {} };
vm.runInNewContext(dictionarySource, context, { filename: "dictionary.js" });
const corpusWords = new Set((context.window.LETTER_DICTIONARY || []).map(normalize).filter(Boolean));
if (corpusWords.size < 1000000) {
  throw new Error("The generated game dictionary is missing or below the one-million-word floor.");
}

console.log("Downloading pinned AyaSpell Hunspell word list...");
const response = await fetch(AYASPELL_URL, {
  headers: { "User-Agent": "letter-challenge-ayaspell-audit" }
});
if (!response.ok) throw new Error("Could not download AyaSpell dictionary: HTTP " + response.status);
const rawDictionary = await response.text();
const ayaspellWords = new Set();

for (const line of rawDictionary.split(/\\r?\\n/)) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith(":")) continue;
  // Hunspell entries may carry slash-separated flags. This audit compares
  // written forms only; it does not attempt to execute Hunspell affix rules.
  const writtenForm = trimmed.split("/")[0].trim();
  const word = normalize(writtenForm);
  if (word) ayaspellWords.add(word);
}
if (ayaspellWords.size < 100000) {
  throw new Error("AyaSpell parsing yielded an unexpectedly small set: " + ayaspellWords.size);
}

let overlap = 0;
for (const word of ayaspellWords) if (corpusWords.has(word)) overlap++;
const corpusOnly = [];
for (const word of corpusWords) {
  if (!ayaspellWords.has(word) && corpusOnly.length < 100) corpusOnly.push(word);
}
const ayaspellOnly = [];
for (const word of ayaspellWords) {
  if (!corpusWords.has(word) && ayaspellOnly.length < 100) ayaspellOnly.push(word);
}

const validReviewCases = ["برج", "رزق", "هرة", "ضحوة", "ضغيغ", "ثعد"];
const malformedReviewCases = ["ضحوه", "الرججل", "جعذذا", "كثيراوانا", "باكاستان"];

console.log("AUDIT AyaSpell pinned commit: " + AYASPELL_COMMIT);
console.log("AUDIT AyaSpell normalized written forms: " + ayaspellWords.size);
console.log("AUDIT current game dictionary unique words: " + corpusWords.size);
console.log("AUDIT overlap: " + overlap);
console.log("AUDIT game-only sample (absence is NOT proof of an invalid word): " + corpusOnly.sort().join("، "));
console.log("AUDIT AyaSpell-only sample (presence is NOT automatic game approval): " + ayaspellOnly.sort().join("، "));
for (const word of validReviewCases) {
  console.log("REVIEW valid candidate " + word + ": AyaSpell=" + ayaspellWords.has(normalize(word)) +
    ", currentCorpus=" + corpusWords.has(normalize(word)));
}
for (const word of malformedReviewCases) {
  console.log("REVIEW malformed sample " + word + ": AyaSpell=" + ayaspellWords.has(normalize(word)) +
    ", currentCorpus=" + corpusWords.has(normalize(word)));
}
console.log("NOTE: This is a coverage audit only. It does not change game acceptance, delete words, or certify every listed form.");
