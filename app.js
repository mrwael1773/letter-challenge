(function(){
"use strict";
const $=id=>document.getElementById(id);
let engine=null;
let dictionaryLoading=null;
const DICTIONARY_CACHE="letter-challenge-dictionary-v1";
function openDictionaryDB(){
 return new Promise((resolve,reject)=>{
  if(!("indexedDB" in window)){resolve(null);return;}
  const request=indexedDB.open(DICTIONARY_CACHE,1);
  request.onupgradeneeded=()=>{if(!request.result.objectStoreNames.contains("shards"))request.result.createObjectStore("shards");};
  request.onsuccess=()=>resolve(request.result);
  request.onerror=()=>resolve(null);
 });
}
let dictionaryDBPromise=null;
async function cachedShard(key){
 if(!dictionaryDBPromise)dictionaryDBPromise=openDictionaryDB();
 const db=await dictionaryDBPromise;if(!db)return null;
 return new Promise(resolve=>{
  try{const request=db.transaction("shards","readonly").objectStore("shards").get(key);request.onsuccess=()=>resolve(Array.isArray(request.result)?request.result:null);request.onerror=()=>resolve(null);}
  catch(_){resolve(null);}
 });
}
async function saveShard(key,words){
 if(!dictionaryDBPromise)dictionaryDBPromise=openDictionaryDB();
 const db=await dictionaryDBPromise;if(!db)return;
 await new Promise(resolve=>{
  try{const tx=db.transaction("shards","readwrite");tx.objectStore("shards").put(words,key);tx.oncomplete=()=>resolve();tx.onerror=()=>resolve();tx.onabort=()=>resolve();}
  catch(_){resolve();}
 });
}
async function ensureEngine(){
 if(engine)return engine;
 if(dictionaryLoading)return dictionaryLoading;
 dictionaryLoading=(async()=>{
  const response=await fetch("dictionary-shards/index.json");
  if(!response.ok)throw new Error("تعذر تحميل فهرس قاموس الكلمات.");
  const manifest=await response.json();
  if(Number(manifest.total_words)<1000000||!manifest.shards)throw new Error("قاموس اللعبة غير مكتمل.");
  engine=LetterEngine.createShardedEngine(manifest,async letter=>{
   const hex=Array.from(letter)[0].codePointAt(0).toString(16).padStart(4,"0");
   const cached=await cachedShard(hex);
   if(cached)return cached;
   const result=await fetch("dictionary-shards/"+hex+".json");
   if(!result.ok)throw new Error("تعذر تحميل كلمات الحرف "+letter+". تحقق من الاتصال ثم أعد المحاولة.");
   const words=await result.json();
   saveShard(hex,words).catch(()=>{});
   return words;
  });
  return engine;
 })().catch(error=>{dictionaryLoading=null;engine=null;throw error;});
 return dictionaryLoading;
}
const screens=["home-screen","setup-screen","game-screen","handoff-screen","result-screen"];
let mode="solo",state=null,timerId=null,remaining=15,turnStarted=0,deviceTypingTimer=null,checkingWord=false;
const names={easy:"سهل",medium:"متوسط",hard:"صعب"};
function show(id){screens.forEach(s=>$(s).classList.toggle("hidden",s!==id));}
function clearTimer(){if(timerId){clearInterval(timerId);timerId=null;}if(deviceTypingTimer){clearTimeout(deviceTypingTimer);deviceTypingTimer=null;}}
function esc(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function startSetup(m){mode=m;$("setup-title").textContent=m==="solo"?"اللعب ضد لاعب افتراضي":m==="challenge"?"التحدي الفردي":"لاعبان على جهاز";$("player-one-label").classList.toggle("hidden",m!=="local");$("player-two-label").classList.toggle("hidden",m!=="local");show("setup-screen");}
function startGame(){
 const startButton=$("start-game");
 if(startButton.disabled)return;
 startButton.disabled=true;
 const limit=Number($("time-limit").value);
 const p1=$("player-one").value.trim()||"اللاعب الأول";
 const p2=$("player-two").value.trim()||"اللاعب الثاني";
 state={mode,limit,difficulty:$("difficulty").value,players:mode==="challenge"?[{name:"أنت",score:0,hearts:3,skips:0,streak:0,correct:0,rejected:0,fastest:null,longest:0}]:[{name:mode==="solo"?"أنت":p1,score:0,hearts:3,skips:1,streak:0,correct:0,rejected:0,fastest:null,longest:0},{name:mode==="solo"?"لاعب افتراضي":p2,score:0,hearts:3,skips:1,streak:0,correct:0,rejected:0,fastest:null,longest:0}],turn:0,used:new Set(),words:[],required:null,attempts:0,aiTried:new Set(),finished:false,correctCount:0,starter:null};
 $("skip-turn").style.display=mode==="challenge"?"none":"inline-flex";
 const first="قمر";
 state.starter=first;state.words.push({word:first,starter:true});state.used.add(first);
 state.required=LetterEngine.linkLetters(first);
 render();show("game-screen");beginTurn();startButton.disabled=false;
 if(!engine)ensureEngine().then(()=>{if(state&&!state.finished)engine.preloadLetters(state.required);}).catch(error=>{$("feedback").textContent=error.message||"تعذر الاتصال بقاموس الكلمات.";});
}
function render(){
 $("round-label").textContent="الدور "+(state.correctCount+1);
 $("difficulty-label").textContent=names[state.difficulty];
 const humanTurn=mode!=="solo"||state.turn===0;
 $("players").innerHTML=state.players.map((p,i)=>'<div class="player-card '+(state.turn===i?"active":"inactive")+(state.turn===i?" turn-owner":"")+'"><div><div class="player-name">'+esc(p.name)+'</div><div class="player-meta">'+p.score+' نقطة</div></div><div class="hearts">'+("♥".repeat(p.hearts))+("♡".repeat(3-p.hearts))+'</div></div>').join("");
 $("turn-status").classList.toggle("is-yours",humanTurn);
 $("turn-status").classList.toggle("is-opponent",!humanTurn);
 $("turn-status").innerHTML=humanTurn?'<span class="turn-status-icon" aria-hidden="true">●</span><strong>دورك الآن — اكتب كلمتك</strong>':'<span class="turn-status-icon" aria-hidden="true">◷</span><strong>دور الخصم الآن</strong>';
 $("word-form").classList.toggle("hidden",!humanTurn);
 $("opponent-wait").classList.toggle("hidden",humanTurn);
 $("required-letter").textContent=state.required.join(" / ");
 $("last-word").textContent=state.words[state.words.length-1]?.word||"";
 $("starter-note").textContent=state.words.length===1?"الكلمة الافتتاحية لا تحتسب ضمن النقاط أو عداد الوقت.":"";
 $("attempts").textContent="المحاولات المرفوضة: "+state.attempts+"/3";
 $("skip-count").textContent=state.players[state.turn].skips;
 $("word-count").textContent=state.words.length+" كلمة";
 $("word-history").innerHTML=state.words.map((w,i)=>'<span class="word-chip">'+esc(w.word)+(w.starter?'<b>بداية</b>':'')+'</span>').join("");
 $("word-input").value="";
}
function beginTurn(){
 clearTimer();if(state&&state.required){if(engine)engine.preloadLetters(state.required);else ensureEngine().then(()=>{if(state&&!state.finished)engine.preloadLetters(state.required);}).catch(()=>{});}if(mode==="solo"&&state.turn===1)state.aiTried=new Set();remaining=state.limit;turnStarted=Date.now();updateTimer();
 timerId=setInterval(()=>{remaining=Math.max(0,remaining-0.1);updateTimer();if(remaining<=0){clearTimer();loseHeart("انتهى الوقت!");}},100);
 const humanTurn=mode!=="solo"||state.turn===0;
 $("word-form").classList.toggle("hidden",!humanTurn);
 $("opponent-wait").classList.toggle("hidden",humanTurn);
 $("word-input").disabled=!humanTurn;
 $("word-form").querySelector("button").disabled=!humanTurn;
 $("skip-turn").disabled=state.players[state.turn].skips<1||$("word-input").disabled;
 if(!$("word-input").disabled)$("word-input").focus();
 else { $("feedback").classList.remove("error"); $("feedback").textContent="اللاعب الافتراضي يفكر ويكتب..."; deviceTypingTimer=setTimeout(deviceMove,900+Math.floor(Math.random()*650)); }
}
function updateTimer(){
 $("timer").textContent=Math.ceil(remaining);
 $("timer-bar").style.width=(remaining/state.limit*100)+"%";
 $("timer-bar").style.background=remaining<=5?"var(--red)":"var(--mint)";
}
function reject(reason){
 const attempted=$("word-input").value;const p=state.players[state.turn];p.rejected++;state.attempts++;
 const messages={duplicate:"هذه الكلمة استُخدمت من قبل.",wrong_letter:"الكلمة لا تبدأ بالحرف المطلوب.",not_in_dictionary:"الكلمة غير موجودة في قاموس اللعبة.",known_misspelling:"هذه الصيغة غير صحيحة إملائيًا. راجع تهجئة الكلمة.",too_short:"الكلمة أقصر من الحد المسموح.",too_long:"الكلمة أطول من الحد المسموح.",non_arabic_character:"استخدم الحروف العربية فقط.",whitespace:"اكتب كلمة واحدة دون مسافات.",empty:"اكتب كلمة أولًا.",invalid_input:"إدخال غير صالح.",dead_end:"هذه الكلمة تترك السلسلة بلا كلمة تالية في القاموس الحالي."};
 $("feedback").textContent=messages[reason]||"كلمة غير مقبولة.";
 $("feedback").classList.add("error");
 if(state.attempts>=3)loseHeart("اكتملت المحاولات المرفوضة.");
 render();if(!state.finished&&state.turn===0){$("word-input").value=attempted;$("word-input").focus();}
}
async function submitWord(word,fromDevice=false){
 if(!state||state.finished||checkingWord)return;
 checkingWord=true;
 const checkedTurn=state.turn,checkedTurnStarted=turnStarted,checkStartedAt=Date.now();
 if(timerId){clearInterval(timerId);timerId=null;}
 const formButton=$("word-form").querySelector("button");
 if(formButton)formButton.disabled=true;
 $("feedback").classList.remove("error");$("feedback").textContent="جارٍ التحقق من الكلمة...";
 try{
  if(!engine)await ensureEngine();
  const p=state.players[state.turn],elapsed=(Date.now()-turnStarted)/1000;
  const result=await engine.inspect(word,state.required,state.used,state.words.length>=10?3:2);
  if(!result.valid){reject(result.reason);return false;}
  if(result.deadEnd){reject("dead_end");return false;}
  const points=10+(elapsed<3?5:0)+(result.length>=6?3:0)+(engine.isRareStartLetter(Array.from(result.key)[0])?5:0);
  p.score+=points;p.correct++;p.streak++;p.fastest=p.fastest===null?elapsed:Math.min(p.fastest,elapsed);p.longest=Math.max(p.longest,result.length);
  if(p.streak===5){p.score+=15;p.streak=0;}
  p.score=Math.max(0,p.score);
  state.used.add(result.key);state.words.push({word:result.word,player:state.turn});state.correctCount++;
  state.required=result.nextLetters;state.attempts=0;engine.preloadLetters(state.required);
  if(state.correctCount%5===0)state.limit=Math.max(5,state.limit-1);
  $("feedback").classList.remove("error");$("feedback").textContent="إجابة صحيحة! +"+points+" نقطة";
  if(mode==="local"){state.turn=1-state.turn;render();clearTimer();show("handoff-screen");$("handoff-title").textContent="سلّم الجهاز إلى "+state.players[state.turn].name;$("handoff-description").textContent="أخفينا الكلمة التي أدخلها اللاعب السابق. مرّر الجهاز ثم اضغط جاهز.";return true;}
  if(mode==="challenge"){render();beginTurn();return true;}
  state.turn=state.turn===0?1:0;render();beginTurn();return true;
 }catch(error){
  $("feedback").textContent=error.message||"تعذر التحقق من الكلمة. أعد المحاولة.";
  $("feedback").classList.add("error");
  return false;
 }finally{
  checkingWord=false;
  if(formButton&&state&&!state.finished&&!(mode==="solo"&&state.turn===1))formButton.disabled=false;
  if(state&&!state.finished&&state.turn===checkedTurn&&turnStarted===checkedTurnStarted){
   turnStarted+=Date.now()-checkStartedAt;
   timerId=setInterval(()=>{remaining=Math.max(0,remaining-0.1);updateTimer();if(remaining<=0){clearTimer();loseHeart("انتهى الوقت!");}},100);
  }
 }
}
function loseHeart(message){
 if(state.finished)return;clearTimer();
 const p=state.players[state.turn];p.hearts=Math.max(0,p.hearts-1);p.streak=0;
 $("feedback").textContent=message+" خسرت قلبًا.";
 if(p.hearts===0){finish(mode==="solo"?(state.turn===0?"انتهى التحدي":"أحسنت!"):(state.turn===0?state.players[1].name:state.players[0].name)+" فاز!");return;}
 state.attempts=0;state.turn=(mode==="solo"||mode==="challenge")?0:1-state.turn;render();
 if(mode==="local"){show("handoff-screen");$("handoff-title").textContent="سلّم الجهاز إلى "+state.players[state.turn].name;$("handoff-description").textContent="انتهى الدور. الحرف المطلوب ما زال كما هو.";return;}
 beginTurn();
}
function typeVirtualWord(word,onComplete){
 const letters=Array.from(word);let index=0;
 const writeNext=()=>{
  if(!state||state.finished||state.turn!==1)return;
  index++;
  $("feedback").classList.remove("error");
  $("feedback").textContent="اللاعب الافتراضي يكتب: "+letters.slice(0,index).join("");
  if(index<letters.length)deviceTypingTimer=setTimeout(writeNext,170+Math.floor(Math.random()*100));
  else deviceTypingTimer=setTimeout(()=>{if(state&&!state.finished&&state.turn===1)onComplete();},260);
 };
 writeNext();
}
async function deviceMove(){
 if(!state||state.finished||state.turn!==1)return;
 const mistakeChance=state.difficulty==="easy"?0.30:state.difficulty==="medium"?0.18:0.09;
 if(Math.random()<mistakeChance){
  const minLength=state.words.length>=10?3:2;
  const wrongWord=await engine.randomCandidate(state.required,state.used,minLength,state.aiTried);
  if(wrongWord){
   state.aiTried.add(wrongWord);
   typeVirtualWord(wrongWord,async()=>{
    await submitWord(wrongWord,true);
    if(state&&!state.finished&&state.turn===1)deviceTypingTimer=setTimeout(deviceMove,550);
   });
  }else{
   $("feedback").classList.add("error");
   $("feedback").textContent="اللاعب الافتراضي لم يجد كلمة مناسبة...";
   deviceTypingTimer=setTimeout(()=>{if(state&&!state.finished&&state.turn===1)loseHeart("لم يتمكن اللاعب الافتراضي من إكمال دوره.");},650);
  }
  return;
 }
 let candidates=await engine.sampleCandidatesFor(state.required,state.used,80);
 if(state.difficulty==="easy")candidates=candidates.filter(w=>Array.from(w).length<=5);
 if(state.difficulty==="hard")candidates.sort((a,b)=>Array.from(b).length-Array.from(a).length);
 const choices=[];
 const maxChecks=Math.min(candidates.length,80);
 for(let i=0;i<maxChecks;i++){
  const candidate=candidates[i];
  if(Array.from(candidate).length<(state.words.length>=10?3:2))continue;
  const check=await engine.inspect(candidate,state.required,state.used,state.words.length>=10?3:2);
  if(check.valid&&!check.deadEnd){choices.push(candidate);if(choices.length>=20)break;}
 }
 if(!choices.length){loseHeart("اللاعب الافتراضي لم يجد كلمة مناسبة.");return;}
 const poolSize=state.difficulty==="easy"?Math.max(1,Math.ceil(choices.length*0.55)):state.difficulty==="medium"?Math.max(1,Math.ceil(choices.length*0.8)):Math.min(3,choices.length);
 const word=choices[Math.floor(Math.random()*Math.min(choices.length,poolSize))];
 typeVirtualWord(word,async()=>{await submitWord(word,true);});
}
function finish(title){
 clearTimer();state.finished=true;
 const winner=mode==="local"?title:title;
 $("result-title").textContent=winner;
 $("result-subtitle").textContent=mode==="solo"?"وصلت إلى نهاية الجولة. حاول تحطيم نتيجتك!":"نتيجة المباراة النهائية";
 const total=state.words.filter(w=>!w.starter).length;
 $("result-stats").innerHTML='<div class="stat-card"><strong>'+total+'</strong><span>كلمة صحيحة</span></div><div class="stat-card"><strong>'+state.players[0].score+'</strong><span>نقاط '+esc(state.players[0].name)+'</span></div>'+(state.players[1]?'<div class="stat-card"><strong>'+state.players[1].score+'</strong><span>نقاط '+esc(state.players[1].name)+'</span></div>':'');
 const best=Math.max(...state.players.map(player=>player.score));
 try{const old=Number(localStorage.getItem("letterChallengeBest")||0);localStorage.setItem("letterChallengeBest",String(Math.max(old,best)));}catch(e){}
 show("result-screen");
}
$("word-form").addEventListener("submit",e=>{e.preventDefault();if(state&&(mode==="local"||state.turn===0))void submitWord($("word-input").value);});
$("skip-turn").addEventListener("click",()=>{
 if(!state||state.finished||mode==="challenge")return;const p=state.players[state.turn];if(!p.skips)return;
 p.skips--;p.streak=0;state.turn=1-state.turn;state.attempts=0;render();
 if(mode==="local"){clearTimer();show("handoff-screen");$("handoff-title").textContent="سلّم الجهاز إلى "+state.players[state.turn].name;$("handoff-description").textContent="تم استخدام التخطي المجاني. حرف البداية لم يتغير.";return;}
 beginTurn();
});
$("ready-next").addEventListener("click",()=>{show("game-screen");render();beginTurn();});
$("start-game").addEventListener("click",startGame);
$("play-again").addEventListener("click",()=>startSetup(mode));
document.querySelectorAll("[data-mode]").forEach(b=>b.addEventListener("click",()=>startSetup(b.dataset.mode)));
document.querySelectorAll('[data-action="home"]').forEach(b=>b.addEventListener("click",()=>{clearTimer();show("home-screen");}));
document.querySelector('[data-action="confirm-exit"]').addEventListener("click",()=>{if(confirm("هل تريد إنهاء الجولة والعودة للرئيسية؟")){clearTimer();show("home-screen");}});
ensureEngine().catch(()=>{});
})();