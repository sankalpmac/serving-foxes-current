import { expect,it } from 'vitest';
import { nextFollowupAt,followupMustStop } from './funding-followups';
import content from './funding-followup-content.json';
it('contains exactly 13 follow-ups with 2–3-day gaps',()=>{expect(content.map(x=>x.step)).toEqual([1,2,3,4,5,6,7,8,9,10,11,12,13]);expect(content.map(x=>x.gap_days)).toEqual([2,3,2,3,2,3,2,3,2,3,2,3,2]);});
it('schedules the next message after two or three days',()=>{expect(nextFollowupAt('2026-11-18T12:00:00Z',2)).toBe('2026-11-20T12:00:00.000Z');expect(nextFollowupAt('2026-11-18T12:00:00Z',3)).toBe('2026-11-21T12:00:00.000Z');expect(()=>nextFollowupAt('2026-11-18T12:00:00Z',4)).toThrow();});
it('stops after a customer reply to the first or later email',()=>{expect(followupMustStop('2026-11-19T12:00:00Z','2026-11-18T12:00:00Z')).toBe(true);expect(followupMustStop(null,'2026-11-18T12:00:00Z')).toBe(false);expect(followupMustStop('2026-11-17T12:00:00Z','2026-11-18T12:00:00Z')).toBe(false);});