import { gunzipSync } from "node:zlib";

const CORPUS_URL = "https://raw.githubusercontent.com/MustafaLinux/arabic-words-list/main/arabic-words.txt";
const WORDNET_URL = "https://raw.githubusercontent.com/Salah-Sal/arabic-wordnet-v4/a944cd63e6c6ddd083bbde82b68fd5af16dd1b54/output/awn4.xml.gz";
const DIACRITICS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g;
const MAP = { "أ":"ا", "إ":"ا", "آ":"ا", "ٱ":"ا", "ى":"ي", "ی":"ي", "ک":"ك" };

function normalize(raw) {
  if (typeof raw !== "string") return null;
  const word = Array.from(raw.trim().normalize("NFC").replace(DIACRITICS, "").replace(/\u0640/g, ""), c => MAP[c] ?? c).join("");
  if (!/^[\u0621-\u064A]+$/.test(word)) return null;
  const length = Array.from(word).length;
  return length >= 2 && length <= 15 ? word : null;
}
function decodeXml(value) {
  return value.replace(/&(?:amp|quot|apos|lt|gt|#\d+|#x[\da-f]+);/gi, entity => {
    const named = { "&amp;":"&", "&quot;":'"', "&apos;":"'","&lt;":"<","&gt;":">" };
    if (named[entity]) return named[entity];
    const code = entity[2].toLowerCase() === "x" ? parseInt(entity.slice(3,-1),16) : Number(entity.slice(2,-1));
    return Number.isFinite(code) ? String.fromCodePoint(code) : entity;
  });
}

console.log("Downloading the existing corpus and pinned Arabic WordNet 4.0 release...");
const [corpusResponse, wordnetResponse] = await Promise.all([
  fetch(CORPUS_URL, { headers: { "User-Agent": "letter-challenge-dictionary-audit" } }),
  fetch(WORDNET_URL, { headers: { "User-Agent": "letter-challenge-dictionary-audit" } })
]);
if (!corpusResponse.ok) throw new Error("Corpus download failed: HTTP " + corpusResponse.status);
if (!wordnetResponse.ok) throw new Error("Arabic WordNet download failed: HTTP " + wordnetResponse.status);
const [corpusText, compressed] = await Promise.all([corpusResponse.text(), wordnetResponse.arrayBuffer()]);
const xml = gunzipSync(Buffer.from(compressed)).toString("utf8");

const wordnetWords = new Set();
const entryPattern = /<LexicalEntry\b[^>]*>([\s\S]*?)<\/LexicalEntry>/g;
let entry;
while ((entry = entryPattern.exec(xml)) !== null) {
  const block = entry[1];
  for (const match of block.matchAll(/<(?:Lemma|Form)\b[^>]*\bwrittenForm="([^"]+)"/g)) {
    const word = normalize(decodeXml(match[1]));
    if (word) wordnetWords.add(word);
  }
}
if (wordnetWords.size < 25000) throw new Error("Arabic WordNet parsing yielded an unexpectedly small set: " + wordnetWords.size);

const corpusWords = new Set();
for (const line of corpusText.split(/\r?\n/)) {
  const word = normalize(line);
  if (word) corpusWords.add(word);
}
const overlap = [];
for (const word of wordnetWords) if (corpusWords.has(word)) overlap.push(word);
const corpusOnly = [];
for (const word of corpusWords) {
  if (!wordnetWords.has(word) && corpusOnly.length < 80) corpusOnly.push(word);
}
console.log("AUDIT Arabic WordNet unique normalized lemmas/forms: " + wordnetWords.size);
console.log("AUDIT existing corpus unique normalized words: " + corpusWords.size);
console.log("AUDIT overlap (independently cross-listed): " + overlap.length);
console.log("AUDIT WordNet-only entries: " + (wordnetWords.size - overlap.length));
console.log("AUDIT corpus-only sample (first 80 sorted): " + corpusOnly.sort().join("، "));
console.log("NOTE: Arabic WordNet 4.0 uses AI-assisted Arabic translations; cross-listing is a useful signal, not a guarantee of human-reviewed correctness.");
