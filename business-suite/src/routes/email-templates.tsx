import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/AppShell";
import { EmailTemplatesPanel } from "@/components/EmailTemplatesPanel";

export const Route = createFileRoute("/email-templates")({
  head: () => ({ meta: [
    { title: "Email Templates — Serving Foxes CRM" },
    { name: "description", content: "Configure shared and personal Funding and Energy email templates in Serving Foxes CRM." },
    { property: "og:title", content: "Email Templates — Serving Foxes CRM" },
    { property: "og:description", content: "Prepare Funding and Energy emails for your conversations." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: PersonalEmailTemplates,
});

function PersonalEmailTemplates() {
  return <AppShell title="Configure email templates"><EmailTemplatesPanel personal /></AppShell>;
}