import image from '@/assets/energy-ombudsman.png.asset.json';

export const energyFooterImageUrl = new URL(image.url, 'https://servingfoxes.blankedge.co').href;

/** Plain email text is escaped before adding the fixed, supplied footer image. */
export function energyEmailHtml(body: string, kind: string): string | undefined {
  if (kind !== 'energy') return undefined;
  const escaped = body.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  return `<div>${escaped.replace(/\r?\n/g, '<br>')}</div><br><img src="${energyFooterImageUrl}" alt="Energy Ombudsman" width="280" style="max-width:100%;height:auto;display:block">`;
}