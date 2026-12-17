import content from './whatsapp-sequence-content.json';
import type { WhatsAppTemplate } from './whatsapp';

export const whatsappSequence = content;
export function sequenceDueAt(start: string, step: number) {
  const item = content[step];
  if (!item) throw new Error('Invalid WhatsApp sequence step.');
  return new Date(Date.parse(start) + item.day * 86400000).toISOString();
}
export function sequenceCanSend(status: string, previousState?: string) {
  return status === 'APPROVED' && (previousState === undefined || previousState === 'delivered' || previousState === 'read');
}
export function renderSequenceTemplate(template: WhatsAppTemplate, step: number, values: {clientName:string;amount:string;agentName:string;closingDate:string}) {
  const item=content[step];
  if(!item || template.name!==item.name || template.language!=='en_GB' || template.status!=='APPROVED') throw new Error('The workbook template is not approved by Meta.');
  if(template.components.find(c=>c.type==='BODY')?.text!==item.body) throw new Error('Meta template wording differs from the workbook.');
  const parameters=step<2?[values.clientName,values.amount,values.agentName]:step===13?[values.clientName,values.closingDate,values.agentName]:[values.clientName,values.agentName];
  if(parameters.some(p=>!p.trim()||p.length>100||/[\r\n{}]/.test(p)))throw new Error('Invalid WhatsApp sequence values.');
  return {body:item.body.replace(/\{\{(\d+)\}\}/g,(_,n:string)=>parameters[Number(n)-1]??'')+'\n\n'+item.footer,components:[{type:'body',parameters:parameters.map(text=>({type:'text',text}))}]};
}