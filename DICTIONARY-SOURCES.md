# مصادر قاموس لعبة سلسلة الحروف

## المصدر الأساسي

- المستودع: [MustafaLinux/arabic-words-list](https://github.com/MustafaLinux/arabic-words-list)
- ملف البيانات: [arabic-words.txt](https://github.com/MustafaLinux/arabic-words-list/blob/main/arabic-words.txt)
- الترخيص المعلن في المستودع: MIT.
- يذكر صاحب المصدر أن القائمة تضم نحو 3.5 مليون صيغة كلمة جُمعت من كتب عربية. كما يوضح أن القائمة قد تحتوي على أخطاء إملائية أو كلمات مدمجة أو صيغ غير مناسبة؛ لذلك لا نعاملها على أنها معجم لغوي مدقق بالكامل. ويُضاف إلى ذلك قاموس أساسي إلزامي للكلمات الفصيحة الشائعة التي يجب ألا تُرفض بسبب نقص المصدر.

## بناء قاموس اللعبة

يستهدف سكربت `scripts/build-dictionary.mjs` إنشاء **1,000,000 كلمة عربية فريدة على الأقل**. ويُطبّق الخطوات التالية:

1. بدء البناء بالمفردات الأساسية الإلزامية فقط، دون إعادة استخدام ملف `dictionary.js` الناتج من بناء سابق.
2. إزالة التشكيل والتطويل وتوحيد أشكال الألف والألف المقصورة والياء والكاف الفارسية.
3. قبول الكلمات العربية المكونة من حرفين إلى 15 حرفًا، ورفض المسافات والأرقام والمحارف غير العربية.
4. إزالة الكلمات المكررة بعد التطبيع.
5. إضافة الكلمات العربية المؤهلة والفريدة من مصدر MIT الأساسي، مع الإبقاء على المفردات الأساسية الإلزامية.
6. إيقاف البناء إذا لم يصل العدد الفعلي إلى مليون كلمة، أو غابت كلمة أساسية مثل «نار» أو «برج» أو «رزق» أو «روح».

تُشغّل GitHub Actions عملية البناء والاختبارات قبل نشر الموقع. ويُنشأ ملف القاموس النهائي أثناء عملية البناء ويُضمّن في حزمة GitHub Pages المنشورة؛ لذلك يجب التأكد من نجاح خطوة النشر نفسها، وليس الاكتفاء بنجاح الاختبارات.

**مراجعة الجودة:** يُعاد بناء القاموس من المصدر المعلن والكلمات الأساسية فقط، ولا يُعاد استخدام `dictionary.js` الناتج من بناء سابق كمصدر؛ وذلك لمنع بقاء الضوضاء القديمة تلقائيًا. توجد استثناءات إملائية ضيقة وموثقة في محرك التحقق، ويجب ألا تُضاف إليها كلمة إلا بعد مراجعة لغوية واضحة. من أمثلتها رفض «ضحوه» بوصفها تهجئة خاطئة للكلمة المقصودة «ضحوة»، مع إبقاء «ضحوة» مقبولة.

### تدقيق مصدر لغوي مستقل

- المصدر قيد التدقيق: [Arabic WordNet 4.0](https://github.com/Salah-Sal/arabic-wordnet-v4)، نسخة مثبتة على commit `a944cd63e6c6ddd083bbde82b68fd5af16dd1b54`.
- الترخيص المعلن: CC BY 4.0، مع ضرورة إسناد Arabic WordNet 4.0 (Salah Abdo) وOpen English WordNet وPrinceton WordNet وفق ملف `NOTICE`.
- يضم الإصدار 120,630 مجموعة دلالية، ويحتوي على ترجمات عربية مولدة بمساعدة الذكاء الاصطناعي؛ لذلك لا نعدّه وحده حكمًا لغويًا بشريًا نهائيًا.
- يفحص `scripts/audit-dictionary-sources.mjs` تداخل المفردات بينه وبين المصدر الحالي، ويعرض عينة من كلمات المصدر الحالي غير المتقاطعة. هذه خطوة قياس فقط؛ لم يُستخدم المصدر بعد لتصفية القاموس المنشور.
- أظهر التدقيق الأولي 35,940 مفردة/صيغة بعد التطبيع من WordNet، منها 27,992 متقاطعة مع المصدر الحالي. لا يكفي هذا المصدر وحده لتحقيق هدف 100 ألف كلمة. كما أن عدم ظهور كلمة في WordNet لا يعني أنها خاطئة.
- أُكدت صحة كلمات تراثية قد تبدو غير مألوفة مثل «ضغيغ» و«ثعد» بالرجوع إلى [المعجم العربي الجامع – الضغيغ](https://www.arabicterminology.com/content/الضغيغ) و[المعجم العربي الجامع – الثعد](https://www.arabicterminology.com/content/الثعد). أُضيفتا إلى الكلمات الإلزامية والاختبارات حتى لا تُستبعد الكلمات النادرة الصحيحة بسبب غرابتها.
- أضيف تدقيق [MURAD](https://huggingface.co/datasets/riotu-lab/MURAD)، وهو مورد يضم 96,243 زوجًا من المصطلحات والتعريفات من 17 مرجعًا متعدد المجالات، بترخيص معلن CC BY 4.0. يتضمن مصادر لغوية وشرعية وعلمية، وتختلف طريقة الاستخراج بين النص المباشر وOCR وإعادة البناء الآلي؛ لذلك يُستخدم حاليًا لقياس التغطية واكتشاف مفردات إضافية فقط، ولا تُقبل كل مصطلحاته تلقائيًا في اللعبة.
- نسخة ملف MURAD مثبتة في سكربت التدقيق على commit `f213de3eb3addea2fec60463b3fcfb39df28789d` لضمان قابلية تكرار النتائج. ينسب المشروع البيانات إلى Sibaee وآخرين (2026)، مع رابط مجموعة البيانات وورقتها.
- لن نغيّر سياسة قبول الكلمات إلى تقاطع المصادر أو نستبدل القاموس الواسع قبل قياس عدد الكلمات الفريدة الناتج وفحص الكلمات الشائعة التي قد تُفقد.

**تنبيه لغوي:** بلوغ مليون مدخل لا يعني أن كل مدخل مفردة معيارية شائعة أو صحيحة في كل سياق. المصدر واسع، لكنه يتضمن صيغًا صرفية ونادرة واحتمالًا من الضوضاء. سنواصل تحسين التغطية مع المحافظة على فحص الكلمات الأساسية وعدم الادعاء بأن القاموس يحوي كل كلمات العربية.

## إشعار ترخيص MIT

Copyright (c) 2021 Mustafa

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

## سياسة اللهجات وجودة المصادر

- تعتمد اللعبة العربية الفصحى والكلمات العربية العامة، ولا تستورد قوائم اللهجات المحلية.
- لا يُستخدم مصدر اللهجة الإماراتية Gahwa، ولا قائمة اللهجات المختلطة (DA) في CAMeL ضمن قاموس اللعبة.
- يوجد مصدر بحثي منفصل للكلمات العربية الفصحى الحديثة (MSA) ضمن [CAMeL Arabic Frequency Lists](https://github.com/CAMeL-Lab/Camel_Arabic_Frequency_Lists). لم يُدمج بعد؛ لأن ترخيصه CC BY-SA 4.0 ويتطلب إسنادًا والالتزام بشروط المشاركة بالمثل، كما أن قائمة التواتر قد تحتوي على صيغ نادرة أو ضوضاء لغوية. لن يُدمج إلا بعد مراجعة الترخيص وطريقة الترشيح واختبار عينة من الكلمات.
- لا تُعد زيادة عدد المداخل دليلًا كافيًا على جودتها؛ يجب الحفاظ على الكلمات الشائعة والفصيحة، واختبارها صراحةً، وعدم استبعاد كلمة صحيحة لمجرد غيابها عن مصدر واحد.

