import { describe, expect, it } from 'vitest';
import { channelJourneyStages, followUpBranches, nextProspectFollowUp, type JourneyTask } from './prospect-follow-up-tree';
import type { Reminder } from './member-reminders';

const row = (channel: Reminder['channel'], at: string, reason: string | null = null): Reminder => ({
  lead_id: 'a', channel, due_at: at, task_id: null, title: 'Follow-up', reason,
  bucket: reason ? 'blocked' : 'upcoming', last_contact_at: null,
  lead: { id: 'a', follow_up_at: channel === 'call_script' ? at : null } as Reminder['lead'],
});

describe('prospect follow-up tree', () => {
  it('keeps all four channels for one prospect and excludes another prospect’s schedule', () => {
    const branches = followUpBranches('a', [row('sms','2026-12-07T16:30:00Z'), {...row('email','2026-12-07T09:00:00Z'),lead_id:'b'}], []);
    expect(branches.map(branch => branch.channel)).toEqual(['call_script','email','whatsapp','sms']);
    expect(branches.find(branch => branch.channel === 'email')?.nextAt).toBeNull();
    expect(branches.find(branch => branch.channel === 'sms')?.nextAt).toBe('2026-12-07T16:30:00Z');
  });
  it('shows the saved callback date rather than an undated reminder fallback', () => {
    const call = row('call_script','2026-12-07T15:00:00Z');
    expect(followUpBranches('a',[call],[])[0]?.nextAt).toBe('2026-12-07T15:00:00Z');
    expect(followUpBranches('a',[{...call,lead:{...call.lead,follow_up_at:null}}],[])[0]?.nextAt).toBeNull();
  });
  it('uses the earliest unblocked channel time without proposing a send on a blocked channel', () => {
    const branches = followUpBranches('a', [row('sms','2026-12-07T08:00:00Z','Consent needed'),row('email','2026-12-08T09:00:00Z'),row('call_script','2026-12-07T15:00:00Z')], []);
    expect(nextProspectFollowUp(branches)).toBe('2026-12-07T15:00:00Z');
    expect(nextProspectFollowUp(followUpBranches('a',[row('sms','2026-12-07T08:00:00Z','Consent needed')],[]))).toBeNull();
  });
  it('keeps the latest recorded channel result, including failed delivery', () => {
    const branches = followUpBranches('a', [], [
      {channel:'whatsapp',status:'Sent',at:'2026-12-05T09:00:00Z'},
      {channel:'whatsapp',status:'Failed',at:'2026-12-05T10:00:00Z'},
    ]);
    expect(branches.find(branch => branch.channel === 'whatsapp')?.activity?.status).toBe('Failed');
  });
  it('opens exactly thirteen stages per channel without inventing scheduled sends', () => {
    for (const branch of followUpBranches('a', [], [])) {
      const stages = channelJourneyStages('a', branch, []);
      expect(stages.map(stage => stage.step)).toEqual([1,2,3,4,5,6,7,8,9,10,11,12,13]);
      expect(stages.every(stage => stage.task === null && stage.nextAt === null)).toBe(true);
    }
  });
  it('keeps outcomes and dates on their saved prospect, channel and stage only', () => {
    const task: JourneyTask = { lead_id:'a',channel:'sms',step:5,status:'done',due_at:'2026-12-08T09:00:00Z',done_at:'2026-12-08T09:01:00Z',delivery_state:'delivered',result_note:null };
    const branch = followUpBranches('a', [], []).find(item => item.channel === 'sms');
    if (!branch) throw new Error('SMS branch missing');
    const stages = channelJourneyStages('a',branch,[task,{...task,lead_id:'b',step:1},{...task,channel:'email',step:2}]);
    expect(stages[4]?.task?.delivery_state).toBe('delivered');
    expect(stages[4]?.nextAt).toBe('2026-12-08T09:00:00Z');
    expect(stages[0]?.task).toBeNull();
    expect(stages[1]?.task).toBeNull();
    expect(stages[12]?.task).toBeNull();
  });
  it('shows an existing unsequenced callback once, never extrapolates later dates', () => {
    const branch = followUpBranches('a',[row('call_script','2026-12-07T15:00:00Z')],[])[0];
    if (!branch) throw new Error('Call branch missing');
    const stages = channelJourneyStages('a',branch,[]);
    expect(stages[0]?.nextAt).toBe('2026-12-07T15:00:00Z');
    expect(stages.slice(1).every(stage=>stage.nextAt===null)).toBe(true);
  });
});