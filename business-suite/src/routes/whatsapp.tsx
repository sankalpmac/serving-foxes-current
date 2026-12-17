import { createFileRoute } from '@tanstack/react-router';
import { AppShell } from '@/components/AppShell';
import { WhatsAppInboxPanel } from '@/components/WhatsAppInboxPanel';
export const Route=createFileRoute('/whatsapp')({head:()=>({meta:[{title:'WhatsApp inbox — Serving Foxes'},{name:'description',content:'Funding WhatsApp conversations, incoming replies and delivery updates.'},{property:'og:title',content:'WhatsApp inbox — Serving Foxes'},{property:'og:description',content:'Manage Funding WhatsApp messages separately from email.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary_large_image'}]}),component:WhatsAppInbox});
function WhatsAppInbox(){return <AppShell title="WhatsApp inbox"><WhatsAppInboxPanel/></AppShell>;}
