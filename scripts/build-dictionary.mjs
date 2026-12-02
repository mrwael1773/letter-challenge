import { readFile, writeFile } from "node:fs/promises";
import vm from "node:vm";

const SOURCE_URL = "https://raw.githubusercontent.com/MustafaLinux/arabic-words-list/main/arabic-words.txt";
const TARGET_WORDS = 1000000;
const MIN_WORDS = 1000000;
const REQUIRED_WORDS = ["أب","أم","أخ","حب","حق","حر","بر","برج","رزق","سر","جد","عم","ابن","بنت","امرأة","شخص","ناس","قوم","أهل","وطن","بلد","أرض","نار","نور","ضوء","ظل","صوت","وجه","عين","أذن","رأس","قلب","عقل","روح","نفس","فكر","قول","فعل","أخذ","كتب","قرأ","ذهب","جاء","قال","كان","صار","وجد","جلس","قام","نام","أكل","شرب","لعب","مشى","ركض","سمع","نظر","عرف","فهم","علم","درس","عمل","صنع","فتح","غلق","دخل","خرج","رجع","سأل","أجاب","بدأ","انتهى","حمل","وضع","رفع","ترك","أحب","كره","فرح","حزن","ضحك","بكى","أمل","خير","شر","سلام","أمان","رب","روح","يد","دم","فم","اب","اخ","ام","من","في","عن","هل","لا","ما","يا","هو","هي","كم","لم","لن","قد","كل","اي","ان","نار","قمر","كتاب","رمل","لبن","نجم","شمس","نهر","ورد","باب","جبل","مطر","قلب","صوت","مدرسة","مدينة","حديقة","سيارة","هاتف","قلم","بحر","سماء","شجرة","طريق","صديق","سؤال","جواب","حساب","لغة","لعبة","تفاح","حليب","خبز","ماء","هواء","أرض","زهرة","صباح","مساء","غروب","شروق","قصة","صورة","فكرة","عمل","علم","حلم","هدف","نجاح","فرح","سلام","أمان","كرم","صدق","عدل","خير","عطاء","رياضة","سباق","فريق","لاعب","ملعب","كرة","حاسوب","شاشة","نافذة","غرفة","منزل","كرسي","ساعة","وقت","يوم","عصفور","حمامة","أسد","نمر","ذئب","ثعلب","غزال","حصان","جمل","فيل","قرد","سمك","حوت","نحل","نملة","فراشة","رحلة","محطة","قطار","شارع","سوق","متجر","مكتبة","جامعة","طالب","معلم","طبيب","برق","رعد","شاطئ","جزيرة","وادي","صحراء","غابة","ورقة","غصن","جذر","بذرة","عسل","سكر","ملح","فلفل","زيت","قهوة","شاي","عصير","موز","عنب","رمان","ليمون","برتقال","ذهب","فضة","حديد","نحاس","زجاج","خشب","قماش","حبل","صندوق","حقيبة","قميص","ثوب","حذاء","صابون","عطر","رائحة","ريشة","رسالة","رحمة","رماد","رسم","رئيس","رفيق","رقم","سيف","سهم","سلة","سلم","سفينة","سفر","ساحة","سائق","ساحل","سوار","بستان","بئر","بقرة","بطة","بطل","بخار","بخور","بصل","بطاطس","بطيخ","بندق","بومة","بسمة","جدار","جناح","جندي","جرس","جمال","جهاز","جريدة","جوهرة","جمر","حافلة","حبر","حرير","حريق","حكمة","حوض","حياة","حيوان","خاتم","خيمة","خيار","خزانة","خريطة","خروف","خيط","خوف","دجاج","دراجة","درج","دليل","دمية","دخان","دلو","دقيق","ذراع","ذرة","ذوق","ذكرى","ذهن","زرافة","زبدة","زر","زراعة","زقاق","زينة","زميل","زمن","شاعر","شباك","شريط","شلال","شمسية","شعير","شعلة","شعور","شوك","ضوء","ضيف","ضفدع","ضرس","ضباب","ضمير","طاولة","طائرة","طعام","طين","طفل","طماطم","طاقة","ظرف","ظل","ظهر","ظلام","عائلة","عالم","عشب","عجلة","عقل","عظم","عمر","عاصمة","غسالة","غيمة","غلاف","غذاء","غبار","فستان","فراش","فراولة","فحم","فخار","فندق","فانوس","فجر","قارب","قارورة","قانون","قناة","قصر","قشرة","قفل","قوة","قوس","قيمة","قائد","كأس","كتف","كعكة","كلب","كمبيوتر","كنز","كوكب","كهرباء","كوب","كيس","مطرقة","مكتب","ممر","ميدان","مغارة","مغسلة","مظلة","مقص","مقعد","ملعقة","ملابس","مروحة","مسبح","هلال","هدية","هدهد","هضبة","هيكل","ياسمين","يمين"];
const DIACRITICS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g;
const MAP = { "أ":"ا", "إ":"ا", "آ":"ا", "ٱ":"ا", "ى":"ي", "ی":"ي", "ک":"ك" };

function normalize(raw) {
  if (typeof raw !== "string") return null;
  const word = Array.from(raw.trim().normalize("NFC").replace(DIACRITICS, "").replace(/\u0640/g, ""), c => MAP[c] ?? c).join("");
  if (!/^[\u0621-\u064A]+$/.test(word)) return null;
  const length = Array.from(word).length;
  if (length < 2 || length > 15) return null;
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
const words = new Set([...(context.window.LETTER_DICTIONARY || []), ...REQUIRED_WORDS].map(normalize).filter(Boolean));

console.log("Downloading MIT-licensed Arabic word corpus...");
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
for (const word of REQUIRED_WORDS) {
  if (!words.has(normalize(word))) throw new Error("Required common word is missing: " + word);
}
const finalWords = Array.from(words).sort();
const output = "/* Generated from the MIT-licensed Arabic word corpus; see DICTIONARY-SOURCES.md. */\nwindow.LETTER_DICTIONARY = " + JSON.stringify(finalWords) + ";\n";
await writeFile(new URL("../dictionary.js", import.meta.url), output, "utf8");
console.log("Generated " + finalWords.length.toLocaleString("en") + " unique Arabic words.");
