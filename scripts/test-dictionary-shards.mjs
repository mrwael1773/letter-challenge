import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const directory = new URL("../dictionary-shards/", import.meta.url);
const manifest = JSON.parse(await readFile(new URL("index.json", directory), "utf8"));

assert.ok(Number(manifest.total_words) >= 1000000, "Shard manifest must describe at least one million words.");
assert.ok(manifest.shards && typeof manifest.shards === "object", "Shard manifest is missing its shard map.");

const seen = new Set();
let total = 0;
for (const [name, expectedCount] of Object.entries(manifest.shards)) {
  assert.match(name, /^[0-9a-f]{4}$/, "Invalid shard filename.");
  const words = JSON.parse(await readFile(new URL(name + ".json", directory), "utf8"));
  assert.ok(Array.isArray(words), "Shard must be a JSON array: " + name);
  assert.equal(words.length, Number(expectedCount), "Shard count mismatch: " + name);

  for (const word of words) {
    assert.equal(typeof word, "string", "Dictionary shard contains a non-string value.");
    assert.match(word, /^[ء-ي]{2,15}$/, "Invalid Arabic word in shard: " + word);
    const first = Array.from(word)[0];
    assert.equal(first.codePointAt(0).toString(16).padStart(4, "0"), name, "Word is stored in the wrong shard: " + word);
    assert.ok(!seen.has(word), "Duplicate word across shards: " + word);
    seen.add(word);
  }
  total += words.length;
}

assert.equal(total, Number(manifest.total_words), "Manifest total does not match shard contents.");
assert.equal(seen.size, total, "Shard contents are not unique.");
for (const word of ["نار", "برج", "رزق", "هرة", "ضحوة"]) {
  assert.ok(seen.has(word), "Required word missing from shards: " + word);
}

console.log("PASS: " + total.toLocaleString("en") + " unique Arabic words across " +
  Object.keys(manifest.shards).length + " validated first-letter shards.");
