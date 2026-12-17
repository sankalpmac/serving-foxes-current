import { describe, expect, it } from 'vitest';
import { hasSms, insideWindow, OFFSETS, sendingPlan, shouldStop, taskKey, workingDue, sharedAttempts, completedStep, catchUpStep } from './follow-up-engine';
describe('Shared 13-step follow-up rules', () => {
  it('mirrors completed steps once, not once per channel',()=>{expect(sharedAttempts(3)).toBe(2);expect(sharedAttempts(3)).toBe(2);expect(sharedAttempts(13,true)).toBe(13);});
  it('resolves done/skipped/blocked channels but never an interrupted reservation',()=>{expect(completedStep([{status:'done'},{status:'skipped'},{status:'blocked'}])).toBe(true);expect(completedStep([{status:'done'},{status:'due'}])).toBe(false);expect(completedStep([{status:'blocked',reserved:true}])).toBe(false);});
  it('starts catch-up at attempts plus one capped at thirteen',()=>{expect(catchUpStep(5)).toBe(6);expect(catchUpStep(13)).toBe(13);});
  it('uses the exact thirteen enrolment day offsets', () => expect(OFFSETS).toEqual([0,1,3,5,7,10,13,16,20,24,28,32,37]));
  it('rolls a weekend into Monday at 09:00 UK', () => expect(workingDue('2026-11-20T12:00:00Z',1,'email',[])).toBe('2026-11-23T09:00:00.000Z'));
  it('rolls Christmas and substitute Boxing Day into 29 December', () => expect(workingDue('2026-12-24T12:00:00Z',1,'call_script',['2026-12-25','2026-12-28'])).toBe('2026-12-29T10:30:00.000Z'));
  it('keeps UK local time through daylight saving', () => expect(workingDue('2027-03-25T12:00:00Z',5,'whatsapp',[])).toBe('2027-03-30T11:30:00.000Z'));
  it('permits SMS on steps 1, 3, 6, 9 and 13 only', () => expect(Array.from({length:13},(_,i)=>i+1).filter(hasSms)).toEqual([1,3,6,9,13]));
  it.each(['won','not_interested','wrong_number','not interested','wrong number'])('stops on %s', outcome => expect(shouldStop(outcome)).toBe(true));
  it('stops every channel on a reply', () => expect(shouldStop('interested',true)).toBe(true));
  it('stops every channel on opt-out', () => expect(shouldStop('callback',false,true)).toBe(true));
  it('does not stop ordinary callback', () => expect(shouldStop('callback')).toBe(false));
  it('distinguishes once-per-step-channel reservations', () => { expect(taskKey('a',1,'email')).toBe('a:1:email'); expect(taskKey('a',2,'email')).not.toBe(taskKey('a',1,'email')); expect(taskKey('a',1,'sms')).not.toBe(taskKey('a',1,'email')); });
  it('OFF creates tasks without sending', () => { const tasks=[{channel:'email' as const,status:'due'}]; expect(sendingPlan(false,tasks)).toEqual({tasks,sends:[]}); });
  it('rejects sends before 09:00, at 18:00, weekends and holidays', () => { for(const time of ['2026-11-19T08:30:00Z','2026-11-19T18:00:00Z','2026-11-21T12:00:00Z','2026-12-25T12:00:00Z']) expect(insideWindow(time,['2026-12-25'])).toBe(false); expect(insideWindow('2026-11-19T09:00:00Z',[])).toBe(true); });
});