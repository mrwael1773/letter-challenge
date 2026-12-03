import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const source = await readFile(new URL("../engine.js", import.meta.url), "utf8");
const context = { window: {} };
vm.runInNewContext(source, context, { filename: "engine.js" });
const E = context.window.LetterEngine;
const data = {
  "ق": ["قمر", "قلب"],
  "ر": ["رمل", "روح"],
  "ل": ["لبن"],
  "ن": ["نار"],
  "ك": ["كتاب"]
};
const loaded = [];
const manifest = {
  total_words: 7,
  shards: Object.fromEntries(Object.entries(data).map(([letter, words]) => [
    Array.from(letter)[0].codePointAt(0).toString(16).padStart(4, "0"), words.length
  ]))
};
const engine = E.createShardedEngine(manifest, async letter => {
  loaded.push(letter);
  if (!data[letter]) throw new Error("Missing test shard: " + letter);
  return data[letter];
});

const valid = await engine.inspect("قمر", null, new Set());
assert.equal(valid.valid, true);
assert.equal(valid.deadEnd, false);
assert.deepEqual(Array.from(valid.nextLetters), ["ر"]);
assert.ok(loaded.includes("ق") && loaded.includes("ر"));
const before = loaded.length;
assert.equal((await engine.inspect("قمر", null, new Set())).valid, true);
assert.equal(loaded.length, before, "Loaded shards must be cached in memory");
assert.equal((await engine.inspect("قمر", ["ر"], new Set())).reason, "wrong_letter");
assert.equal((await engine.inspect("نجم", null, new Set())).reason, "not_in_dictionary");
assert.equal((await engine.inspect("قمر", null, new Set(["قمر"]))).reason, "duplicate");
assert.equal((await engine.inspect("نار", null, new Set())).valid, true);
const qualityData = {"ض":["ضحوه","ضحوة","ضغيغ"],"ه":["هرة"],"ت":["تفاح"],"ا":["الراان","الرججل"],"ج":["جعذذا"],"ك":["كثيراوانا"],"ب":["باكاستان"]};
const qualityManifest = {total_words:9,shards:Object.fromEntries(Object.entries(qualityData).map(([letter,words])=>[letter.codePointAt(0).toString(16).padStart(4,"0"),words.length]))};
const qualityEngine = E.createShardedEngine(qualityManifest,async letter=>qualityData[letter]||[]);
assert.equal((await qualityEngine.inspect("ضحوه",null,new Set())).reason,"known_misspelling");
assert.equal((await qualityEngine.inspect("ضحوة",null,new Set())).valid,true);
assert.equal((await qualityEngine.inspect("ضغيغ",null,new Set())).valid,true);\nfor (const word of ["الراان","الرججل","جعذذا","كثيراوانا","باكاستان"]) assert.equal((await qualityEngine.inspect(word,null,new Set())).reason,"known_misspelling",word);
await engine.preloadLetters(["ل"]);
assert.ok(loaded.includes("ل"));
console.log("PASS: lazy sharded engine validates words, checks continuations, and caches loaded shards.");
