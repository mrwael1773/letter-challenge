(function(){
"use strict";
const $=id=>document.getElementById(id);
let engine=null;
let dictionaryLoading=null;
async function ensureEngine(){
 if(engine)return engine;
 if(dictionaryLoading)return dictionaryLoading;
 dictionaryLoading=new Promise((resolve,reject)=>{
  const script=document.createElement("script");
  script.src="dictionary.js?v=20261202.1";
  script.async=true;
  script.onload=()=>{
   try{
    if(!Array.isArray(window.LETTER_DICTIONARY)||window.LETTER_DICTIONARY.length<1000000)throw new Error("قاموس اللعبة غير مكتمل.");
    engine=LetterEngine.createEngine(window.LETTER_DICTIONARY);
    resolve(engine);
   }catch(error){dictionaryLoading=null;reject(error);}
  };
  script.onerror=()=>{dictionaryLoading=null;reject(new Error("تعذر تحميل قاموس الكلمات. تحقق من اتصال الإنترنت ثم أعد المحاولة."));};
  document.head.appendChild(script);
 });
 return dictionaryLoading;
}
const screens=["home-screen","setup-screen","game-screen","handoff-screen","result-screen"];
let mode="solo",state=null,timerId=null,remaining=15,turnStarted=0,deviceTypingTimer=null;
const names={easy:"سهل",medium:"متوسط",hard:"صعب"};
function show(id){screens.forEach(s=>$(s).classList.toggle("hidden",s!==id));}
function clearTimer(){if(timerId){clearInterval(timerId);timerId=null;}if(deviceTypingTimer){clearTimeout(deviceTypingTimer);deviceTypingTimer=null;}}
function esc(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function startSetup(m){mode=m;$("setup-title").textContent=m==="solo"?"اللعب ضد لاعب افتراضي":m==="challenge"?"التحدي الفردي":"لاعبان على جهاز";$("player-one-label").classList.toggle("hidden",m!=="local");$("player-two-label").classList.toggle("hidden",m!=="local");show("setup-screen");}
async function startGame(){
 const startButton=$("start-game");
 if(startButton.disabled)return;
 startButton.disabled=true;
 const originalLabel=startButton.textContent;
 startButton.textContent="جارٍ تحميل قاموس الكلمات...";
 try{await ensureEngine();}
 catch(error){alert(error.message||"تعذر تجهيز اللعبة.");return;}
 finally{startButton.disabled=false;startButton.textContent=originalLabel;}
 const limit=Number($("time-limit").value);
 const p1=$("player-one").value.trim()||"اللاعب الأول";
 const p2=$("player-two").value.trim()||"اللاعب الثاني";
 state={mode,limit,difficulty:$("difficulty").value,players:mode==="challenge"?[{name:"أنت",score:0,hearts:3,skips:0,streak:0,correct:0,rejected:0,fastest:null,longest:0}]:[{name:mode==="solo"?"أنت":p1,score:0,hearts:3,skips:1,streak:0,correct:0,rejected:0,fastest:null,longest:0},{name:mode==="solo"?"لاعب افتراضي":p2,score:0,hearts:3,skips:1,streak:0,correct:0,rejected:0,fastest:null,longest:0}],turn:0,used:new Set(),words:[],required:null,attempts:0,aiTried:new Set(),finished:false,correctCount:0,starter:null};
 $("skip-turn").style.display=mode==="challenge"?"none":"inline-flex";
 const first=engine.opening(state.used);
 if(!first){alert("القاموس لا يحتوي كلمات افتتاحية.");return;}
 state.starter=first;state.words.push({word:first,starter:true});state.used.add(engine.inspect(first,null,new Set()).key);
 const n=engine.normalizeWord(first);state.required=engine.linkLetters(n.word);
 render();show("game-screen");beginTurn();
}
function render(){
 $("round-label").textContent="الدور "+(state.correctCount+1);
 $("difficulty-label").textContent=names[state.difficulty];
 $("players").innerHTML=state.players.map((p,i)=>'<div class="player-card '+(state.turn===i?"active":"")+'"><div><div class="player-name">'+esc(p.name)+'</div><div class="player-meta">'+p.score+' نقطة</div></div><div class="hearts">'+("♥".repeat(p.hearts))+("♡".repeat(3-p.hearts))+'</div></div>').join("");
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
 clearTimer();if(mode==="solo"&&state.turn===1)state.aiTried=new Set();remaining=state.limit;turnStarted=Date.now();updateTimer();
 timerId=setInterval(()=>{remaining=Math.max(0,remaining-0.1);updateTimer();if(remaining<=0){clearTimer();loseHeart("انتهى الوقت!");}},100);
 $("word-input").disabled=mode==="solo"&&state.turn===1;
 $("word-form").querySelector("button").disabled=$("word-input").disabled;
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
 const messages={duplicate:"هذه الكلمة استُخدمت من قبل.",wrong_letter:"الكلمة لا تبدأ بالحرف المطلوب.",not_in_dictionary:"الكلمة غير موجودة في قاموس اللعبة.",too_short:"الكلمة أقصر من الحد المسموح.",too_long:"الكلمة أطول من الحد المسموح.",non_arabic_character:"استخدم الحروف العربية فقط.",whitespace:"اكتب كلمة واحدة دون مسافات.",empty:"اكتب كلمة أولًا.",invalid_input:"إدخال غير صالح.",dead_end:"هذه الكلمة تترك السلسلة بلا كلمة تالية في القاموس الحالي."};
 $("feedback").textContent=messages[reason]||"كلمة غير مقبولة.";
 $("feedback").classList.add("error");
 if(state.attempts>=3)loseHeart("اكتملت المحاولات المرفوضة.");
 render();if(!state.finished&&state.turn===0){$("word-input").value=attempted;$("word-input").focus();}
}
function submitWord(word,fromDevice=false){
 if(state.finished)return;
 const p=state.players[state.turn],elapsed=(Date.now()-turnStarted)/1000;
 const result=engine.inspect(word,state.required,state.used,state.words.length>=10?3:2);
 if(!result.valid){reject(result.reason);return false;}
 if(result.deadEnd){reject("dead_end");return false;}
 const points=10+(elapsed<3?5:0)+(result.length>=6?3:0)+(engine.isRareStartLetter(Array.from(result.key)[0])?5:0);
 p.score+=points;p.correct++;p.streak++;p.fastest=p.fastest===null?elapsed:Math.min(p.fastest,elapsed);p.longest=Math.max(p.longest,result.length);
 if(p.streak===5){p.score+=15;p.streak=0;}
 p.score=Math.max(0,p.score);
 state.used.add(result.key);state.words.push({word:result.word,player:state.turn});state.correctCount++;
 state.required=result.nextLetters;state.attempts=0;
 if(state.correctCount%5===0)state.limit=Math.max(5,state.limit-1);
 $("feedback").classList.remove("error");$("feedback").textContent="إجابة صحيحة! +"+points+" نقطة";
 if(mode==="local"){state.turn=1-state.turn;render();clearTimer();show("handoff-screen");$("handoff-title").textContent="سلّم الجهاز إلى "+state.players[state.turn].name;$("handoff-description").textContent="أخفينا الكلمة التي أدخلها اللاعب السابق. مرّر الجهاز ثم اضغط جاهز.";return true;}
 if(mode==="challenge"){render();beginTurn();return true;}
 state.turn=state.turn===0?1:0;render();beginTurn();return true;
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
function deviceMove(){
 if(!state||state.finished||state.turn!==1)return;
 const mistakeChance=state.difficulty==="easy"?0.30:state.difficulty==="medium"?0.18:0.09;
 if(Math.random()<mistakeChance){
  const minLength=state.words.length>=10?3:2;
  const wrongWord=engine.randomCandidate(state.required,state.used,minLength,state.aiTried);
  if(wrongWord){
   state.aiTried.add(wrongWord);
   typeVirtualWord(wrongWord,()=>{
    submitWord(wrongWord,true);
    if(state&&!state.finished&&state.turn===1)deviceTypingTimer=setTimeout(deviceMove,550);
   });
  }else{
   $("feedback").classList.add("error");
   $("feedback").textContent="اللاعب الافتراضي لم يجد كلمة مناسبة...";
   deviceTypingTimer=setTimeout(()=>{if(state&&!state.finished&&state.turn===1)loseHeart("لم يتمكن اللاعب الافتراضي من إكمال دوره.");},650);
  }
  return;
 }
 let choices=engine.candidatesFor(state.required,state.used).filter(word=>Array.from(word).length>=(state.words.length>=10?3:2)&&!engine.inspect(word,state.required,state.used,state.words.length>=10?3:2).deadEnd);
 if(state.difficulty==="easy")choices=choices.filter(w=>w.length<=5);
 if(state.difficulty==="hard")choices.sort((a,b)=>engine.candidatesFor(engine.linkLetters(a),state.used).length-engine.candidatesFor(engine.linkLetters(b),state.used).length);
 if(!choices.length){loseHeart("اللاعب الافتراضي لم يجد كلمة مناسبة.");return;}
 const poolSize=state.difficulty==="easy"?Math.max(1,Math.ceil(choices.length*0.55)):state.difficulty==="medium"?Math.max(1,Math.ceil(choices.length*0.8)):Math.min(3,choices.length);
 const word=choices[Math.floor(Math.random()*Math.min(choices.length,poolSize))];
 typeVirtualWord(word,()=>submitWord(word,true));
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
$("word-form").addEventListener("submit",e=>{e.preventDefault();if(state&&(mode==="local"||state.turn===0))submitWord($("word-input").value);});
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
})();