import type { Channel } from './follow-up-engine';
import type { Reminder } from './member-reminders';

export type ChannelActivity = { channel: Channel; status: string; at: string };
export type JourneyTask = {
  lead_id: string; channel: string; step: number; status: string;
  due_at: string; done_at: string | null; delivery_state: string | null; result_note: string | null;
};
export type JourneyStage = { step: number; task: JourneyTask | null; nextAt: string | null };
export type FollowUpBranch = {
  channel: Channel; activity: ChannelActivity | null; reminder: Reminder | null;
  nextAt: string | null; blocked: boolean;
};
const CHANNELS: Channel[] = ['call_script', 'email', 'whatsapp', 'sms'];

/** Dates come from saved schedules, never from a guessed sequence offset. */
export function followUpBranches(leadId: string, reminders: Reminder[], activity: ChannelActivity[]): FollowUpBranch[] {
  return CHANNELS.map(channel => {
    const reminder = reminders.find(row => row.lead_id === leadId && row.channel === channel) ?? null;
    const latest = activity.filter(row => row.channel === channel)
      .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))[0] ?? null;
    return {
      channel, activity: latest, reminder,
      nextAt: reminder ? channel === 'call_script' ? reminder.lead.follow_up_at : reminder.due_at : null,
      blocked: Boolean(reminder?.reason || reminder?.bucket === 'blocked'),
    };
  });
}

export function nextProspectFollowUp(branches: FollowUpBranch[]): string | null {
  return branches.filter(branch => !branch.blocked && branch.nextAt && Number.isFinite(Date.parse(branch.nextAt)))
    .map(branch => branch.nextAt).sort((a,b) => Date.parse(a ?? '') - Date.parse(b ?? ''))[0] ?? null;
}

/** Thirteen visual stages are not thirteen sends: only saved channel tasks have dates/results. */
export function channelJourneyStages(leadId: string, branch: FollowUpBranch, tasks: JourneyTask[]): JourneyStage[] {
  const channelTasks = tasks.filter(task => task.lead_id === leadId && task.channel === branch.channel);
  return Array.from({ length: 13 }, (_, index) => {
    const step = index + 1;
    const task = channelTasks.find(item => item.step === step) ?? null;
    return { step, task, nextAt: task?.due_at ?? (channelTasks.length === 0 && step === 1 ? branch.nextAt : null) };
  });
}