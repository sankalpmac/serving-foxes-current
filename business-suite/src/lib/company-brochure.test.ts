import { describe, expect, it } from 'vitest';
import { brochureAttachments, brochureWhatsAppPayload, companyBrochure } from './company-brochure';

describe('optional Serving Foxes brochure', () => {
  it('attaches only when the sender selects it', () => {
    expect(brochureAttachments(false)).toEqual([]);
    expect(brochureAttachments(true)).toEqual([companyBrochure]);
  });
  it('sends the selected image separately without modifying a template', () => {
    const now = Date.parse('2026-11-19T12:00:00Z');
    const payload = brochureWhatsAppPayload('447700900123', '2026-11-19T11:00:00Z', now);
    expect(payload.type).toBe('image');
    expect(payload.image.link).toContain('/who-are-serving-foxes.jpg');
    expect(payload).not.toHaveProperty('template');
  });
  it('rejects an image outside the customer reply window', () => {
    const now = Date.parse('2026-11-19T12:00:00Z');
    expect(() => brochureWhatsAppPayload('447700900123', null, now)).toThrow('24 hours');
    expect(() => brochureWhatsAppPayload('447700900123', '2026-11-18T11:59:59Z', now)).toThrow('24 hours');
  });
});