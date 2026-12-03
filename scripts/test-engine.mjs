import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const source = await readFile(new URL("../engine.js", import.meta.url), "utf8");
const dictionarySource = await readFile(new URL("../dictionary.js", import.meta.url), "utf8");
const context = { window: {} };
vm.runInNewContext(source, context, { filename: "engine.js" });
vm.runInNewContext(dictionarySource, context, { filename: "dictionary.js" });
const E = context.window.LetterEngine;
const words = context.window.LETTER_DICTIONARY;
const cases = [];
function test(name, fn) {
  try { fn(); cases.push({ name, ok: true }); }
  catch (error) { cases.push({ name, ok: false, error: error.message }); }
}
test("توحيد أشكال الألف", () => assert.equal(E.normalizeWord("إِبْرَاهِيم").word, "ابراهيم"));
test("حذف التشكيل والتطويل", () => assert.equal(E.normalizeWord("مـُحَمَّد").word, "محمد"));
test("توحيد الألف المقصورة", () => assert.equal(E.normalizeWord("هدى").word, "هدي"));
test("رفض المسافة الداخلية", () => assert.equal(E.normalizeWord("بيت كبير").reason, "whitespace"));
test("رفض الأرقام", () => assert.equal(E.normalizeWord("بيت1").reason, "non_arabic_character"));
test("قبول الكلمات الصحيحة المكونة من حرفين", () => { for (const word of ["رب","يد","دم","فم","من","في"]) assert.equal(E.normalizeWord(word).valid, true, word); });
test("قبول كلمة روح", () => assert.equal(E.normalizeWord("روح").valid, true));
test("قبول مفردات عربية أساسية إضافية", () => { for (const word of ["أب","أم","أخ","حب","حق","حر","بر","برج","رزق","سر","جد","عم","ابن","بنت","امرأة","شخص","ناس","قوم","أهل","وطن","بلد","أرض","نور","ضوء","ظل","وجه","أذن","رأس","عقل","نفس","فكر","قول","فعل","كتب","قرأ","ذهب","جاء","جلس","قام","نام","أكل","شرب","لعب","مشى","سمع","نظر","عرف","فهم","درس","صنع","فتح","دخل","خرج","رجع","سأل","حمل","وضع","ترك","كره","فرح","حزن","ضحك","بكى","أمل","خير","شر","سلام","أمان"]) assert.equal(E.normalizeWord(word).valid, true, word); });
test("تطبيق الحد الأدنى بعد الكلمة العاشرة", () => assert.equal(E.createEngine(["رب"]).inspect("رب",null,new Set(),3).reason, "too_short"));
test("قبول الكلمات الثنائية المستثناة", () => assert.equal(E.normalizeWord("يد").valid, true));
test("حد 15 حرفًا", () => assert.equal(E.normalizeWord("ابجدهوزحطيكلمنس").valid, true));
test("رفض أكثر من 15 حرفًا", () => assert.equal(E.normalizeWord("ابجدهوزحطيكلمنسعف").reason, "too_long"));
test("التاء المربوطة تقبل الهاء والتاء", () => assert.deepEqual(Array.from(E.linkLetters("مدرسة")), ["ه","ت"]));
test("الهمزة الأخيرة تربط بالحرف السابق", () => assert.deepEqual(Array.from(E.linkLetters("شيء")), ["ي"]));
test("الهمزة على نبرة تربط بالحرف السابق", () => assert.deepEqual(Array.from(E.linkLetters("شاطئ")), ["ط"]));
test("الهمزة على واو تربط بالحرف السابق", () => assert.deepEqual(Array.from(E.linkLetters("تباطؤ")), ["ط"]));
test("حذف أل عند وجود الكلمة الأصلية فقط", () => assert.equal(E.rootKey("القمر", new Set(["قمر"])), "قمر"));
test("عدم حذف أل إذا بقي حرفان", () => assert.equal(E.rootKey("الله", new Set(["له"])), "الله"));
test("حرف السلسلة يُحسب من بداية الكلمة المكتوبة لا من جذرها", () => {
  const engine = E.createEngine(["القمر","قمر","رمل"]);
  assert.equal(engine.inspect("القمر",["ا"],new Set()).valid,true);
  assert.equal(engine.inspect("القمر",["ق"],new Set()).reason,"wrong_letter");
});
test("عدم دمج التاء المربوطة والهاء", () => assert.notEqual(E.normalizeWord("مدرسة").word, E.normalizeWord("مدرسه").word));
test("قبول كلمة موجودة في القاموس", () => assert.equal(E.createEngine(["قمر","رمل"]).inspect("قمر",null,new Set()).valid, true));
test("رفض كلمة غير موجودة", () => assert.equal(E.createEngine(["قمر"]).inspect("نجم",null,new Set()).reason, "not_in_dictionary"));
test("رفض تهجئة موثقة خاطئة مع قبول الصيغة الصحيحة", () => {
  const engine = E.createEngine(["ضحوه","ضحوة","رمل"]);
  assert.equal(engine.inspect("ضحوه",null,new Set()).reason, "known_misspelling");
  assert.equal(engine.inspect("ضحوة",null,new Set()).valid, true);
});

