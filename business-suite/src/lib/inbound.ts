export type InboundSource='lemlist_reply'|'meta_ads'|'warm_flow_whatsapp';
export const SOURCE_LABEL:Record<InboundSource,string>={lemlist_reply:'Lemlist',meta_ads:'Meta ads',warm_flow_whatsapp:'Warm Flow WhatsApp'};
export type FirstTemplate={variant:string;template_name:string;language:string;parameters:unknown};
/** Picks the variant matching what the person said (amount / contract end), else default. */
export function chooseFirstTemplate(templates:FirstTemplate[],answers:Record<string,string>){
  const usable=templates.filter(t=>t.template_name.trim());
  const has=(k:string)=>Object.entries(answers).some(([key,v])=>key.toLowerCase().includes(k)&&v.trim());
  return usable.find(t=>t.variant==='amount'&&has('amount'))??usable.find(t=>t.variant==='contract_end'&&(has('contract')||has('renewal')))??usable.find(t=>t.variant==='default')??null;
}
export function fillParameters(parameters:unknown,values:Record<string,string>){
  const list=Array.isArray(parameters)?parameters.map(String):[];
  const out=list.map(p=>p.replace(/\{([a-z_]+)\}/g,(_,k:string)=>values[k]??''));
  return out.some(v=>!v.trim())?null:out;
}
export function whatsappOptIn(source:InboundSource,mapping:{whatsapp_consent_field?:string|null;disclaimer_covers_whatsapp?:boolean;replies_allow_whatsapp?:boolean}|null,answers:Record<string,string>){
  if(!mapping)return false;
  if(source==='lemlist_reply')return !!mapping.replies_allow_whatsapp;
  if(mapping.disclaimer_covers_whatsapp)return true;
  const field=mapping.whatsapp_consent_field?.trim();
  return !!field&&/^(yes|true|1|i agree|agree|opt.?in|consent)$/i.test((answers[field]??'').trim());
}
/** Meta 131026 = recipient not on WhatsApp / message undeliverable to that number. */
export function notOnWhatsApp(errorText:string){return /"code"\s*:\s*131026|not a valid whatsapp|not on whatsapp|recipient.*not.*whatsapp/i.test(errorText);}
export type Candidate={id:string;live:boolean;inProcess:boolean;role:string;open:number};
export function pickCaller(cands:Candidate[],cap:number,lastOwner:string|null,exclude?:string|null){
  const ok=cands.filter(c=>c.live&&c.inProcess&&c.role!=='hr_consultant'&&c.open<cap&&c.id!==exclude).sort((a,b)=>a.open-b.open||((a.id>(lastOwner??''))===(b.id>(lastOwner??''))?a.id.localeCompare(b.id):(a.id>(lastOwner??'')?-1:1)));
  return ok[0]?.id??null;
}
export function slaExpired(assignedAt:string|null,firstCall:string|null,minutes:number,now=Date.now()){return !!assignedAt&&!firstCall&&now-Date.parse(assignedAt)>=minutes*60000;}
export function insideInboundWindow(now:Date,start='08:00',end='21:00'){const t=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/London',hour:'2-digit',minute:'2-digit',hour12:false}).format(now);return t>=start.slice(0,5)&&t<end.slice(0,5);}

export function numberForPhoneId(numbers:{id:string;phone_number_id:string|null}[],phoneId:string|undefined){return phoneId?numbers.find(n=>n.phone_number_id===phoneId)?.id??null:null;}