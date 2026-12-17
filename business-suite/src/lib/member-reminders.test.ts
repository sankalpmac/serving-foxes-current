import { describe, expect, it } from 'vitest';
import { groupReminderProspects, prospectReminders, scopedReminders, reminderListRows, reminderSummary, reminderBucket, reminderTime, reminderPeriodDates, remindersAllowed, canViewAllReminders, canViewMemberFollowUps, type Reminder } from './member-reminders';
import { workingDue, shouldStop, sharedAttempts } from './follow-up-engine';

describe('member reminders', () => {
  it('lets Admin select another member’s follow-up list', () => {
    expect(canViewMemberFollowUps('admin','member-b',true,'admin')).toBe(true);
  });
  it('lets Team Leader view the same member lists and follow-up prospect details as Admin', () => {
    expect(canViewMemberFollowUps('leader','member-b',false,'senior_consultant')).toBe(true);
    expect(canViewMemberFollowUps('leader','member-b',false,'senior_consultant','follow-up-lead')).toBe(true);
    expect(remindersAllowed('leader','member-b',false,'senior_consultant')).toBe(true);
    expect(remindersAllowed(undefined,'member-b',false,'senior_consultant')).toBe(false);
  });
  it('keeps ordinary members and HR on their own follow-ups', () => {
    expect(canViewMemberFollowUps('member-a','member-b',false,'member')).toBe(false);
    expect(canViewMemberFollowUps('hr','member-b',false,'hr_consultant')).toBe(false);
    expect(canViewMemberFollowUps('member-a','member-a',false,'member')).toBe(true);
    expect(canViewMemberFollowUps(undefined,'member-a',true,'admin')).toBe(false);
  });
  it('defaults all-time to no date restriction', () => expect(reminderPeriodDates('all','2026-11-25T03:30:00Z')).toEqual({}));
  it('selects the current London day', () => expect(reminderPeriodDates('day','2027-06-30T23:30:00Z')).toEqual({from:'2027-07-01',to:'2027-07-01'}));
  it('selects the current Monday-to-Sunday week', () => expect(reminderPeriodDates('week','2026-11-25T03:30:00Z')).toEqual({from:'2026-11-23',to:'2026-11-29'}));
  it('selects the full current month', () => expect(reminderPeriodDates('month','2026-11-25T03:30:00Z')).toEqual({from:'2026-11-01',to:'2026-11-30'}));
  const row = (id: string, channel: Reminder['channel'], bucket: Reminder['bucket'] = 'due'): Reminder => ({
    lead_id: id, channel, bucket, due_at: '2026-11-25T09:00:00Z', task_id: null, title: 'Follow-up', reason: bucket === 'blocked' ? 'SMS consent needed' : null, last_contact_at: null,
    lead: { id, full_name: id } as Reminder['lead'],
  });
  it('shows a prospect once with all their follow-up channels', () => {
    const groups = groupReminderProspects([row('a','whatsapp'),row('a','sms','blocked'),row('a','whatsapp'),row('b','call_script')]);
    expect(groups.map(group=>group.lead_id)).toEqual(['a','b']);
    expect(groups[0]?.reminders.map(reminder=>reminder.channel)).toEqual(['whatsapp','sms']);
  });
  it('keeps every channel for the prospect opened from another follow-up list', () => {
    const rows = [row('a','call_script'),row('a','whatsapp'),row('a','sms','blocked'),row('b','email')];
    const result = prospectReminders(scopedReminders(rows,{prospectIds:['a']}),'all','all',0);
    expect(result.total).toBe(1);
    expect(result.rows.map(item=>item.channel)).toEqual(['call_script','whatsapp','sms']);
    expect(scopedReminders(rows,{prospectIds:[]})).toEqual([]);
  });
  it('searches the whole prospect without discarding its other channels', () => {
    const rows=[row('Local School Of Motoring','call_script'),row('Local School Of Motoring','sms','blocked'),row('Other prospect','email')];
    const result=prospectReminders(scopedReminders(rows,{search:' school of motoring '}),'all','all',0);
    expect(result.total).toBe(1);
    expect(result.rows.map(item=>item.channel)).toEqual(['call_script','sms']);
    expect(scopedReminders(rows,{search:'Missing prospect'})).toEqual([]);
  });
  it('counts and opens the same prospects in Performance and the shared follow-up list', () => {
    const dated=(id:string,channel:Reminder['channel'],at:string):Reminder=>({...row(id,channel),due_at:at,lead:{...row(id,channel).lead,follow_up_at:at,last_call_outcome:'callback'}});
    const rows=[dated('a','call_script','2026-11-24T12:00:00Z'),dated('a','whatsapp','2026-11-25T12:00:00Z'),dated('b','sms','2026-11-26T12:00:00Z'),row('c','call_script','blocked')];
    const now='2026-11-25T04:06:00Z';
    const summary=reminderSummary(rows,now);
    expect(summary).toEqual({active:3,callbacks:2,undated:1,overdue:1,today:1,upcoming:1});
    for(const kind of ['active','callbacks','undated','overdue','today','upcoming'] as const){
      expect(prospectReminders(reminderListRows(rows,kind,now),'all','all',0).total).toBe(summary[kind]);
    }
    expect(reminderListRows(rows,'overdue',now).map(item=>item.channel)).toEqual(['call_script','whatsapp']);
    expect(reminderListRows(rows,'undated',now).map(item=>item.lead_id)).toEqual(['c']);
  });
  it('uses London calendar boundaries rather than the browser day for linked date lists',()=>{
    const call=row('a','call_script');
    const rows=[{...call,due_at:'2027-06-30T23:30:00Z',lead:{...call.lead,follow_up_at:'2027-06-30T23:30:00Z'}}];
    expect(reminderSummary(rows,'2027-06-30T22:30:00Z').upcoming).toBe(1);
    expect(reminderSummary(rows,'2027-06-30T23:45:00Z').today).toBe(1);
    expect(reminderSummary(rows,'2027-06-30T23:45:00Z').overdue).toBe(0);
  });
  it('counts prospects rather than channel rows and retains other channels in each view', () => {
    const rows=[row('a','whatsapp'),row('a','sms','blocked'),row('b','call_script','upcoming')];
    const result=prospectReminders(rows,'blocked','all',0);
    expect(result.counts).toEqual({due:1,upcoming:1,blocked:1,all:2});
    expect(result.total).toBe(1);
    expect(result.rows.map(reminder=>reminder.channel)).toEqual(['whatsapp','sms']);
    expect(prospectReminders(rows,'due','sms',0).total).toBe(0);
    expect(prospectReminders(rows,'blocked','sms',0).total).toBe(1);
  });
  it('pages by fifty whole prospects without splitting their channels across pages', () => {
    const rows=Array.from({length:51},(_,i)=>[row(String(i).padStart(2,'0'),'sms'),row(String(i).padStart(2,'0'),'whatsapp')]).flat();
    const first=prospectReminders(rows,'all','all',0), second=prospectReminders(rows,'all','all',1);
    expect(first.total).toBe(51);expect(first.rows).toHaveLength(100);expect(second.rows).toHaveLength(2);
    expect(second.rows.map(reminder=>reminder.lead_id)).toEqual(['50','50']);
    expect(first.rows.some(reminder=>reminder.lead_id==='50')).toBe(false);
  });
  it('combines everyone’s prospects once while retaining their assignee and all channels', () => {
    const rows = [{...row('a','whatsapp'),member_name:'Diksha'}, {...row('a','sms'),member_name:'Diksha'}, {...row('b','call_script'),member_name:'Ankit'}];
    const result = prospectReminders(rows,'all','all',0);
    expect(result.total).toBe(2);
    expect(groupReminderProspects(result.rows).map(group=>group.reminders[0]?.member_name)).toEqual(['Diksha','Ankit']);
    expect(groupReminderProspects(result.rows)[0]?.reminders).toHaveLength(2);
  });
  it('filters inclusive UK dates, keeping all channels for matching prospects', () => {
    const rows = [row('a','whatsapp'), {...row('a','sms','upcoming'),due_at:'2026-11-26T09:00:00Z'}, {...row('b','call_script'),due_at:'2026-11-24T23:59:59Z'}, {...row('c','call_script'),due_at:'2026-11-25T23:59:59Z'}];
    const result = prospectReminders(rows,'all','all',0,{from:'2026-11-25',to:'2026-11-25'});
    expect(result.total).toBe(2);
    expect(result.rows.map(item=>item.lead_id)).toEqual(['a','a','c']);
    expect(result.counts).toEqual({all:2,due:2,upcoming:0,blocked:0});
    expect(prospectReminders(rows,'upcoming','sms',0,{to:'2026-11-25'}).total).toBe(0);
  });
  it('uses London daylight-saving dates and supports open date bounds', () => {
    const rows = [{...row('a','call_script'),due_at:'2027-06-30T23:30:00Z'}, {...row('b','sms'),due_at:'2027-07-01T23:30:00Z'}];
    expect(prospectReminders(rows,'all','all',0,{from:'2027-07-01',to:'2027-07-01'}).rows.map(item=>item.lead_id)).toEqual(['a']);
    expect(prospectReminders(rows,'all','all',0,{from:'2027-07-02'}).rows.map(item=>item.lead_id)).toEqual(['b']);
    expect(prospectReminders(rows,'all','all',0,{to:'2027-07-01'}).rows.map(item=>item.lead_id)).toEqual(['a']);
    expect(prospectReminders(rows,'all','all',0,{from:'2027-07-02',to:'2027-07-01'}).total).toBe(0);
  });
  it('reminds at the configured channel time and rolls weekends forward', () => {
    expect(workingDue('2026-11-20T11:00:00Z',3,'email',[])).toBe('2026-11-23T09:00:00.000Z');
    expect(workingDue('2026-11-20T11:00:00Z',3,'call_script',[])).toBe('2026-11-23T10:30:00.000Z');
    expect(workingDue('2026-11-20T11:00:00Z',3,'whatsapp',[])).toBe('2026-11-23T12:30:00.000Z');
    expect(workingDue('2026-11-20T11:00:00Z',3,'sms',[])).toBe('2026-11-23T16:30:00.000Z');
  });
  it('becomes due at the exact stored time', () => {
    expect(reminderBucket('2026-11-24T09:00:00Z',null,'2026-11-24T08:59:59Z')).toBe('upcoming');
    expect(reminderBucket('2026-11-24T09:00:00Z',null,'2026-11-24T09:00:00Z')).toBe('due');
  });
  it('keeps missing-consent reminders blocked', () => expect(reminderBucket('2026-11-23T09:00:00Z','SMS consent needed','2026-11-24T09:00:00Z')).toBe('blocked'));
  it('allows own reminders and an Admin-selected member only', () => {
    expect(remindersAllowed('member-a','member-a',false)).toBe(true);
    expect(remindersAllowed('member-b','member-a',false)).toBe(false);
    expect(remindersAllowed(undefined,'member-a',true)).toBe(false);
    expect(remindersAllowed('admin','member-a',true)).toBe(true);
  });
  it('keeps thirteen-follow-up completion and decline stopping rules', () => {
    expect(sharedAttempts(13,true)).toBe(13);
    expect(shouldStop('not interested')).toBe(true);
    expect(shouldStop('interested',true)).toBe(true);
    expect(shouldStop('callback',false,true)).toBe(true);
    expect(shouldStop('callback')).toBe(false);
  });
  it('shows UK local time across daylight saving', () => expect(reminderTime('2027-03-30T11:30:00Z')).toBe('Tue 30 Mar · 12:30'));
  it('opens the Everyone follow-ups view to Admin and Team Leader only', () => {
    expect(canViewAllReminders('admin', true)).toBe(true);
    expect(canViewAllReminders('senior_consultant', false)).toBe(true);
    expect(canViewAllReminders('member', false)).toBe(false);
    expect(canViewAllReminders('hr_consultant', false)).toBe(false);
    expect(canViewAllReminders(null, false)).toBe(false);
  });
});