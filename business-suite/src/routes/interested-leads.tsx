import { createFileRoute } from '@tanstack/react-router';
import { AppShell } from '@/components/AppShell';
import { InterestedLeadsTable } from '@/components/InterestedLeadsTable';

export const Route = createFileRoute('/interested-leads')({
  head: () => ({ meta: [{ title: 'Interested leads — Serving Foxes' }, { name: 'description', content: 'Private list of Interested prospects.' }] }),
  component: InterestedLeads,
});

function InterestedLeads() {
  return <AppShell title="Interested leads"><InterestedLeadsTable /></AppShell>;
}
