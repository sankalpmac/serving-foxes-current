import type { WaNumber } from './whatsapp-sender';
export const INBOUND_TEMPLATE_BLOCK='Template not approved on inbound account';
export const INBOUND_TOKEN_SECRET='WHATSAPP_INBOUND_ACCESS_TOKEN';
export function accountRoute(n:WaNumber){
  if(!n.token_secret_name)return {mode:'gateway' as const};
  if(n.purpose!=='inbound'||n.token_secret_name!==INBOUND_TOKEN_SECRET)throw new Error('Invalid WhatsApp credential reference.');
  if(!n.phone_number_id||!/^\d{5,30}$/.test(n.phone_number_id)||!n.waba_id||!/^\d{5,30}$/.test(n.waba_id))throw new Error('Inbound WhatsApp number not connected: save its phone ID and WABA ID.');
  return {mode:'direct' as const,secretName:INBOUND_TOKEN_SECRET,phoneId:n.phone_number_id,wabaId:n.waba_id};
}
export function servingFoxesName(name:string){return /serving\s*foxes/i.test(name);}
export function requireInboundApproval(templates:{name:string;language:string;status:string}[],name:string,language:string){
  if(!templates.some(t=>t.name===name&&t.language===language&&t.status==='APPROVED'))throw new Error(INBOUND_TEMPLATE_BLOCK);
}