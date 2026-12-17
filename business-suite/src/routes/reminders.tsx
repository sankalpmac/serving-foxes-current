import { createFileRoute } from '@tanstack/react-router';
import { AppShell } from '@/components/AppShell';
import { MemberReminders } from '@/components/MemberReminders';
import { useAuth } from '@/hooks/useAuth';
import { ZextProCard } from '@/components/ZextProCard';

export const Route=createFileRoute('/reminders')({
  head:()=>({meta:[{title:'My Follow-ups — Serving Foxes'},{name:'description',content:'Your upcoming calls, emails, WhatsApp and SMS follow-ups in Serving Foxes.'},{property:'og:title',content:'My Follow-ups — Serving Foxes'},{property:'og:description',content:'Stay on time with your next prospect conversations.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'}]}),
  component:()=>{const {user,role}=useAuth();return <AppShell title="Follow-ups"><ZextProCard role={role}/>{user?<MemberReminders member={user.id} allowEscalation/>:null}</AppShell>;},
});