import type { QueryClient, QueryKey } from '@tanstack/react-query';

const FOLLOW_UP_KEYS = new Set([
  'member-reminders', 'reminder-lead', 'lead-follow-up', 'lead-follow-up-engaged',
  'lead-timeline', 'leads', 'my-leads', 'my-followups-due', 'member-performance',
  'member-followup-leads', 'active-followup-summary', 'performance-schedule-prospects',
  'performance-records', 'prospect-contact-progress', 'prospect-call-allowed',
  'prospect-actionable-email-reply', 'lead-sms-consent', 'follow-up',
  'whatsapp-messages', 'whatsapp-conversation', 'whatsapp-lead-thread', 'whatsapp-lead-number',
]);

export function isConnectedFollowUpQuery(key: QueryKey) {
  return typeof key[0] === 'string' && FOLLOW_UP_KEYS.has(key[0]);
}

/** Fan existing successful-save invalidations out to every connected view, never writes. */
export function connectFollowUpCache(client: QueryClient) {
  let scheduled = false;
  let forwarding = false;
  let disposed = false;
  const unsubscribe = client.getQueryCache().subscribe(event => {
    if (disposed || forwarding || scheduled || event.type !== 'updated' ||
        event.action.type !== 'invalidate' || !isConnectedFollowUpQuery(event.query.queryKey)) return;
    scheduled = true;
    queueMicrotask(() => {
      scheduled = false;
      if (disposed) return;
      forwarding = true;
      void client.invalidateQueries({ predicate: query => isConnectedFollowUpQuery(query.queryKey) });
      forwarding = false;
    });
  });
  return () => { disposed = true; unsubscribe(); };
}