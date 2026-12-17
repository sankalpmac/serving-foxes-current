import { describe,it,expect } from 'vitest';
import { canEditLeadContacts,contactRows,primaryMessagingContacts,savedWhatsAppPhones,resolveSavedWhatsAppPhone } from './lead-contacts';
describe('lead contact edits',()=>{
  it('allows approved Admin and Team Leader contact edits',()=>{expect(canEditLeadContacts(true,true,'manager','member')).toBe(true);});
  it('allows everyone to edit contacts on their assigned leads',()=>{expect(canEditLeadContacts(true,false,'member','member')).toBe(true);expect(canEditLeadContacts(true,false,'hr','hr')).toBe(true);});
  it('preserves other members lead privacy',()=>{expect(canEditLeadContacts(true,false,'member','other')).toBe(false);expect(canEditLeadContacts(true,false,'member',null)).toBe(false);});
  it('blocks unapproved and signed-out accounts',()=>{expect(canEditLeadContacts(false,true,'admin','member')).toBe(false);expect(canEditLeadContacts(true,true,undefined,'member')).toBe(false);});
  it('keeps additional name, phone and email together',()=>expect(contactRows([{name:'Jane',phone:'07733824096',email:'jane@example.com'}])).toEqual([{name:'Jane',phone:'07733824096',email:'jane@example.com'}]));
  it('uses a newly added email when the primary email is missing',()=>expect(primaryMessagingContacts('07733824096','',[{name:'Jane',phone:'',email:'jane@example.com'}]).email).toBe('jane@example.com'));
  it('uses a newly added phone when the primary phone is missing',()=>expect(primaryMessagingContacts('','jane@example.com',[{name:'Jane',phone:'07733824096',email:''}]).phone).toBe('07733824096'));
  it('preserves existing primary contacts when additional contacts are added',()=>expect(primaryMessagingContacts('02080979100','existing@example.com',[{name:'Jane',phone:'07733824096',email:'jane@example.com'}])).toEqual({phone:'02080979100',email:'existing@example.com'}));
  it('keeps empty fields empty when no contact was added',()=>expect(primaryMessagingContacts(' ',' ',[])).toEqual({phone:'',email:''}));
  it('selects a saved additional WhatsApp number without changing the calling number',()=>{const contacts=[{name:'Jane',phone:'07700900998',email:''}];expect(resolveSavedWhatsAppPhone('02080979100',contacts,'07700900998')).toBe('447700900998');expect(primaryMessagingContacts('02080979100','existing@example.com',contacts).phone).toBe('02080979100');});
  it('rejects an unsaved WhatsApp recipient including when the primary number is blank',()=>{expect(()=>resolveSavedWhatsAppPhone('02080979100',[],'07700900998')).toThrow('saved');expect(()=>resolveSavedWhatsAppPhone(null,[],'07700900998')).toThrow('saved');});
  it('deduplicates saved formats and excludes invalid WhatsApp numbers',()=>expect(savedWhatsAppPhones('07700900998',[{name:'Jane',phone:'+447700900998',email:''},{name:'Other',phone:'invalid',email:''}])).toEqual(['447700900998']));
});
