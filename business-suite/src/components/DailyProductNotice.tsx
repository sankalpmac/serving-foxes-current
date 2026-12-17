import * as Dialog from '@radix-ui/react-dialog';
import { useEffect, useState } from 'react';
import { BookOpen, Check, Clock } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { londonLearningDay } from '@/lib/learning-daily';
import { loginLearningProduct, loginReadingRemaining } from '@/lib/learning-login';

export function DailyProductNotice() {
  const { user, isApproved, loading, signOut, role } = useAuth();
  const [shownKey, setShownKey] = useState<string | null>(null);
  const [day, setDay] = useState('');
  const [completed, setCompleted] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const key = user && day ? `sf-product-reading:${user.id}:${day}` : '';
  const product = loginLearningProduct(day);
  useEffect(() => {
    const update = () => setDay(londonLearningDay(new Date()));
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    setElapsed(0);
    if (!key) { setCompleted(null); return; }
    try { setCompleted(localStorage.getItem(key) === 'read' ? key : null); }
    catch { setCompleted(null); }
  }, [key]);
  const active = !loading && isApproved && role !== 'admin' && Boolean(user) && Boolean(product) && (completed !== key || shownKey === key) && completed !== `done:${key}`;
  useEffect(() => {
    if (!active || !key || shownKey === key) return;
    setShownKey(key);
    try { localStorage.setItem(key, 'read'); } catch { /* Storage unavailable: show again next visit. */ }
  }, [active, key, shownKey]);
  useEffect(() => {
    if (!active) return;
    let previous = performance.now();
    const timer = window.setInterval(() => {
      const current = performance.now();
      const delta = Math.min(500, current - previous);
      previous = current;
      if (document.visibilityState === 'visible' && !document.querySelector('[data-growth-notice]')) setElapsed(value => value + delta);
    }, 250);
    return () => window.clearInterval(timer);
  }, [active, key]);
  if (!active || !product) return null;
  const remaining = loginReadingRemaining(elapsed);
  return <Dialog.Root open><Dialog.Portal>
    <Dialog.Overlay className="fixed inset-0 z-[90] bg-background" />
    <Dialog.Content className="fixed inset-0 z-[91] flex min-w-0 flex-col bg-background text-foreground outline-none" onEscapeKeyDown={event => event.preventDefault()} onPointerDownOutside={event => event.preventDefault()} onInteractOutside={event => event.preventDefault()}>
      <header className="border-b border-border bg-card px-5 py-5 sm:px-8"><div className="mx-auto flex max-w-4xl items-center gap-3 text-primary"><BookOpen className="size-5"/><span className="font-semibold">Know your products</span></div></header>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-8 sm:px-8 sm:py-12"><div className="mx-auto max-w-4xl">
        <p className="mb-4 text-sm font-semibold text-primary">{product.section} · {day}</p>
        {product.logo?<img src={product.logo} alt={`${product.name} logo`} className="mb-6 h-20 w-48 object-contain object-left"/>:null}
        <Dialog.Title className="font-display text-3xl font-bold sm:text-5xl">{product.name}</Dialog.Title>
        <Dialog.Description className="mt-4 text-lg leading-relaxed text-muted-foreground">{product.products}</Dialog.Description>
        <section className="mt-8 border-t border-border pt-6"><h2 className="text-xl font-semibold">How it works</h2><p className="mt-3 text-base leading-8">{product.details}</p></section>
        <section className="mt-7 border-t border-border pt-6"><h2 className="text-xl font-semibold">Who it suits</h2><p className="mt-3 text-base leading-8">{product.fit}</p></section>
        {product.note?<p className="mt-6 text-sm leading-7 text-muted-foreground">{product.note}</p>:null}
      </div></div>
      <footer className="shrink-0 border-t border-border bg-card px-5 py-4 sm:px-8"><div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-3"><p className="flex items-center gap-2 text-sm"><Clock className="size-4 text-primary"/><span>{remaining?<>Reading time <strong className="tabular-nums">{remaining}s</strong></>:'Ready to continue'}</span></p><div className="flex gap-2"><Button variant="ghost" onClick={()=>void signOut()}>Sign out</Button><Button disabled={remaining>0} onClick={()=>{if(remaining>0)return;try{localStorage.setItem(key,'read');}catch{/* Keep completion for this visit when storage is unavailable. */}setCompleted(`done:${key}`);}}><Check className="size-4"/>Continue</Button></div></div></footer>
    </Dialog.Content>
  </Dialog.Portal></Dialog.Root>;
}