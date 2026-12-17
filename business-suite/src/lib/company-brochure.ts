import asset from '@/assets/who-are-serving-foxes.jpg.asset.json';
import { withinWhatsAppWindow } from './whatsapp';

export const companyBrochure = {
  filename: 'Who are Serving Foxes.jpg',
  url: asset.url,
  contentType: asset.content_type,
  size: asset.size,
};

export function brochureAttachments(selected: boolean) {
  return selected ? [companyBrochure] : [];
}

export function brochureWhatsAppPayload(phone: string, lastInbound: string | null, now = Date.now()) {
  if (!withinWhatsAppWindow(lastInbound, now)) throw new Error('The brochure can be sent on WhatsApp only within 24 hours of the customer’s latest reply. Your approved message has not been changed.');
  return {
    messaging_product: 'whatsapp', to: phone, type: 'image',
    image: { link: new URL(companyBrochure.url, 'https://servingfoxes.blankedge.co').href, caption: 'Who are Serving Foxes' },
  };
}