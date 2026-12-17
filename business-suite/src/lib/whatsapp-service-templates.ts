import type { WhatsAppSendFields, WhatsAppTemplate } from './whatsapp';

export const WHATSAPP_SERVICE_TEMPLATES = [
  { name: 'sf_business_funding_letter', label: 'Business funding' },
  { name: 'sf_cash_flow_funding_letter', label: 'Cash flow funding' },
  { name: 'sf_payment_solutions_letter', label: 'Payment solutions' },
  { name: 'sf_business_account_letter', label: 'Business account' },
  { name: 'sf_business_energy_letter', label: 'Business energy' },
] as const;

export const WHATSAPP_FOLLOW_UP_TEMPLATES = [
  { name: 'sf_funding_value_v1', label: 'Funding follow-up · Value' },
  { name: 'sf_funding_objection_v1', label: 'Funding follow-up · Objection' },
  { name: 'sf_funding_urgency_v1', label: 'Funding follow-up · Urgency' },
  { name: 'sf_funding_breakup_v1', label: 'Funding follow-up · Breakup' },
] as const;

export const WHATSAPP_SEND_TEMPLATES = [...WHATSAPP_SERVICE_TEMPLATES, ...WHATSAPP_FOLLOW_UP_TEMPLATES];

export function isSelectableWhatsAppTemplate(name: string) {
  return WHATSAPP_SEND_TEMPLATES.some(t => t.name === name);
}

export function selectableWhatsAppTemplates(templates: WhatsAppTemplate[]) {
  return WHATSAPP_SEND_TEMPLATES.flatMap(option => {
    const template = templates.find(t => t.name === option.name && t.language === 'en_GB');
    return template ? [template] : [];
  });
}

export function isServiceWhatsAppTemplate(name: string) {
  return WHATSAPP_SERVICE_TEMPLATES.some(t => t.name === name);
}

export function approvedServiceTemplates(templates: WhatsAppTemplate[]) {
  return serviceLetterTemplates(templates).filter(t => t.status === 'APPROVED');
}

export function serviceLetterTemplates(templates: WhatsAppTemplate[]) {
  return WHATSAPP_SERVICE_TEMPLATES.flatMap(option => {
    const template = templates.find(t => t.name === option.name && t.language === 'en_GB');
    return template ? [template] : [];
  });
}

const FUNDING_AMOUNT_TEMPLATES = new Set(['sf_business_funding_letter', 'sf_cash_flow_funding_letter']);

/** Only Business funding and Cash flow funding ask for an amount; other services use the first name only, unless Meta's approved body still has a second slot. */
export function serviceTemplateParameters(name?: string, template?: WhatsAppTemplate | null): string[] {
  if (WHATSAPP_FOLLOW_UP_TEMPLATES.some(t => t.name === name)) return ['{first_name}', '{company}', '{agent_name}'];
  if (name && FUNDING_AMOUNT_TEMPLATES.has(name)) return ['{first_name}', '{funding_amount}'];
  const body = template?.components.find(c => c.type === 'BODY')?.text ?? '';
  const slots = new Set([...body.matchAll(/\{\{(\d+)\}\}/g)].map(m => m[1])).size;
  if (!name || !template) return ['{first_name}', '{funding_amount}'];
  return slots >= 2 ? ['{first_name}', '{funding_amount}'] : ['{first_name}'].slice(0, Math.max(slots, 1));
}

export function memberDefaultServiceTemplate(templates: WhatsAppTemplate[], isAdmin: boolean) {
  return isAdmin ? undefined : approvedServiceTemplates(templates)[0]?.name;
}

export function selectedWhatsAppConfig<T extends { template: WhatsAppTemplate | null; parameters: string[]; serviceTemplates?: WhatsAppTemplate[] }>(config: T | undefined, fields: WhatsAppSendFields) {
  if (!config || !fields.templateName) return config;
  const template = config.serviceTemplates?.find(t => t.name === fields.templateName) ?? null;
  return { ...config, template, parameters: serviceTemplateParameters(fields.templateName, template) };
}

export function requiresFundingAmount(parameters: string[]) {
  return parameters.includes('{funding_amount}');
}