import type { AssistantRequest } from './follow-up-assistant';

/** Only explicit follow-up questions attach actionable, authenticated results. */
export function assistantActionRequest(question: string, request: AssistantRequest): AssistantRequest | null {
  if (!/\bfollow[\s-]?ups?\b|\boverdue\b|\bcallbacks?\b/i.test(question)) return null;
  if (request.intent === 'summary') return null;
  return { ...request, intent: request.intent === 'unknown' ? 'all' : request.intent };
}