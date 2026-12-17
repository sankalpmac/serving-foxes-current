import {describe,expect,it} from 'vitest';
import {DateTime} from 'luxon';
import {SMS_DAYS,SMS_LIMIT,SMS_SENDER,smsDueAt,smsMessages,smsPhone,smsRunCanSend,smsSequenceComplete} from './sms-followups';
describe('SMS follow-up rules',()=>{
 it('uses the connected Twilio SMS number',()=>expect(SMS_SENDER).toBe('+447700148597'));
 it('uses exactly the five requested days',()=>{expect(SMS_LIMIT).toBe(5);expect([...SMS_DAYS]).toEqual([0,3,7,10,13]);});
 it('sends the first SMS at the time of the call, same day',()=>expect(smsDueAt('2026-06-01T12:00:00Z',0)).toBe('2026-06-01T12:00:00.000Z'));
 it.each([[1,'07:19'],[2,'07:19'],[3,'17:14'],[4,'17:14']] as const)('sends step %s at %s London', (step,time)=>expect(DateTime.fromISO(smsDueAt('2026-06-01T12:00:00Z',step)).setZone('Europe/London').toFormat('HH:mm')).toBe(time));
 it('preserves London clock times across daylight saving',()=>expect(smsDueAt('2026-10-22T12:00:00Z',1)).toBe('2026-10-25T07:19:00.000Z'));
 it('normalizes a UK mobile',()=>expect(smsPhone('07700 148597')).toBe(SMS_SENDER));
 it('personalizes five messages and includes STOP',()=>{const list=smsMessages({name:'Sam',company:'Fox Ltd',agent:'Alex'});expect(list).toHaveLength(5);for(const body of list){expect(body).toContain('Sam');expect(body).toContain('Alex');expect(body).not.toMatch(/\[|\{/);expect(body).toContain('Reply STOP to opt out.');}});
 it('finishes after five SMS independently of the overall thirteen attempts',()=>{expect(smsSequenceComplete(4,4)).toBe(false);expect(smsSequenceComplete(5,5)).toBe(true);expect(smsSequenceComplete(0,5)).toBe(true);expect(smsSequenceComplete(12,0)).toBe(true);});
 it('has no sixth scheduled SMS',()=>expect(()=>smsDueAt('2026-11-19T12:00:00Z',5)).toThrow());
 it('keeps SMS independent of the thirteen-call limit',()=>{expect(smsRunCanSend('callback',12,true,false)).toBe(true);expect(smsRunCanSend('callback',13,true,false)).toBe(true);});
 it('stops on opt-out',()=>expect(smsRunCanSend('interested',0,false,false)).toBe(false));
 it('stops on reply',()=>expect(smsRunCanSend('interested',0,true,true)).toBe(false));
 it('stops when outcome changes',()=>expect(smsRunCanSend('not interested',0,true,false)).toBe(false));
});