import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const files = {
  builder: await readFile(new URL("../scripts/build-dictionary.mjs", import.meta.url), "utf8"),
  engine: await readFile(new URL("../engine.js", import.meta.url), "utf8"),
  server: await readFile(new URL("../supabase/functions/online-rooms/index.ts", import.meta.url), "utf8"),
};

function extractRejectedWords(source, label) {
  const match = source.match(/KNOWN_INVALID_WORDS\\s*=\\s*new Set\\(\\[([^\\]]*)\\]\\)/);
  assert.ok(match, label + " must declare KNOWN_INVALID_WORDS.");
  return JSON.parse("[" + match[1] + "]").sort();
}

const expected = ["ضحوه", "الرججل", "جعذذا", "كثيراوانا", "باكاستان"].sort();
for (const [label, source] of Object.entries(files)) {
  assert.deepEqual(extractRejectedWords(source, label), expected, label + " rejection policy is out of sync.");
}

const app = await readFile(new URL("../app.js", import.meta.url), "utf8");
assert.match(app, /known_misspelling:"هذه الصيغة غير صحيحة إملائيًا\\. راجع تهجئة الكلمة\\."/);
assert.doesNotMatch(app, /known_misspelling:"[^\"]*ضحوة/);
assert.match(files.server, /هذه الصيغة غير صحيحة إملائيًا\\. راجع تهجئة الكلمة\\./);
assert.doesNotMatch(files.server, /هذه الصيغة غير صحيحة إملائيًا\\. جرّب/);

console.log("PASS: builder, local engine, online server, and rejection messages share one reviewed spelling policy.");
