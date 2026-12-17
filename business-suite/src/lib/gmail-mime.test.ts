import { describe, expect, it } from 'vitest';
import { buildRawEmail } from './gmail.server';

const options = { to: 'customer@example.com', fromName: 'Member', fromEmail: 'energy@example.com', subject: 'Review', body: 'Plain text' };
function decode(raw: string) { return atob(raw.replace(/-/g, '+').replace(/_/g, '/')); }

describe('Gmail message alternatives', () => {
  it('retains plain text and includes HTML when supplied', () => {
    const raw = decode(buildRawEmail({ ...options, htmlBody: '<p>Footer image</p>' }));
    expect(raw).toContain('Content-Type: multipart/alternative');
    expect(raw).toContain('Content-Type: text/plain');
    expect(raw).toContain('Content-Type: text/html');
    expect(raw).toContain(btoa(options.body));
    expect(raw).toContain(btoa('<p>Footer image</p>'));
  });
  it('keeps other emails plain text', () => {
    const raw = decode(buildRawEmail(options));
    expect(raw).not.toContain('multipart/alternative');
    expect(raw).toContain('Content-Type: text/plain');
  });
  it('retains attachments alongside both message alternatives', () => {
    const raw = decode(buildRawEmail({ ...options, htmlBody: '<p>Footer</p>', attachments: [{ filename: 'bill.pdf', contentType: 'application/pdf', bytes: new Uint8Array([1, 2, 3]) }] }));
    expect(raw).toContain('multipart/mixed');
    expect(raw).toContain('multipart/alternative');
    expect(raw).toContain('Content-Disposition: attachment; filename="bill.pdf"');
    expect(raw).toContain('AQID');
  });
});