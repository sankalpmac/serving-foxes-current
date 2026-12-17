import {describe,it,expect} from 'vitest';
import {whatsappSequence,sequenceDueAt,sequenceCanSend,renderSequenceTemplate} from './whatsapp-sequence';
describe('Workbook WhatsApp sequence',()=>{
 it('uses the chosen workbook days',()=>expect(whatsappSequence.map(t=>t.day)).toEqual([0,1,3,5,7,9,11,14,17,20,23,26,29,33]));
 it('keeps timing relative to the first message',()=>expect(sequenceDueAt('2026-11-18T22:00:00Z',13)).toBe('2026-12-21T22:00:00.000Z'));
 it('does not send pending or rejected templates',()=>{expect(sequenceCanSend('PENDING')).toBe(false);expect(sequenceCanSend('REJECTED')).toBe(false);expect(sequenceCanSend('APPROVED')).toBe(true);});
 it('waits for delivery of the previous message',()=>{expect(sequenceCanSend('APPROVED','accepted')).toBe(false);expect(sequenceCanSend('APPROVED','failed')).toBe(false);expect(sequenceCanSend('APPROVED','delivered')).toBe(true);expect(sequenceCanSend('APPROVED','read')).toBe(true);});
 it('personalises the exact first workbook message',()=>{const item=whatsappSequence[0];if(!item)throw new Error('Missing workbook row');const r=renderSequenceTemplate({name:item.name,language:'en_GB',status:'APPROVED',components:[{type:'BODY',text:item.body}]},0,{clientName:'Sam',amount:'25,000',agentName:'Alex',closingDate:'21 December 2026'});expect(r.body).toContain('Hi Sam,');expect(r.body).toContain('£25,000');expect(r.body).toContain('Alex\nAccount Manager');});
});