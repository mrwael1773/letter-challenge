import { gunzipSync, inflateRawSync } from "node:zlib";

const CORPUS_URL = "https://raw.githubusercontent.com/MustafaLinux/arabic-words-list/main/arabic-words.txt";
const WORDNET_URL = "https://raw.githubusercontent.com/Salah-Sal/arabic-wordnet-v4/a944cd63e6c6ddd083bbde82b68fd5af16dd1b54/output/awn4.xml.gz";
const CAMEL_MSA_URL = "https://github.com/CAMeL-Lab/Camel_Arabic_Frequency_Lists/releases/download/v1.0/MSA_freq_lists.tsv.zip";
const MURAD_URL = "https://huggingface.co/datasets/riotu-lab/MURAD/resolve/f213de3eb3addea2fec60463b3fcfb39df28789d/data/rd_dataset.csv";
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
const [corpusResponse, wordnetResponse, camelResponse, muradResponse] = await Promise.all([
  fetch(CORPUS_URL, { headers: { "User-Agent": "letter-challenge-dictionary-audit" } }),
  fetch(WORDNET_URL, { headers: { "User-Agent": "letter-challenge-dictionary-audit" } }),
  fetch(CAMEL_MSA_URL, { headers: { "User-Agent": "letter-challenge-dictionary-audit" } }),
  fetch(MURAD_URL, { headers: { "User-Agent": "letter-challenge-dictionary-audit" } })
]);
if (!corpusResponse.ok) throw new Error("Corpus download failed: HTTP " + corpusResponse.status);
if (!wordnetResponse.ok) throw new Error("Arabic WordNet download failed: HTTP " + wordnetResponse.status);
if (!camelResponse.ok) throw new Error("CAMeL MSA frequency list download failed: HTTP " + camelResponse.status);
if (!muradResponse.ok) throw new Error("MURAD dataset download failed: HTTP " + muradResponse.status);
const [corpusText, compressed, camelArchive, muradCsv] = await Promise.all([corpusResponse.text(), wordnetResponse.arrayBuffer(), camelResponse.arrayBuffer(), muradResponse.text()]);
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
console.log("AUDIT corpus-only sample (first 80 sorted; this is NOT an invalid-word list and may contain rare correct words): " + corpusOnly.sort().join("، "));
console.log("NOTE: Arabic WordNet 4.0 uses AI-assisted Arabic translations; cross-listing is a useful signal, not a guarantee of human-reviewed correctness.");

function unzipFirstTsv(archive) {
  const zip = Buffer.from(archive);
  let eocd = -1;
  for (let i = Math.max(0, zip.length - 65557); i <= zip.length - 22; i++) {
    if (zip.readUInt32LE(i) === 0x06054b50) eocd = i;
  }
  if (eocd < 0) throw new Error("CAMeL archive has no ZIP directory.");
  const entries = zip.readUInt16LE(eocd + 10);
  let cursor = zip.readUInt32LE(eocd + 16);
  for (let index = 0; index < entries; index++) {
    if (zip.readUInt32LE(cursor) !== 0x02014b50) throw new Error("Invalid CAMeL ZIP central directory.");
    const method = zip.readUInt16LE(cursor + 10);
    const compressedSize = zip.readUInt32LE(cursor + 20);
    const nameLength = zip.readUInt16LE(cursor + 28);
    const extraLength = zip.readUInt16LE(cursor + 30);
    const commentLength = zip.readUInt16LE(cursor + 32);
    const localOffset = zip.readUInt32LE(cursor + 42);
    const name = zip.toString("utf8", cursor + 46, cursor + 46 + nameLength);
    if (name.toLowerCase().endsWith(".tsv")) {
      if (zip.readUInt32LE(localOffset) !== 0x04034b50) throw new Error("Invalid CAMeL ZIP local header.");
      const localNameLength = zip.readUInt16LE(localOffset + 26);
      const localExtraLength = zip.readUInt16LE(localOffset + 28);
      const dataStart = localOffset + 30 + localNameLength + localExtraLength;
      const data = zip.subarray(dataStart, dataStart + compressedSize);
      if (method === 0) return data.toString("utf8");
      if (method === 8) return inflateRawSync(data).toString("utf8");
      throw new Error("Unsupported CAMeL ZIP compression method: " + method);
    }
    cursor += 46 + nameLength + extraLength + commentLength;
  }
  throw new Error("CAMeL archive contains no TSV frequency list.");
}
const camelText = unzipFirstTsv(camelArchive);
const camelFrequencies = new Map();
for (const line of camelText.split(/\r?\n/)) {
  const [raw, countText] = line.trim().split(/\t+/);
  const word = normalize(raw);
  const count = Number(countText);
  if (!word || !Number.isFinite(count) || count <= 0) continue;
  camelFrequencies.set(word, (camelFrequencies.get(word) || 0) + count);
}
if (camelFrequencies.size < 100000) throw new Error("CAMeL MSA parsing yielded an unexpectedly small set: " + camelFrequencies.size);
const thresholds = [1, 5, 10, 20, 50, 100, 250, 500, 1000, 5000];
for (const threshold of thresholds) {
  let count = 0, corpusOverlap = 0, wordnetOverlap = 0;
  for (const [word, frequency] of camelFrequencies) {
    if (frequency < threshold) continue;
    count++;
    if (corpusWords.has(word)) corpusOverlap++;
    if (wordnetWords.has(word)) wordnetOverlap++;
  }
  console.log("AUDIT CAMeL MSA frequency >= " + threshold + ": " + count +
    " unique normalized words; overlap with corpus " + corpusOverlap +
    "; overlap with WordNet " + wordnetOverlap);
}
console.log("NOTE: CAMeL MSA is a frequency corpus, not a dictionary; frequency is a confidence signal and not proof of lexical correctness.");

