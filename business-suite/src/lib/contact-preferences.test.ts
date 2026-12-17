import { describe, it, expect } from 'vitest';
import { createClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import { assertContactOpen, assertEmailFollowUpOpen } from './contact-preferences.server';

describe('Cross-channel send guard',()=>{
  it.each(['email','whatsapp','call','sms'])('blocks %s when the prospect opted out',async()=>{
    const client=createClient<Database>('https://example.test','test-key',{auth:{persistSession:false},global:{fetch:async()=>new Response('false',{headers:{'Content-Type':'application/json'}})}});
    await expect(assertContactOpen(client,'prospect-id')).rejects.toThrow('Contact stopped');
  });
  it('allows contact only when the saved preference is open',async()=>{
    const client=createClient<Database>('https://example.test','test-key',{auth:{persistSession:false},global:{fetch:async()=>new Response('true',{headers:{'Content-Type':'application/json'}})}});
    await expect(assertContactOpen(client,'prospect-id')).resolves.toBeUndefined();
  });
  it('fails closed when contact preferences cannot be checked',async()=>{
    const client=createClient<Database>('https://example.test','test-key',{auth:{persistSession:false},global:{fetch:async()=>new Response('{"message":"unavailable"}',{status:503})}});
    await expect(assertContactOpen(client,'prospect-id')).rejects.toThrow('Nothing sent');
  });
  it('blocks automated email after a saved reply or bounce',async()=>{
    const client=createClient<Database>('https://example.test','test-key',{auth:{persistSession:false},global:{fetch:async()=>new Response('false',{headers:{'Content-Type':'application/json'}})}});
    await expect(assertEmailFollowUpOpen(client,'prospect-id')).rejects.toThrow('Email follow-ups are stopped');
  });
  it('fails closed when email reply screening is unavailable',async()=>{
    const client=createClient<Database>('https://example.test','test-key',{auth:{persistSession:false},global:{fetch:async()=>new Response('{"message":"unavailable"}',{status:503})}});
    await expect(assertEmailFollowUpOpen(client,'prospect-id')).rejects.toThrow('Nothing sent');
  });
});