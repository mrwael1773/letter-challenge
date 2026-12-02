(function(global){
"use strict";
const DIACRITICS=/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g;
const TATWEEL=/\u0640/g;
const MAP={"أ":"ا","إ":"ا","آ":"ا","ٱ":"ا","ى":"ي","ی":"ي","ک":"ك"};

function normalizeWord(input){
 if(typeof input!=="string")return{valid:false,reason:"invalid_input"};
 const trimmed=input.trim();
 if(!trimmed)return{valid:false,reason:"empty"};
 if(/\s/.test(trimmed))return{valid:false,reason:"whitespace"};
 const word=Array.from(trimmed.replace(DIACRITICS,"").replace(TATWEEL,""),c=>MAP[c]??c).join("");
 if(!/^[\u0621-\u064A]+$/.test(word))return{valid:false,reason:"non_arabic_character"};
 const length=Array.from(word).length;
 if(length<2)return{valid:false,reason:"too_short"};
 if(length>15)return{valid:false,reason:"too_long"};
 return{valid:true,word,length};
}
function rootKey(word,dictionary){
 if(!word)return null;
 if(word.startsWith("ال")){
  const rest=word.slice(2);
  if(Array.from(rest).length>=3&&dictionary.has(rest))return rest;
 }
 return word;
}
function linkLetters(word){
 const a=Array.from(word);if(!a.length)return[];
 const last=a[a.length-1];
 if(last==="ة")return["ه","ت"];
 if(["ء","ئ","ؤ"].includes(last))return a.length>=2?[a[a.length-2]]:[];
 return[last];
}
function createDictionary(words){
 const entries=new Map();
 for(const raw of words||[]){
  const n=normalizeWord(raw);
  if(n.valid)entries.set(n.word,{word:n.word,key:n.word});
 }
 const keys=new Set(entries.keys());
 return{entries,keys,has:key=>keys.has(key),size:keys.size};
}
function createEngine(words){
 const dictionary=createDictionary(words);
 const counts=new Map();
 const byFirst=new Map();
 for(const key of dictionary.keys){
  const first=Array.from(key)[0];
  counts.set(first,(counts.get(first)||0)+1);
  if(!byFirst.has(first))byFirst.set(first,[]);
  byFirst.get(first).push(key);
 }
 function candidatesFor(letters,used){
  const result=[];
  const seen=new Set();
  for(const letter of letters||[]){
   for(const candidate of byFirst.get(letter)||[]){
    const key=rootKey(candidate,dictionary.keys);
    if(!used.has(key)&&!seen.has(key)){seen.add(key);result.push(candidate);}
   }
  }
  return result;
 }
 function inspect(input,required,used,minLength=2){
  const n=normalizeWord(input);
  if(!n.valid)return{valid:false,reason:n.reason};
  if(n.length<minLength)return{valid:false,reason:"too_short"};
  const key=rootKey(n.word,dictionary.keys);
  if(used.has(key))return{valid:false,reason:"duplicate"};
  if(!dictionary.has(n.word)&&!dictionary.has(key))return{valid:false,reason:"not_in_dictionary"};
  if(required&&!required.includes(Array.from(n.word)[0]))return{valid:false,reason:"wrong_letter"};
  const next=linkLetters(n.word);
  const hasNext=next.some(letter=>(byFirst.get(letter)||[]).some(candidate=>{const candidateKey=rootKey(candidate,dictionary.keys);return !used.has(candidateKey)&&candidateKey!==key&&Array.from(candidate).length>=minLength;}));
  return{valid:true,word:n.word,key,length:n.length,nextLetters:next,deadEnd:!hasNext};
 }
 function randomCandidate(excludedLetters,used,minLength=2,excludedWords=new Set(),random=Math.random){
  const blocked=new Set(excludedLetters||[]);
  const buckets=Array.from(byFirst.entries()).filter(([letter])=>!blocked.has(letter));
  if(!buckets.length)return null;
  for(let attempt=0;attempt<250;attempt++){
   const bucket=buckets[Math.floor(random()*buckets.length)][1];
   if(!bucket.length)continue;
   const candidate=bucket[Math.floor(random()*bucket.length)];
   const candidateKey=rootKey(candidate,dictionary.keys);
   if(Array.from(candidate).length<minLength||used.has(candidateKey)||excludedWords.has(candidate)||excludedWords.has(candidateKey))continue;
   return candidate;
  }
  return null;
 }
 function opening(used){
  const candidates=["قمر","كتاب","شمس","نهر","ورد","باب","جبل","مطر","قلب","صوت"];
  const valid=candidates.filter(word=>dictionary.has(word)&&!used.has(word));
  return valid[Math.floor(Math.random()*valid.length)]||null;
 }
 function isRareStartLetter(letter){return(counts.get(letter)||0)/Math.max(1,dictionary.size)<0.02;}
 return{dictionary,inspect,opening,candidatesFor,randomCandidate,isRareStartLetter,normalizeWord,rootKey,linkLetters};
}
global.LetterEngine={normalizeWord,rootKey,linkLetters,createDictionary,createEngine};
})(window);
