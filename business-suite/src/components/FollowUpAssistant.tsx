import { useState, type FormEvent } from 'react';
import { Link } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { ArrowUp, ExternalLink, Loader2, MessageSquareText, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useAuth } from '@/hooks/useAuth';
import { ASSISTANT_FALLBACK, assistantBucket, assistantPriority, matchAssistantIntent, overdueDays, type AssistantRequest } from '@/lib/follow-up-assistant';
import { readAssistantCallers, readFollowUpAssistant } from '@/lib/follow-up-assistant.functions';
import { askAssistant } from '@/lib/assistant-chat.functions';
import { assistantActionRequest } from '@/lib/assistant-follow-up-actions';
import { AssistantProspectPanel } from './AssistantProspectPanel';
import { ProspectCallButton } from './ProspectCallButton';

type Message = { id: number; text: string; request: AssistantRequest; ai?: boolean };
const QUICK = new Set(['Who is overdue?', 'Due today', 'Next 7 days', 'Most urgent (Interested/Callback)', 'My follow-ups', 'Summary', 'Unassigned follow-ups']);
const CHIPS = ['Who is overdue?', 'Due today', 'Next 7 days', 'Most urgent (Interested/Callback)', 'My follow-ups', 'Summary'];
const DUE_LABEL = { overdue: 'Overdue', 'today-passed': 'Today · time passed', 'today-later': 'Later today', tomorrow: 'Tomorrow', week: 'Next 7 days', later: 'Later', none: 'No date' };
const dateLabel = (at: string) => new Date(at).toLocaleString('en-GB', { timeZone: 'Europe/London', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export function FollowUpAssistant() {
  const { user, role } = useAuth();
  return <AssistantSession key={`${user?.id ?? 'signed-out'}-${role}`} />;
}

function AssistantSession() {
  const { user, role } = useAuth();
  const manager = role === 'admin';
  const read = useServerFn(readFollowUpAssistant);
  const readCallers = useServerFn(readAssistantCallers);
  const [callerId, setCallerId] = useState('all');
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<Message[]>([]);
  const callers = useQuery({ queryKey: ['assistant-callers', user?.id], queryFn: () => readCallers(), enabled: manager && Boolean(user?.id), staleTime: 60_000 });
  const scope = manager && callerId !== 'all' ? { callerId } : {};
  const summary = useQuery({ queryKey: ['assistant-summary', user?.id, callerId], queryFn: () => read({ data: { intent: 'summary', ...scope } }), enabled: Boolean(user?.id), refetchInterval: 30_000 });
  function ask(text: string) {
    const request = matchAssistantIntent(text, manager, callers.data ?? []);
    const matched = { ...scope, ...request };
    if (!manager) { delete matched.callerId; matched.mine = true; }
    const ai = !QUICK.has(text);
    setMessages(previous => [...previous.slice(-7), { id: (previous.at(-1)?.id ?? 0) + 1, text, request: matched, ai }]);
    setInput('');
  }
  function submit(event: FormEvent) { event.preventDefault(); if (input.trim()) ask(input.trim()); }
  const counts = summary.data?.kind === 'summary' ? summary.data.counts : null;
  return <div className="mx-auto max-w-7xl space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <Badge variant="outline"><MessageSquareText className="mr-1.5 size-3.5" />Assistant</Badge>
      <div className="flex flex-wrap items-center gap-2">
        {manager ? <Select value={callerId} onValueChange={setCallerId}><SelectTrigger aria-label="Filter follow-ups by caller" className="w-56"><SelectValue placeholder="All callers" /></SelectTrigger><SelectContent><SelectItem value="all">All callers</SelectItem>{(callers.data ?? []).map(person => <SelectItem key={person.id} value={person.id}>{person.name}</SelectItem>)}</SelectContent></Select> : null}
        <span className="text-xs text-muted-foreground">{summary.data ? `Updated ${new Date(summary.data.now).toLocaleTimeString('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit' })} London` : 'Live counts'}</span>
        <Button variant="ghost" size="icon" aria-label="Refresh follow-up counts" disabled={summary.isFetching} onClick={() => void summary.refetch()}><RefreshCw className={summary.isFetching ? 'size-4 animate-spin' : 'size-4'} /></Button>
      </div>
    </div>
    {callers.error ? <p role="alert" className="text-sm text-destructive">Caller names are unavailable. <Button variant="link" onClick={() => void callers.refetch()}>Retry</Button></p> : null}
    {summary.error ? <p role="alert" className="text-sm text-destructive">Couldn’t load live counts. <Button variant="link" onClick={() => void summary.refetch()}>Retry</Button></p> : <div className={`grid grid-cols-2 gap-3 ${manager ? 'lg:grid-cols-4' : 'lg:grid-cols-3'}`}>
      {([['overdue','Overdue','Who is overdue?'],['today','Due today','Due today'],['week','Next 7 days','Next 7 days'], ...(manager ? [['unassigned','Unassigned','Unassigned follow-ups']] : [])] as string[][]).map(([key, label, question]) => key && question ? <Button key={key} variant="outline" className="h-auto min-h-24 flex-col items-start gap-1 bg-card px-4 py-3" onClick={() => ask(question)}><span className="text-xs font-medium text-muted-foreground">{label}</span><span className={`text-2xl font-semibold tabular-nums ${key === 'overdue' ? 'text-destructive' : key === 'today' ? 'text-primary' : 'text-foreground'}`}>{counts?.[key]?.toLocaleString() ?? '—'}</span></Button> : null)}
    </div>}
    <div className="space-y-4 pt-3">
        <div className="flex flex-wrap gap-2">{[...CHIPS, ...(manager ? ['Unassigned follow-ups'] : [])].map(chip => <Button key={chip} variant="outline" size="sm" className="h-auto min-h-8 whitespace-normal text-left" onClick={() => ask(chip)}>{chip}</Button>)}</div>
        <div role="log" aria-label="Follow-up conversation" className="space-y-6">
          {messages.length === 0 ? <div className="flex min-h-40 items-center justify-center border-y border-border text-sm text-muted-foreground">Hi, I’m Assistant. Ask me anything about your prospects, calls, follow-ups, replies, attendance or Learning.</div> : messages.map(message => <section key={`${user?.id}-${message.id}`} className="space-y-3">
            <div className="flex justify-end"><p className="max-w-[85%] break-words rounded-lg bg-primary/10 px-4 py-2 text-sm text-foreground">{message.text}</p></div>
            {message.ai ? <AiAnswer request={message.request} question={message.text} id={`${user?.id}-${message.id}`} /> : <AssistantAnswer request={message.request} userId={user?.id ?? ''} />}
          </section>)}
        </div>
        <form onSubmit={submit} className="sticky bottom-0 flex items-center gap-2 border-t border-border bg-background py-3">
          <Input aria-label="Ask Assistant" placeholder={manager ? "Ask about prospects, Performance or Analytics…" : "Ask about my leads, follow-ups or Performance…"} maxLength={200} value={input} onChange={event => setInput(event.target.value)} className="min-w-0 flex-1" />
          <Button type="submit" size="icon" aria-label="Ask assistant" disabled={!input.trim()}><ArrowUp className="size-4" /></Button>
        </form>
    </div>
  </div>;
}

function AssistantAnswer({ request, userId }: { request: AssistantRequest; userId: string }) {
  const read = useServerFn(readFollowUpAssistant);
  const [cursor, setCursor] = useState<{ at: string; id: string } | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const result = useQuery({
    queryKey: ['assistant-answer', userId, request, cursor], enabled: Boolean(userId) && request.intent !== 'unknown', refetchInterval: 30_000,
    queryFn: () => {
      if (request.intent === 'unknown') throw new Error('Unsupported question');
      return read({ data: { ...request, intent: request.intent, ...(cursor ? { cursor } : {}) } });
    },
  });
  if (request.intent === 'unknown') return <p className="text-sm text-muted-foreground">{ASSISTANT_FALLBACK}</p>;
  if (result.isPending) return <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />Checking live follow-ups…</p>;
  if (result.error) return <div role="alert" className="text-sm text-destructive">Couldn’t load these follow-ups. <Button variant="link" onClick={() => void result.refetch()}>Retry</Button></div>;
  const data = result.data;
  if (!data) return null;
  if (data.kind === 'summary') return <dl className="flex flex-wrap gap-6 border-y border-border py-4">{Object.entries(data.counts).map(([key,value]) => <div key={key}><dt className="text-xs text-muted-foreground">{key === 'week' ? 'Next 7 days' : key === 'today' ? 'Due today' : key === 'unassigned' ? 'Unassigned' : 'Overdue'}</dt><dd className="text-xl font-semibold tabular-nums">{value.toLocaleString()}</dd></div>)}</dl>;
  if (!data.rows.length) return <p className="text-sm text-muted-foreground">No matching follow-ups in your current view.</p>;
  const now = new Date(data.now);
  return <div className="min-w-0 space-y-3">
    <div className="overflow-x-auto rounded-lg border border-border">
      <table className="w-full min-w-[960px] text-left text-xs"><caption className="border-b border-border bg-muted/40 px-3 py-2 text-left text-sm font-medium">{data.rows.length} follow-ups · earliest first{result.isFetching ? ' · Refreshing…' : ''}</caption>
        <thead className="bg-muted/50 text-muted-foreground"><tr>{['Lead / company','Outcome','Due (London)','Overdue by','Note', ...(data.manager ? ['Caller'] : []), 'Actions'].map(label => <th key={label} className="px-3 py-2 font-medium">{label}</th>)}</tr></thead>
        <tbody className="divide-y divide-border">{data.rows.map(lead => {
          const days = overdueDays(lead.follow_up_at, now);
          const priority = assistantPriority(lead.last_call_outcome);
          return <tr key={lead.id} className="align-top">
            <td className="max-w-60 px-3 py-3"><Link to="/marketing" search={{ prospect: lead.id }} className="inline-flex items-start gap-1 font-semibold text-primary hover:underline">{lead.full_name || lead.company || 'Unnamed prospect'}<ExternalLink className="mt-0.5 size-3 shrink-0" /></Link><p className="mt-1 break-words text-muted-foreground">{lead.company}</p><p className="mt-1 tabular-nums">{lead.phone || 'No phone'}</p></td>
            <td className="px-3 py-3"><p className="capitalize">{lead.last_call_outcome?.replaceAll('_', ' ') || '—'}</p>{priority ? <span className="mt-1 block font-medium text-primary">{priority}</span> : null}</td>
            <td className="px-3 py-3"><p>{dateLabel(lead.follow_up_at)}</p><p className="mt-1 text-muted-foreground">{DUE_LABEL[assistantBucket(lead.follow_up_at, now)]}</p></td>
            <td className="px-3 py-3">{days > 0 ? <span className="font-medium text-destructive">{days} {days === 1 ? 'day' : 'days'} overdue</span> : '—'}</td>
            <td className="max-w-72 whitespace-pre-wrap break-words px-3 py-3">{lead.follow_up_note || '—'}</td>
            {data.manager ? <td className="max-w-44 break-words px-3 py-3">{lead.assigned_to ? data.callers.find(person => person.id === lead.assigned_to)?.name || 'Assigned caller' : <Badge variant="outline">Unassigned</Badge>}</td> : null}
            <td className="px-3 py-3"><div className="flex flex-col items-start gap-2"><ProspectCallButton leadId={lead.id} name={lead.full_name || lead.company || 'prospect'} disabled={!lead.phone}/><Button size="sm" variant="outline" aria-expanded={selectedId === lead.id} onClick={() => setSelectedId(selectedId === lead.id ? null : lead.id)}>{selectedId === lead.id ? 'Close follow-up' : 'Open follow-up'}</Button></div></td>
          </tr>;
        })}</tbody>
      </table>
    </div>
    {selectedId && data.rows.some(lead => lead.id === selectedId) ? <AssistantProspectPanel key={selectedId} leadId={selectedId}/> : null}
    {data.cursor ? <Button variant="outline" size="sm" disabled={result.isFetching} onClick={() => setCursor(data.cursor)}>Show more</Button> : null}
  </div>;
}

function AiAnswer({ question, id, request }: { question: string; id: string; request: AssistantRequest }) {
  const { user } = useAuth();
  const actionRequest = assistantActionRequest(question, request);
  const ask = useServerFn(askAssistant);
  const result = useQuery({ queryKey: ['assistant-ai', id, question], queryFn: () => ask({ data: { messages: [{ role: 'user', text: question }], ...(request.callerId ? { callerId: request.callerId } : {}) } }), staleTime: Infinity, gcTime: 0, retry: false, refetchOnWindowFocus: false });
  if (result.isPending) return <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />Assistant is looking that up…</p>;
  if (result.error) return <div role="alert" className="text-sm text-destructive">Assistant couldn’t answer. <Button variant="link" onClick={() => void result.refetch()}>Try again</Button></div>;
  return <div className="min-w-0 space-y-3"><Button variant="ghost" size="icon" aria-label="Refresh this answer" disabled={result.isFetching} onClick={() => void result.refetch()}><RefreshCw className="size-4" /></Button><div className="max-w-[85%] whitespace-pre-wrap break-words rounded-lg border border-border bg-card px-4 py-3 text-sm leading-relaxed text-foreground">{result.data.text}</div>{actionRequest ? <AssistantAnswer request={actionRequest} userId={user?.id ?? ''}/> : null}</div>;
}

