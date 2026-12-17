import { whatsappPhone } from './whatsapp';
export type AdditionalContact = { name: string; phone: string; email: string };
export function canEditLeadContacts(approved: boolean, manager: boolean, userId: string | undefined, assignedTo: string | null) {
  return approved && Boolean(userId) && (manager || userId === assignedTo);
}
export function contactRows(value: unknown): AdditionalContact[] {
  if (!Array.isArray(value)) return [];
  return value.filter(v => v && typeof v === 'object').map(v => ({name:typeof v.name==='string'?v.name:'',phone:typeof v.phone==='string'?v.phone:'',email:typeof v.email==='string'?v.email:''}));
}

/** Messaging uses primary fields; fill missing fields without replacing existing contacts. */
export function primaryMessagingContacts(phone: string, email: string, contacts: AdditionalContact[]) {
  return {
    phone: phone.trim() || contacts.find(contact => contact.phone.trim())?.phone.trim() || '',
    email: email.trim() || contacts.find(contact => contact.email.trim())?.email.trim() || '',
  };
}

/** Only saved numbers are selectable; invalid numbers never open a reply window. */
export function savedWhatsAppPhones(primary: string | null | undefined, additional: unknown): string[] {
  const phones = [primary, ...contactRows(additional).map(contact => contact.phone)];
  return [...new Set(phones.flatMap(phone => { try { return [whatsappPhone(phone)]; } catch { return []; } }))];
}

export function resolveSavedWhatsAppPhone(primary: string | null | undefined, additional: unknown, selected?: string): string {
  const phone = whatsappPhone(selected ?? primary);
  if (!savedWhatsAppPhones(primary, additional).includes(phone)) throw new Error('Choose a number saved on this prospect.');
  return phone;
}