function extractCsvColumn(csv, columnName) {
  const values = [];
  let row = [], field = "", quoted = false, headerParsed = false;
  const pushField = () => { row.push(field); field = ""; };
  const pushRow = () => {
    pushField();
    if (!headerParsed) {
      const index = row.indexOf(columnName);
      if (index < 0) throw new Error("MURAD CSV is missing column: " + columnName);
      values.columnIndex = index;
      headerParsed = true;
    } else if (row[values.columnIndex]) {
      values.push(row[values.columnIndex]);
    }
    row = [];
  };
  for (let i = 0; i < csv.length; i++) {
    const c = csv[i];
    if (quoted) {
      if (c === '"' && csv[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"' && field.length === 0) quoted = true;
    else if (c === ",") pushField();
    else if (c === "\n") pushRow();
    else if (c !== "\r") field += c;
  }
  if (field.length || row.length) pushRow();
  return values;
}
const csvFixture = extractCsvColumn('Ref ID,word,definition\n1,"بيت","تعريف، مع فاصلة"\n2,"سؤال","تعريف\nممتد"\n', "word");
if (JSON.stringify(csvFixture) !== JSON.stringify(["بيت", "سؤال"])) {
  throw new Error("MURAD CSV parser failed its quoted-field/newline fixture.");
}
const muradWords = new Set();
for (const raw of extractCsvColumn(muradCsv, "word")) {
  const word = normalize(raw);
  if (word) muradWords.add(word);
}
// The source has ~96k word-definition rows, but many rows normalize to duplicate
// surface forms. A 15k floor catches truncation/parser failures without assuming
// one unique word per row.
if (muradWords.size < 15000) throw new Error("MURAD parsing yielded an unexpectedly small set: " + muradWords.size);
let muradCorpusOverlap = 0, muradWordnetOverlap = 0, muradCamelOverlap = 0;
const muradOnlySample = [];
for (const word of muradWords) {
  if (corpusWords.has(word)) muradCorpusOverlap++;
  if (wordnetWords.has(word)) muradWordnetOverlap++;
  if (camelFrequencies.has(word)) muradCamelOverlap++;
  if (!corpusWords.has(word) && muradOnlySample.length < 60) muradOnlySample.push(word);
}
console.log("AUDIT MURAD unique normalized terms: " + muradWords.size);
console.log("AUDIT MURAD overlap with current corpus: " + muradCorpusOverlap);
console.log("AUDIT MURAD overlap with Arabic WordNet: " + muradWordnetOverlap);
console.log("AUDIT MURAD overlap with CAMeL MSA frequency list: " + muradCamelOverlap);
console.log("AUDIT MURAD-only sample (not currently in corpus): " + muradOnlySample.sort().join("، "));
console.log("NOTE: MURAD contains multi-domain technical and religious terminology; a listed term is lexical evidence, not automatic suitability for every game mode.");


// Evidence tiers are review queues, not automatic judgments of correctness.
// WordNet, CAMeL MSA frequency, and MURAD have different scopes and limitations.
// Absence from any one source is never treated as evidence that a word is invalid.
const evidenceGroups = {
  multiSource: [],
  singleSource: [],
  corpusOnly: []
};
for (const word of corpusWords) {
  const supportCount = Number(wordnetWords.has(word)) +
    Number(camelFrequencies.has(word)) +
    Number(muradWords.has(word));
  if (supportCount >= 2) evidenceGroups.multiSource.push(word);
  else if (supportCount === 1) evidenceGroups.singleSource.push(word);
  else evidenceGroups.corpusOnly.push(word);
}
for (const group of Object.values(evidenceGroups)) group.sort();
console.log("REVIEW QUEUE multi-source support (2+ independent datasets; not a correctness guarantee): " +
  evidenceGroups.multiSource.length);
console.log("REVIEW QUEUE single-source support (one dataset; scope and provenance still matter): " +
  evidenceGroups.singleSource.length);
console.log("REVIEW QUEUE corpus-only (no match in these datasets; NOT an invalid-word list): " +
  evidenceGroups.corpusOnly.length);
console.log("REVIEW SAMPLE multi-source: " + evidenceGroups.multiSource.slice(0, 80).join("، "));
console.log("REVIEW SAMPLE single-source: " + evidenceGroups.singleSource.slice(0, 80).join("، "));
console.log("REVIEW SAMPLE corpus-only (may include valid rare/classical/derived words): " +
  evidenceGroups.corpusOnly.slice(0, 80).join("، "));
