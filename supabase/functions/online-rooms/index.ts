import { createClient } from "https://esm.sh/@supabase/supabase-js@2.102.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

let dictionaryPromise: Promise<{ words: Set<string>; byFirst: Map<string, string[]> }> | null = null;
const DICTIONARY_URL = "https://mrwael1773.github.io/letter-challenge/dictionary.js";
const DIACRITICS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g;
const MAP: Record<string, string> = { "أ":"ا", "إ":"ا", "آ":"ا", "ٱ":"ا", "ى":"ي", "ی":"ي", "ک":"ك" };

function normalizeWord(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const word = Array.from(raw.trim().normalize("NFC").replace(DIACRITICS, "").replace(/\u0640/g, ""), c => MAP[c] ?? c).join("");
  if (!/^[\u0621-\u064A]+$/.test(word)) return null;
  const length = Array.from(word).length;
  return length >= 2 && length <= 15 ? word : null;
}

async function loadDictionary(): Promise<{ words: Set<string>; byFirst: Map<string, string[]> }> {
  if (!dictionaryPromise) {
    dictionaryPromise = (async () => {
      const response = await fetch(DICTIONARY_URL);
      if (!response.ok) throw new Error("تعذر تحميل قاموس التحقق من الخادم.");
      const source = await response.text();
      const match = source.match(/window\.LETTER_DICTIONARY\s*=\s*(\[[\s\S]*\])\s*;?\s*$/);
      if (!match) throw new Error("صيغة قاموس الخادم غير معروفة.");
      const rawWords = JSON.parse(match[1]);
      if (!Array.isArray(rawWords) || rawWords.length < 1000000) throw new Error("نسخة قاموس الخادم غير مكتملة.");
      const words = new Set<string>();
      const byFirst = new Map<string, string[]>();
      for (const raw of rawWords) {
        const word = normalizeWord(raw);
        if (!word || words.has(word)) continue;
        words.add(word);
        const first = Array.from(word)[0];
        if (!byFirst.has(first)) byFirst.set(first, []);
        byFirst.get(first)!.push(word);
      }
      if (words.size < 1000000) throw new Error("قاموس التحقق لا يحقق الحد الأدنى المطلوب.");
      return { words, byFirst };
    })().catch((error) => {
      dictionaryPromise = null;
      throw error;
    });
  }
  return dictionaryPromise;
}

function rootKey(word: string, dictionary: Set<string>): string {
  if (word.startsWith("ال")) {
    const rest = word.slice(2);
    if (Array.from(rest).length >= 3 && dictionary.has(rest)) return rest;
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

      const dictionary = await loadDictionary();
      const key = rootKey(word, dictionary.words);
      if (!dictionary.words.has(word) && !dictionary.words.has(key)) {
        return json({ error: "الكلمة غير موجودة في قاموس اللعبة." }, 400);
      }

      const used = new Set<string>((snapshot.used_words || []).map((item: string) => {
        const normalized = normalizeWord(item);
        return normalized ? rootKey(normalized, dictionary.words) : "";
      }));
      if (used.has(key)) return json({ error: "هذه الكلمة استُخدمت من قبل." }, 400);
      if (!(snapshot.required_letters || []).includes(Array.from(word)[0])) {
        return json({ error: "الكلمة لا تبدأ بالحرف المطلوب." }, 400);
      }

      const next = nextLetters(word);
      const hasNext = next.some(letter =>
        (dictionary.byFirst.get(letter) || []).some(candidate => {
          const candidateKey = rootKey(candidate, dictionary.words);
          return !used.has(candidateKey) && candidateKey !== key;
        })
      );
      if (!hasNext) return json({ error: "هذه الكلمة لا تترك امتدادًا صالحًا للسلسلة." }, 400);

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
