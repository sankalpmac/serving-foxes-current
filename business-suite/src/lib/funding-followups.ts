export function nextFollowupAt(sentAt: string, gap: number) {
  if (gap !== 2 && gap !== 3) throw new Error('Follow-ups must be 2–3 days apart.');
  return new Date(Date.parse(sentAt) + gap * 86400000).toISOString();
}
export function followupMustStop(replyAt: string | null, startedAt: string) {
  return Boolean(replyAt && Date.parse(replyAt) >= Date.parse(startedAt));
}