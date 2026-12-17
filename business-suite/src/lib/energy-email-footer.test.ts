import { describe, expect, it } from 'vitest';
import { energyEmailHtml, energyFooterImageUrl } from './energy-email-footer';

describe('Energy footer', () => {
  it('adds the supplied image after the sending member and contact details', () => {
    const html = energyEmailHtml('Diksha\nServing Foxes\nCall: 02080979100\nwww.servingfoxes.co.uk', 'energy');
    expect(html).toContain('Diksha<br>Serving Foxes<br>Call: 02080979100<br>www.servingfoxes.co.uk</div><br><img');
    expect(html).toContain(`src="${energyFooterImageUrl}"`);
    expect(energyFooterImageUrl).toMatch(/^https:\/\//);
  });
  it('does not add the image to Funding or Hiring emails', () => {
    expect(energyEmailHtml('Hello', 'funding')).toBeUndefined();
    expect(energyEmailHtml('Hello', 'hiring')).toBeUndefined();
  });
  it('keeps edited email text inert', () => {
    expect(energyEmailHtml('<script>alert("x")</script>', 'energy')).not.toContain('<script>');
  });
});