test("رفض صيغ مشوهة معروفة من عينة corpus", () => {
  const engine = E.createEngine(words);
  for (const word of ["الراان","الرججل","جعذذا","كثيراوانا","باكاستان"]) {
    assert.equal(engine.inspect(word,null,new Set()).reason, "known_misspelling", word);
  }
});
\ntest("قبول كلمة نار من القاموس الفعلي", () => assert.equal(E.createEngine(words).inspect("نار",null,new Set()).valid, true));
test("قبول كلمتي برج ورزق من القاموس الفعلي", () => {
  const engine = E.createEngine(words);
  for (const word of ["برج","رزق"]) assert.equal(engine.inspect(word,null,new Set()).valid, true, word);
});
test("قبول كلمات عربية شائعة أساسية بما فيها الكلمات القصيرة", () => {
  const engine = E.createEngine(words);
  for (const word of ["رب","روح","هرة","ضحوة","ضغيغ","ثعد","يد","دم","فم","من","في","نار","برج","رزق","قمر","كتاب","رمل","لبن","نجم","شمس","نهر","ورد","باب"]) {
    assert.equal(engine.inspect(word,null,new Set()).valid, true, word);
  }
});
test("قاموس اللعبة يحتوي على مليون كلمة على الأقل", () => assert.ok(words.length >= 1000000, "dictionary has " + words.length));
test("رفض حرف بداية خاطئ", () => assert.equal(E.createEngine(["قمر"]).inspect("قمر",["ر"],new Set()).reason, "wrong_letter"));
test("رفض التكرار بعد التطبيع", () => assert.equal(E.createEngine(["قمر"]).inspect("قمر",null,new Set(["قمر"])).reason, "duplicate"));
test("اختيار خطأ افتراضي من فهرس الحروف دون حرف البداية المطلوب", () => {
  const engine = E.createEngine(["قمر","رمل","لبن"]);
  const candidate = engine.randomCandidate(["ق"],new Set(),2,new Set(),()=>0);
  assert.equal(candidate,"رمل");
  assert.equal(["ق"].includes(Array.from(candidate)[0]),false);
});
test("عدم اختيار كلمة مستخدمة أو مستبعدة للاعب الافتراضي", () => {
  const engine = E.createEngine(["قمر","رمل"]);
  assert.equal(engine.randomCandidate(["ق"],new Set(["رمل"]),2,new Set(),()=>0),null);
  assert.equal(engine.randomCandidate(["ق"],new Set(),2,new Set(["رمل"]),()=>0),null);
});
test("نهاية لها امتداد صالح", () => assert.equal(E.createEngine(["قمر","رمل"]).inspect("قمر",null,new Set()).deadEnd, false));
test("لا تعتبر الكلمة الثنائية امتدادًا بعد الحد العاشر", () => assert.equal(E.createEngine(["قمر","رب"]).inspect("قمر",null,new Set(),3).deadEnd, true));

test("تغطية مفردات فصيحة شائعة إضافية في القاموس الفعلي", () => {
  const engine = E.createEngine(words);
  for (const word of ["إنسان","أخلاق","معرفة","معلومة","ثقافة","حضارة","تاريخ","جغرافيا","كلمة","جملة","اسم","معنى","بيت","دار","مدينة","قرية","دولة","جسر","مدرسة","جامعة","مستشفى","طبيب","جسم","رئة","معدة","لسان","قدم","محيط","بحيرة","غابة","نبات","ثمرة","حيوان","طائر","نحلة","طعام","قمح","أرز","لحم","جبن","خضروات","ربيع","صيف","خريف","شتاء","عاصفة","سحاب","لهب","صدى","سعادة","سرور","محبة","صداقة","كرامة","أمانة","وفاء","عدالة","وظيفة","تجارة","نقود","قطار","طائرة","سفينة","ميناء","حاسوب","مفتاح","مصباح","معطف","قماش","زجاج","صخور","معدن","تفكير","تعلم","إبداع","اكتشاف","اختيار","قرار","بداية","نهاية","مساعدة","فرصة","خطة","مشروع","مسافة","مساحة","ارتفاع","اتجاه","قريب","بعيد","سريع","صحيح","مفيد","ضروري"]) {
    assert.equal(engine.inspect(word,null,new Set()).valid, true, word);
  }
});


test("رفض تكرار الكلمة بصيغة أل", () => {
  const engine = E.createEngine(["كتاب","الكتاب","باب"]);
  assert.equal(engine.inspect("الكتاب",["ا"],new Set(["كتاب"])).reason,"duplicate");
});
test("استبعاد صيغ أل المكررة من مرشحي اللعب", () => {
  const engine = E.createEngine(["كتاب","الكتاب"]);
  assert.deepEqual(Array.from(engine.candidatesFor(["ا"],new Set(["كتاب"]))),[]);
  assert.equal(engine.randomCandidate(["ك"],new Set(["كتاب"]),2,new Set(),()=>0),null);
});
test("احتساب صيغ أل المكررة عند كشف نهاية السلسلة", () => {
  const engine = E.createEngine(["سماء","كتاب","الكتاب"]);
  assert.equal(engine.inspect("سماء",null,new Set(["كتاب"])).deadEnd,true);
});

const failed = cases.filter(x => !x.ok);
for (const item of cases) console.log((item.ok ? "PASS " : "FAIL ") + item.name + (item.error ? " — " + item.error : ""));
console.log("\n" + (cases.length - failed.length) + "/" + cases.length + " tests passed");
if (failed.length) process.exitCode = 1;
