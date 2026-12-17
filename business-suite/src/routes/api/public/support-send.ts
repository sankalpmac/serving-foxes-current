import { createFileRoute } from '@tanstack/react-router';
import { SUPPORT_CORS } from '@/lib/support-send';

export const Route = createFileRoute('/api/public/support-send')({
  server: { handlers: {
    OPTIONS: async () => new Response(null, { status: 204, headers: SUPPORT_CORS }),
    POST: async ({ request }) => {
      const { handleSupportSend } = await import('@/lib/support-send.server');
      return handleSupportSend(request);
    },
  } },
});