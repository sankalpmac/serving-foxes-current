import { renderTemplate, templateValues, type TemplateLead } from '@/lib/lead-email';
export type WhatsAppTemplate = { name: string; language: string; status: string; components: { type: string; text?: string; format?: string; buttons?: { type: string; text: string; url?: string }[] }[] };
export function fundingAmount(value: string | undefined) {
  const raw=(value??'').replace(/[£,\s]/g,'');
  if(!/^\d+(\.\d{1,2})?$/.test(raw)||!Number.isFinite(Number(raw))||Number(raw)<=0)throw new Error('Enter the requested funding amount in pounds.');
  return Number(raw).toLocaleString('en-GB',{maximumFractionDigits:2});
}
export type WhatsAppSendFields = { templateName?: string | undefined; amount?: string | undefined; agentName?: string | undefined; clientName?: string | undefined };
export function whatsappTemplateValues(parameters: string[], fields: WhatsAppSendFields, lead: TemplateLead, caller: string) {
  const name = (value: string | undefined, fallback: string, label: string) => {
    const text = (value ?? fallback).trim();
    if (!text || text.length > 100 || /[\r\n{}]/.test(text)) throw new Error(`Enter a valid ${label}.`);
    return text;
  };
  return parameters.map(p => {
    if (p === '{funding_amount}') return fundingAmount(fields.amount);
    if (p === '{agent_name}' || p === '{caller_name}') return name(fields.agentName, caller, 'agent name');
    if (p === '{client_name}' || p === '{name}') return name(fields.clientName, lead.full_name ?? '', 'client name');
    if (p === '{first_name}') return name(fields.clientName, lead.full_name ?? '', 'client name').split(/\s+/)[0] ?? '';
    return p;
  });
}
/** UK numbers that are not mobiles (447…) cannot receive WhatsApp; Meta fails them with 131026. */
export function ukLandline(to: string | null | undefined) { const n = (to ?? '').replace(/\D/g, ''); return n.startsWith('44') && !n.startsWith('447'); }
export function whatsappPhone(raw: string | null | undefined) {
  let n = (raw ?? '').replace(/\D/g, '');
  if (n.startsWith('00')) n = n.slice(2);
  else if (n.startsWith('0')) n = `44${n.slice(1)}`;
  if (!/^[1-9]\d{7,14}$/.test(n)) throw new Error('This lead has no valid international phone number.');
  return n;
}
export function templateParameters(template: WhatsAppTemplate, parameters: string[], lead: TemplateLead, caller: string) {
  if (template.status !== 'APPROVED') throw new Error('This WhatsApp template is not approved by Meta.');
  const body = template.components.find(c => c.type === 'BODY')?.text ?? '';
  if (template.components.some(c => c.type === 'HEADER' && (c.format !== 'TEXT' || /\{\{/.test(c.text ?? '')) || (c.type === 'BUTTONS' && (c.buttons ?? []).some(b => !['QUICK_REPLY','URL'].includes(b.type) || /\{\{/.test(b.url ?? ''))))) throw new Error('Choose a template without dynamic headers or dynamic buttons.');
  const footer = template.components.find(c => c.type === 'FOOTER')?.text;
  const numbers = [...new Set([...body.matchAll(/\{\{(\d+)\}\}/g)].map(m => Number(m[1])))].sort((a,b)=>a-b);
  if (/\{\{[^\d]/.test(body) || numbers.some((n,i)=>n!==i+1) || numbers.length!==parameters.length) throw new Error('Template parameter count does not match Meta’s approved template.');
  const values = templateValues(lead, caller);
  const text = parameters.map(p => renderTemplate(p, values));
  if (text.some(p => !p.trim())) throw new Error('A template parameter is empty.');
  return { components: text.length ? [{ type:'body', parameters:text.map(t=>({type:'text',text:t})) }] : [], body:body.replace(/\{\{(\d+)\}\}/g,(_,n:string)=>text[Number(n)-1]??'')+(footer?`\n\n${footer}`:'') };
}
export function withinWhatsAppWindow(lastInbound: string | null, now = Date.now()) {
  const at = lastInbound ? Date.parse(lastInbound) : NaN;
  return Number.isFinite(at) && now >= at && now - at < 24*60*60*1000;
}
export function canReplyToWhatsApp(approved: boolean, isAdmin: boolean, assignedToMe: boolean, lastInbound: string | null, now = Date.now()) {
  return approved && (isAdmin || assignedToMe) && withinWhatsAppWindow(lastInbound, now);
}
export function whatsappDeliveryError(error: unknown): { message: string; setupUrl?: string } | null {
  if (!error) return null;
  const first = Array.isArray(error) ? error[0] : error;
  if (!first || typeof first !== 'object') return { message: 'WhatsApp delivery failed.' };
  const item = first as Record<string, unknown>;
  const data = item['error_data'] && typeof item['error_data'] === 'object' ? item['error_data'] as Record<string, unknown> : null;
  const details = typeof data?.['details'] === 'string' ? data['details'] : '';
  const message = details || (typeof item['message'] === 'string' ? item['message'] : 'WhatsApp delivery failed.');
  let setupUrl: string | undefined;
  if (typeof item['href'] === 'string') {
    try { const url = new URL(item['href']); if (url.protocol === 'https:' && url.hostname === 'business.facebook.com' && url.pathname.startsWith('/billing_hub/')) setupUrl = url.href; } catch { /* Untrusted provider link: omit. */ }
  }
  return { message: Number(item['code']) === 131042 && details.includes('currency is not configured') ? 'Meta could not deliver this message because your WhatsApp Business account currency is not configured.' : message.replace(/ Visit https:\/\/\S+ to resolve this issue\.?$/, ''), ...(setupUrl ? { setupUrl } : {}) };
}