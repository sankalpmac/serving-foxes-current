/** Inbound pipeline order and handoff rules. Pure, shared by the server pipeline, the cron pass and tests. */
export const PIPELINE_STAGES=['ingest','whatsapp','distribute'] as const;
export type Stage=typeof PIPELINE_STAGES[number];
/** WhatsApp outcomes after which distribution may start straight away. */
export const WHATSAPP_FINISHED=['sent','delivered','read','replied','not_on_whatsapp','blocked','skipped','failed','window_queued'] as const;
export function whatsappFinished(status:string|null){return !!status&&(WHATSAPP_FINISHED as readonly string[]).includes(status);}
/** Distribute when WhatsApp finished with any outcome, or after the maximum wait — a callable lead never waits on WhatsApp. */
export function readyToDistribute(i:{whatsapp_status:string|null;whatsapp_started_at:string|null;received_at:string},maxWaitSeconds:number,now=Date.now()){
  if(whatsappFinished(i.whatsapp_status))return true;
  const since=Date.parse(i.whatsapp_started_at??i.received_at);
  return now-since>=maxWaitSeconds*1000;
}
/** What the pipeline may do automatically for one item. Nothing when the master switch is OFF or the process is missing. */
export function nextAutomaticStage(i:{process:string|null;routing_state:string;whatsapp_status:string|null;whatsapp_started_at:string|null;received_at:string},s:{pipeline_auto:boolean;handoff_seconds:number},now=Date.now()):Stage|null{
  if(!s.pipeline_auto)return null;
  if(!i.process)return null;
  if(i.routing_state!=='pending')return null;
  if(i.whatsapp_status==='queued'&&!i.whatsapp_started_at)return 'whatsapp';
  return readyToDistribute(i,s.handoff_seconds,now)?'distribute':null;
}
export type Intent={key:string;label:string;keywords:string[];sort?:number};
/** Deterministic keyword pass. Returns null when no keyword matches or two intents tie, so AI or the general variant decides. */
export function intentByRules(text:string,intents:Intent[]):string|null{
  const t=` ${text.toLowerCase().replace(/[^a-z0-9£ ]+/g,' ')} `;
  const scored=intents.filter(i=>i.key!=='default').map(i=>({key:i.key,hits:i.keywords.filter(k=>k.trim()&&t.includes(` ${k.toLowerCase().trim()}`)).length})).filter(x=>x.hits>0).sort((a,b)=>b.hits-a.hits);
  if(!scored.length)return null;
  if(scored[1]&&scored[1].hits===scored[0]!.hits)return null;
  return scored[0]!.key;
}
/** Picks the template variant for the intent, falling back to the general (default) variant. */
export function templateForIntent<T extends {variant:string;template_name:string}>(templates:T[],intent:string|null):T|null{
  const usable=templates.filter(t=>t.template_name.trim());
  return (intent?usable.find(t=>t.variant===intent):undefined)??usable.find(t=>t.variant==='default')??null;
}
export type ReadinessItem={key:string;label:string;ok:boolean;detail:string};
export function readinessReady(items:ReadinessItem[]){return items.every(i=>i.ok);}
