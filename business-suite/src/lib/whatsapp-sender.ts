/** Which WhatsApp Business number a send may use. Pure rules, enforced server-side before every /messages call. */
export type WaNumber={id:string;purpose:string;active:boolean;is_default:boolean;phone_number_id:string|null;waba_id?:string|null;token_secret_name?:string|null;account_paused?:boolean};
/** inbound_first: the first personalised message to an inbound lead. lead: conversation/follow-up for a specific lead. outbound_only: tests, bulk, sequences, brochures, confirmations. */
export type SendUse='inbound_first'|'lead'|'outbound_only'|'director_confirm'|'director_concern';
export type SenderCheck={ok:true;number:WaNumber;inbound:boolean}|{ok:false;reason:string};
export const INBOUND_NOT_CONNECTED='Inbound WhatsApp number not connected';
export function inboundConnected(n:WaNumber|undefined):n is WaNumber{return !!n&&n.purpose==='inbound'&&n.active&&!!n.phone_number_id;}
export function resolveWhatsAppSender(numbers:WaNumber[],ctx:{use:SendUse;leadDirection?:string|null;continueOnInbound?:boolean;warmFlow?:boolean;templateName?:string|null;directorTemplate?:string|null;directorConfirmed?:boolean}):SenderCheck{
  const inbound=numbers.find(n=>n.purpose==='inbound');
  const outbound=numbers.find(n=>n.is_default&&n.purpose!=='inbound'&&n.active);
  const isInboundLead=ctx.leadDirection==='inbound';
  if(ctx.use==='director_confirm'){
    // Narrow exception: only the configured director-confirmation template, only for Warm Flow leads.
    if(!ctx.warmFlow||!ctx.templateName||ctx.templateName!==ctx.directorTemplate)return {ok:false,reason:'Refused: the inbound number only sends the director-confirmation template to Warm Flow leads.'};
    return inboundConnected(inbound)?{ok:true,number:inbound,inbound:true}:{ok:false,reason:INBOUND_NOT_CONNECTED};
  }
  if(ctx.use==='director_concern'){
    // Second Warm Flow message: only after a confirmed Yes on a Warm Flow lead, inside the 24-hour window.
    if(!ctx.warmFlow||!ctx.directorConfirmed)return {ok:false,reason:'Refused: the inbound number only sends the concern question after a confirmed director Yes.'};
    return inboundConnected(inbound)?{ok:true,number:inbound,inbound:true}:{ok:false,reason:INBOUND_NOT_CONNECTED};
  }
  if(ctx.use==='inbound_first'){
    if(!isInboundLead)return {ok:false,reason:'The inbound number is only for inbound leads.'};
    // Never falls back to the outbound number for the first inbound message.
    return inboundConnected(inbound)?{ok:true,number:inbound,inbound:true}:{ok:false,reason:INBOUND_NOT_CONNECTED};
  }
  if(ctx.use==='lead'&&isInboundLead&&ctx.continueOnInbound){
    return inboundConnected(inbound)?{ok:true,number:inbound,inbound:true}:{ok:false,reason:INBOUND_NOT_CONNECTED};
  }
  return outbound?{ok:true,number:outbound,inbound:false}:{ok:false,reason:'No outbound WhatsApp number is set up.'};
}
/** Final gate against the number the connection really sends from. Refuses rather than sending from the wrong number. */
export function checkConnectedSender(numbers:WaNumber[],resolved:WaNumber,connectedPhoneId:string|null,leadDirection?:string|null,directorException=false):string|null{
  const inboundIds=numbers.filter(n=>n.purpose==='inbound'&&n.phone_number_id).map(n=>n.phone_number_id);
  if(resolved.purpose==='inbound'){
    if(leadDirection!=='inbound'&&!directorException)return 'Refused: the inbound WhatsApp number cannot be used for an outbound lead.';
    if(!connectedPhoneId||connectedPhoneId!==resolved.phone_number_id)return INBOUND_NOT_CONNECTED;
    return null;
  }
  if(connectedPhoneId&&inboundIds.includes(connectedPhoneId))return 'Refused: the connected WhatsApp number is the inbound number, so outbound messages cannot be sent from it.';
  if(resolved.phone_number_id&&connectedPhoneId&&resolved.phone_number_id!==connectedPhoneId)return 'Refused: the connected WhatsApp number does not match the outbound number.';
  return null;
}
