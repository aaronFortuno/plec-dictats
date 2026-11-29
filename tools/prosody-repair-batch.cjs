'use strict';
// Exactly three complete, previously approved readings. Pure planning only.
const {createHash}=require('node:crypto'),B=require('./prosody-approved-batch.cjs'),T=require('../text-dictations.js'),E=require('./prosody-estimate.cjs');
const batchId='es005-es007-es012-repair-v1',selections=[['ES005','r45'],['ES007','r912'],['ES012','r23']],sha=v=>createHash('sha256').update(v).digest('hex');
function compile(){
 const content=[],items=[],sources=[],units=[];
 const common='Read THREE separate complete Spanish dictation recordings in order, with the SAME Aoede adult female voice, native Spain Spanish pronunciation and s versus c/z distinction. Speak EVERY supplied transcript item exactly once, including the first sentence of each recording. Omit nothing and replace no words with silence. Only supplied transcript and Spanish punctuation announcements are spoken. No titles, numbers, introductions, summaries or extra words. Teacher diction at a stable 130-145 words per minute, not rushed. Keep voice and pace consistent. All metadata directions describe performance or SILENCE and must never be spoken.';
 for(const [section,[code,id]]of selections.entries()){
  const base=B.compile(code.toLowerCase()+'-four-rhythms-v1'),variant=base.plan.variants.find(v=>v.id===id),hold=require('../audio/texts/batches/'+base.batchId+'-hold.json');
  if(hold.requestHash!==base.requestHash||hold.planHash!==base.planHash||!hold.affectedVariants.includes(id))throw Error('La lectura no correspon a la presa apartada.');
  sources.push({entryId:base.entryId,code,variant:id,originalBatchId:base.batchId,originalRequestHash:base.requestHash,planHash:base.planHash,originalRawSha256:hold.rawSha256,sourceTextSha256:sha(T.text(base.entry))});
  units.push(E.units(base.entry,base.plan).find(v=>v.variant===id));
  for(const fragment of variant.fragments){let run=[],start=fragment.start;
   function add(text,kind,first,last,cue){
    const initial=fragment.number===1&&kind==='dictation'&&first===1;
    let style=initial?(section===0?common+' ':'')+'NEW complete dictation; begin with its FIRST word. '+base.plan.direction+' '+base.plan.punctuationDirection+' '+variant.direction+' ':'';
    style+=kind==='punctuation'?'Same voice and pace; Spanish punctuation label. Silence 0.25 s before, 0.35 s after. ':'Read every word of this text item aloud, never substitute silence. '+(/[.!?]$/u.test(text)?'Natural sentence-final fall. ':'Connected speech, continuing inflection. ');
    const end=last===fragment.end&&(!base.plan.cues.some(c=>c.afterWord===last)||kind==='punctuation');
    if(end)style+='Then '+((kind==='punctuation'?base.plan.pauses.afterCueMs:0)+fragment.pauseMs+(fragment.end===base.plan.wordCount&&section<selections.length-1?3000:0))/1000+' seconds of SILENCE. Preserve the final phoneme.';
    content.push({type:'text',text,annotations:[{type:'speech_metadata',style:style.trim()}]});items.push({requestIndex:content.length-1,entryId:base.entryId,code,variant:id,fragment:fragment.number,kind,start:first,end:last,...(cue?{cue}:{}),text});
   }
   for(const word of fragment.words){if(!run.length)start=word.index;run.push(word.text);const cue=fragment.cues.find(c=>c.afterWord===word.index);if(cue){add(run.join(' '),'dictation',start,word.index);run=[];add(cue.text+'.','punctuation',word.index,word.index,cue.text);}}
   if(run.length)add(run.join(' '),'dictation',start,fragment.end);
  }
 }
 const body={model:'gemini-3.8-flash-tts',background:true,input:[{type:'user_input',content}],response_format:{type:'audio',mime_type:'audio/wav',sample_rate:24000},generation_config:{speech_config:[{voice:'Aoede'}]}};
 const estimate={...E.estimate(units),estimatedInputTokens:Math.ceil(Buffer.byteLength(JSON.stringify(body),'utf8')/3)};
 return {batchId,sources,body,items,estimate,planHash:sha(JSON.stringify(sources)),requestHash:sha(JSON.stringify(body))};
}
module.exports={batchId,selections,compile};
