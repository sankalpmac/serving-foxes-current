/** Shared list rules for converted Warm Flow leads. Pure. */
/** One row per lead: keep the newest inbound item so a lead never shows twice. */
export function uniqueByLead<T extends {lead_id:string;received_at:string}>(items:T[]):T[]{
  const best=new Map<string,T>();
  for(const i of items){const b=best.get(i.lead_id);if(!b||Date.parse(i.received_at)>Date.parse(b.received_at))best.set(i.lead_id,i);}
  return items.filter(i=>best.get(i.lead_id)===i);
}
/** Outbound Warm Flow shows a company only while its lead has not been converted to inbound. */
export const visibleInOutboundWarmFlow=(row:{converted_inbound_at:string|null})=>row.converted_inbound_at===null;
