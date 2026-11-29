'use strict';
const format=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Los_Angeles'});
function slot(log,now=Date.now()){
 if(!Array.isArray(log)||!Number.isFinite(now))throw Error('Registre o rellotge invàlid.');
 const times=log.map(r=>Date.parse(r.at));if(times.some(t=>!Number.isFinite(t)||t>now+1000))throw Error('El rellotge no concorda amb el registre de peticions.');
 const quotaDay=format.format(new Date(now)),requests=times.filter(t=>format.format(new Date(t))===quotaDay).length;
 return {quotaDay,requests,full:requests>=10,waitMs:Math.max(0,Math.max(...times,0)+120000-now)};
}
function recorded(item,record,receipt){
 if(!record&&!receipt)return false;
 if(!record||!receipt||record.requestHash!==item.requestHash||record.planHash!==item.planHash||receipt.requestHash!==item.requestHash||receipt.planHash!==item.planHash||receipt.rawSha256!==record.rawSha256||receipt.newSynthesisRequests!==1)throw Error('El registre o rebut publicat no correspon al lot aprovat. Cap petició nova.');
 return true;
}
function held(item,attempt,hold){
 if(!hold)return false;
 if(hold.status!=='needs-audio-review'||hold.publishPilot!==false||hold.regenerationAuthorized!==false||!hold.reason||attempt?.status!=='received'||attempt.requestHash!==item.requestHash||attempt.planHash!==item.planHash||hold.requestHash!==item.requestHash||hold.planHash!==item.planHash||hold.rawSha256!==attempt.rawSha256)throw Error('El lot apartat no correspon a una presa rebuda i identificada.');
 return true;
}
module.exports={slot,recorded,held};
