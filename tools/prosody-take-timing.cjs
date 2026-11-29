'use strict';
// Read-only alignment of selected COMPLETE variants from an identified take.
const {align}=require('./prepare-text-pilot.cjs'),{timingWords}=require('./prepare-prosody-pilot.cjs');
function analyze(built,raw,recognition,selected,review={}){
 if(raw.toString('ascii',36,40)!=='data'||raw.readUInt32LE(24)!==24000||raw.readUInt16LE(22)!==1||raw.readUInt16LE(34)!==16)throw Error('Cal WAV PCM mono de 24 kHz.');
 const expected=[],meta=[],ranges=new Map(),words=timingWords(recognition.words,'es'),duration=(raw.length-44)/48000;
 for(const item of built.items){const entryId=item.entryId||built.entryId,key=entryId+'/'+item.variant;let range=ranges.get(key);if(!range){range={entryId,variant:item.variant,startToken:expected.length,ends:[]};ranges.set(key,range);}const tokens=item.text.split(/\s+/u);expected.push(...tokens);meta.push(...tokens.map((word,n)=>({kind:item.kind,wordIndex:item.kind==='dictation'?item.start+n:null})));range.endToken=expected.length;const next=built.items[item.requestIndex+1];if(!next||next.variant!==item.variant||(next.entryId||built.entryId)!==entryId||next.fragment!==item.fragment)range.ends.push({entryId,variant:item.variant,fragment:item.fragment,afterToken:expected.length});}
 const map=align(expected,words),cuts=new Map();
 function boundary(afterToken,betweenVariants=false,end={}){
  if(afterToken===0)return {time:0};if(afterToken===expected.length)return {time:duration};
  if(cuts.has(afterToken))return cuts.get(afterToken);
  let last=map[afterToken-1],next=map[afterToken],uncertain=false;
  if(betweenVariants){if(last===null)throw Error('Final de lectura no alineat: '+afterToken);next=last+1;if(!words[next])throw Error('No hi ha inici de la lectura següent.');}
  else{
   if(last===null){const anchor=map.slice(Math.max(0,afterToken-4),afterToken-1).findLast(n=>n!==null);if(next===null||anchor===undefined||next-anchor>8||next<=anchor)throw Error('Final sense context: '+JSON.stringify(end));last=next-1;uncertain=true;}
   if(next===null){const anchor=map.slice(afterToken,afterToken+3).find(n=>n!==null);if(anchor===undefined||anchor<=last)throw Error('Inici sense context: '+JSON.stringify(end));next=last+1;uncertain=true;}
  }
  const left=words[last].end,right=words[next].start,connected=right-left<.14,center=(left+right)/2,window=connected?240:480;
  if(connected&&(betweenVariants||map[afterToken]===null))throw Error('No hi ha separació segura entre lectures o inici alineat: '+JSON.stringify(end));
  const start=connected?center-.04:left+.05,finish=connected?center+.04:right-.05;let best=null;
  for(let at=Math.ceil(start*24000);at+window<=finish*24000;at+=120){let sum=0;for(let n=0;n<window;n++){const v=raw.readInt16LE(44+2*(at+n))/32768;sum+=v*v;}const rms=Math.sqrt(sum/window),time=(at+window/2)/24000,distance=Math.abs(time-center);if(rms<.012&&(!best||distance<best.distance))best={time,rms,distance};}
  let estimated=false,note;
  if(!best){const proposal=review.boundaries?.find(p=>p.entryId===end.entryId&&p.variant===end.variant&&p.fragment===end.fragment&&p.afterToken===afterToken);if(betweenVariants||!proposal||proposal.status!=='pending-listening'||Math.abs(proposal.time-center)>.04)throw Error('No hi ha frontera silenciosa segura: '+JSON.stringify({...end,afterToken,left,right,center}));const sample=Math.round(proposal.time*24000);let distance=Infinity;for(let at=sample-72;at<=sample+72;at++)if(raw.readInt16LE(44+2*at)*raw.readInt16LE(44+2*(at+1))<=0&&Math.abs(at-sample)<distance){best={time:at/24000,rms:null};distance=Math.abs(at-sample);}if(!best)throw Error('No hi ha pas per zero.');estimated=true;note=proposal.note;}
  const cut={...end,afterToken,time:best.time,rms:best.rms,left,right,...(betweenVariants?{betweenVariants:true}:{}),...(uncertain?{asrBoundaryUncertain:true}:{}),...(connected?{requestedPauseMissing:true,requiresListening:true}:{}),...(estimated?{estimatedConnectedBoundary:true,requiresListening:true,boundaryNote:note}:{})};cuts.set(afterToken,cut);return cut;
 }
 const variants={};
 for(const key of selected){const range=ranges.get(key);if(!range)throw Error('Lectura desconeguda: '+key);const slice=map.slice(range.startToken,range.endToken),coverage=slice.filter(n=>n!==null).length/slice.length;let run=0;for(let n=0;n<slice.length;n++){run=slice[n]===null?run+1:0;if(run>=3)throw Error('Tres mots consecutius no identificats: '+key+' · token '+(range.startToken+n-1));}if(coverage<.88)throw Error('Cobertura insuficient: '+key);
  const begin=boundary(range.startToken,true),finish=boundary(range.endToken,true),internal=range.ends.slice(0,-1).map(end=>boundary(end.afterToken,false,end)),bounds=[begin.time,...internal.map(c=>c.time),finish.time];for(let n=1;n<bounds.length;n++)if(bounds[n]<=bounds[n-1])throw Error('Fronteres fora d’ordre: '+key);
  variants[key]={entryId:range.entryId,id:range.variant,start:begin.time,end:finish.time,seconds:finish.time-begin.time,bounds,coverage,spokenWords:slice.length,recognizedWords:words.filter(w=>w.start>=begin.time&&w.end<=finish.time).length,unmatchedWords:expected.slice(range.startToken,range.endToken).flatMap((word,n)=>slice[n]===null?[{token:range.startToken+n+1,word}]:[]),wordAlignment:slice.flatMap((heard,n)=>meta[range.startToken+n].kind==='dictation'&&heard!==null?[{wordIndex:meta[range.startToken+n].wordIndex,expected:expected[range.startToken+n],heard:words[heard].word,start:words[heard].start,end:words[heard].end}]:[]),cuts:internal};
 }
 return {duration,variants,allPcmSamplesRetimed:false};
}
module.exports={analyze};
