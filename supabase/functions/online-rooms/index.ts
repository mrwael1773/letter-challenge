import { createClient } from "https://esm.sh/@supabase/supabase-js@2.102.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

type DictionaryManifest = { total_words: number; shards: Record<string, number> };
let manifestPromise: Promise<DictionaryManifest> | null = null;
const shardCache = new Map<string, Promise<Set<string>>>();
const DICTIONARY_BASE_URL = "https://mrwael1773.github.io/letter-challenge/dictionary-shards/";
const DIACRITICS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g;
const MAP: Record<string, string> = { "أ":"ا", "إ":"ا", "آ":"ا", "ٱ":"ا", "ى":"ي", "ی":"ي", "ک":"ك" };

function normalizeWord(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const word = Array.from(raw.trim().normalize("NFC").replace(DIACRITICS, "").replace(/\u0640/g, ""), c => MAP[c] ?? c).join("");
  if (!/^[\u0621-\u064A]+$/.test(word)) return null;
  const length = Array.from(word).length;
  return length >= 2 && length <= 15 ? word : null;
}
function shardName(letter: string): string {
  const first = Array.from(letter)[0];
  if (!first) throw new Error("حرف القاموس غير صالح.");
  return first.codePointAt(0)!.toString(16).padStart(4, "0");
}
async function loadManifest(): Promise<DictionaryManifest> {
  if (!manifestPromise) {
    manifestPromise = (async () => {
      const response = await fetch(DICTIONARY_BASE_URL + "index.json");
      if (!response.ok) throw new Error("تعذر تحميل فهرس قاموس التحقق.");
      const manifest = await response.json();
      if (!manifest || Number(manifest.total_words) < 1000000 || !manifest.shards) {
        throw new Error("فهرس القاموس غير مكتمل.");
      }
      return manifest as DictionaryManifest;
    })().catch((error) => {
      manifestPromise = null;
      throw error;
    });
  }
  return manifestPromise;
}
async function loadShard(letter: string): Promise<Set<string>> {
  const name = shardName(letter);
  const manifest = await loadManifest();
  if (!manifest.shards[name]) return new Set<string>();
  if (!shardCache.has(name)) {
    shardCache.set(name, (async () => {
      const response = await fetch(DICTIONARY_BASE_URL + name + ".json");
      if (!response.ok) throw new Error("تعذر تحميل جزء القاموس للحرف المطلوب.");
      const rawWords = await response.json();
      if (!Array.isArray(rawWords)) throw new Error("جزء القاموس غير صالح.");
      const words = new Set<string>();
      for (const raw of rawWords) {
        const word = normalizeWord(raw);
        if (word && shardName(Array.from(word)[0]) === name) words.add(word);
      }
      if (words.size !== Number(manifest.shards[name])) {
        throw new Error("جزء القاموس غير مكتمل؛ أعد المحاولة لاحقًا.");
      }
      return words;
    })().catch((error) => {
      shardCache.delete(name);
      throw error;
    }));
  }
  return shardCache.get(name)!;
}
async function rootKey(word: string): Promise<string> {
  if (word.startsWith("ال")) {
    const rest = word.slice(2);
    if (Array.from(rest).length >= 3 && (await loadShard(Array.from(rest)[0])).has(rest)) return rest;
  }
  return word;
}
function nextLetters(word: string): string[] {
  const chars = Array.from(word);
  const last = chars[chars.length - 1];
  if (last === "ة") return ["ه", "ت"];
  if (["ء", "ئ", "ؤ"].includes(last)) return chars.length >= 2 ? [chars[chars.length - 2]] : [];
  return [last];
}
async function hasAvailableNext(word: string, currentKey: string, used: Set<string>): Promise<boolean> {
  const letters = nextLetters(word);
  const candidateShards = await Promise.all(letters.map(loadShard));
  const articleRootLetters = new Set<string>();
  for (const candidates of candidateShards) {
    for (const candidate of candidates) {
      const chars = Array.from(candidate);
      if (candidate.startsWith("ال") && chars.length >= 5) articleRootLetters.add(chars[2]);
    }
  }
  const articleRootShards = new Map<string, Set<string>>();
  await Promise.all(Array.from(articleRootLetters).map(async (letter) => {
    articleRootShards.set(letter, await loadShard(letter));
  }));

  for (const candidates of candidateShards) {
    for (const candidate of candidates) {
      let candidateKey = candidate;
      if (candidate.startsWith("ال")) {
        const rest = candidate.slice(2);
        const rootShard = articleRootShards.get(Array.from(rest)[0]);
        if (Array.from(rest).length >= 3 && rootShard?.has(rest)) candidateKey = rest;
      }
      if (!used.has(candidateKey) && candidateKey !== currentKey) return true;
    }
  }
  return false;
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const url = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !serviceKey) return json({ error: "Server configuration is incomplete" }, 500);
    const client = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
    const body = await request.json();

    const actions: Record<string, { name: string; params: Record<string, unknown> }> = {
      create: { name: "create_online_room", params: { p_name: body.name } },
      join: { name: "join_online_room", params: { p_code: body.code, p_name: body.name } },
      snapshot: { name: "get_online_room", params: { p_code: body.code, p_token: body.token } },
      submit: { name: "submit_online_word", params: { p_code: body.code, p_token: body.token, p_word: body.word } },
      timeout: { name: "advance_online_turn", params: { p_code: body.code, p_token: body.token } },
    };
    const action = actions[String(body.action || "")];
    if (!action) return json({ error: "Unknown action" }, 400);

    if (["snapshot", "submit", "timeout"].includes(body.action) &&
        (typeof body.code !== "string" || !/^[A-F0-9]{12}$/i.test(body.code) ||
         typeof body.token !== "string" || !/^[0-9a-f-]{36}$/i.test(body.token))) {
      return json({ error: "رمز الغرفة أو اللاعب غير صالح." }, 400);
    }

    if (body.action === "submit") {
      const word = normalizeWord(body.word);
      if (!word) return json({ error: "اكتب كلمة عربية من حرفين إلى 15 حرفًا." }, 400);

      const { data: snapshot, error: snapshotError } = await client.rpc("get_online_room", {
        p_code: body.code, p_token: body.token,
      });
      if (snapshotError) return json({ error: snapshotError.message }, 400);
      if (snapshot.status !== "playing") return json({ error: "الجولة ليست نشطة." }, 400);
      if (Number(snapshot.current_turn) !== Number(snapshot.seat)) return json({ error: "ليس دورك الآن." }, 400);
      const turnStarted = Date.parse(snapshot.turn_started_at);
      const serverNow = Date.parse(snapshot.server_now);
      if (Number.isFinite(turnStarted) && Number.isFinite(serverNow) &&
          serverNow > turnStarted + Number(snapshot.turn_seconds || 15) * 1000) {
        return json({ error: "انتهى وقت دورك." }, 400);
      }

      const key = await rootKey(word);
      const wordShard = await loadShard(Array.from(word)[0]);
      if (!wordShard.has(word) && key === word) {
        return json({ error: "الكلمة غير موجودة في قاموس اللعبة." }, 400);
      }

      const used = new Set<string>();
      for (const item of snapshot.used_words || []) {
        const normalized = normalizeWord(item);
        if (normalized) used.add(await rootKey(normalized));
      }
      if (used.has(key)) return json({ error: "هذه الكلمة استُخدمت من قبل." }, 400);
      if (!(snapshot.required_letters || []).includes(Array.from(word)[0])) {
        return json({ error: "الكلمة لا تبدأ بالحرف المطلوب." }, 400);
      }
      if (!(await hasAvailableNext(word, key, used))) {
        return json({ error: "هذه الكلمة لا تترك امتدادًا صالحًا للسلسلة." }, 400);
      }

      const { data, error } = await client.rpc(action.name, { ...action.params, p_word: word });
      if (error) return json({ error: error.message || "The room request failed" }, 400);
      return json({ data });
    }

    const { data, error } = await client.rpc(action.name, action.params);
    if (error) return json({ error: error.message || "The room request failed" }, 400);
    return json({ data });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "تعذر إكمال طلب اللعب." }, 503);
  }
});
