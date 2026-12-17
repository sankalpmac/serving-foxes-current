import { createFileRoute } from '@tanstack/react-router';
import { AppShell } from '@/components/AppShell';
import { ZextProCard } from '@/components/ZextProCard';
import { LearningProductCard, type LearningProduct } from '@/components/LearningProductCard';
import { useAuth } from '@/hooks/useAuth';
import edfImage from '@/assets/lms/edf-sample-bill.png';
import teyaImage from '@/assets/lms/teya-terminal.png';
import sumupImage from '@/assets/lms/sumup-reader.png';
import terminalsImage from '@/assets/lms/card-terminals-overview.png';
import worldpayImage from '@/assets/lms/worldpay-dx8000.png';
import { LearningCompanyDirectory } from '@/components/LearningCompanyDirectory';

export const Route = createFileRoute('/_authenticated/lms')({
  head: () => ({ meta: [
    { title: 'Learning — Serving Foxes' },
    { name: 'description', content: 'Your Serving Foxes training hub: ZEXT PRO courses and daily SME funding and payment terminal products.' },
    { property: 'og:title', content: 'Learning — Serving Foxes' },
    { property: 'og:description', content: 'Know your products and open your ZEXT PRO training from Serving Foxes.' },
    { property: 'og:type', content: 'website' },
    { name: 'twitter:card', content: 'summary_large_image' },
  ] }),
  component: LearningPage,
});

const PRODUCTS: LearningProduct[] = [
  {
    title: 'Teya card terminal',
    text: 'Teya is a card payment provider. Its Android smart terminal takes contactless and chip payments, and comes with a phone app and a Visa business card for the account. Customers with terminals like this often compare transaction fees, monthly costs and how quickly money reaches their account, so know what the device and app do before you talk to them.',
    image: '/lms/teya-terminal.png',
    fallbackImage: teyaImage,
    alt: 'Teya Android smart card terminal, phone app and Visa business card',
  },
  {
    title: 'SumUp countertop reader',
    text: "SumUp's countertop terminal is a small, simple reader with a touchscreen and a contactless prompt, shown here with a SumUp business card. It is popular with small businesses and market traders who want an easy way to take card payments without a heavy commitment. Use it as a reference for how entry-level readers differ from full smart terminals.",
    image: '/lms/sumup-reader.png',
    fallbackImage: sumupImage,
    alt: 'SumUp countertop touchscreen card reader and business card',
  },
  {
    title: 'Card terminals at a glance',
    text: 'A mix of terminals from different providers, including Ingenico Move models, SumUp, Dojo and PayPal. Devices range from handheld portable units to countertop terminals and small mobile readers. When you speak to a customer, ask which device they use and how they take payments today so you can compare options properly.',
    image: '/lms/card-terminals-overview.png',
    fallbackImage: terminalsImage,
    alt: 'Card terminals from Ingenico, SumUp, Dojo and PayPal',
  },
  {
    title: 'Worldpay DX8000',
    text: 'The Worldpay DX8000 is an Ingenico Android smart payment terminal with a large touchscreen. It accepts chip and contactless payments, including mobile wallets, and connects through Wi-Fi or 4G so businesses can take payments at the counter or on the move. When talking to a customer using this terminal, ask about their transaction fees, monthly rental, settlement times and connectivity needs before comparing alternatives.',
    image: '/lms/worldpay-dx8000.png',
    fallbackImage: worldpayImage,
    alt: 'Worldpay DX8000 Ingenico smart card payment terminal',
  },
  {
    title: 'Reading a business energy bill',
    text: "This is a sample EDF business electricity invoice, marked 'Sample bill' on the page. It shows the layout customers will show you: the invoice period and issue date, the payment due date and terms, then a summary that separates supply charges (consumption and fixed charges) from distribution, transmission, volume management and other charges. VAT is added at different rates to reach the total to pay. Learn where each line sits so you can explain a customer's bill clearly.",
    image: '/lms/edf-sample-bill.png',
    fallbackImage: edfImage,
    alt: 'Sample EDF business electricity invoice',
  },
];

function LearningPage() {
  const { role } = useAuth();
  return (
    <AppShell title="Learning" subtitle="Your training hub. Courses and tests live in ZEXT PRO.">
      <ZextProCard role={role} />
      {role === 'admin' ? <section aria-labelledby="learning-products" className="space-y-4">
        <h2 id="learning-products" className="text-lg font-semibold">Know your products</h2>
        <div className="grid min-w-0 grid-cols-1 items-start gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {PRODUCTS.map(product => <LearningProductCard key={product.image} product={product} />)}
        </div>
        <p className="text-xs text-muted-foreground">Product pictures are third-party images shown for internal training only.</p>
      </section> : null}
      <LearningCompanyDirectory daily={role !== 'admin'} />
    </AppShell>
  );
}