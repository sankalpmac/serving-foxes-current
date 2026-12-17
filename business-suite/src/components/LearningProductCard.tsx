import { useState } from 'react';
import { Image as ImageIcon, Expand } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';

export type LearningProduct = { title: string; text: string; image: string; alt: string; fallbackImage: string };

export function LearningProductCard({ product }: { product: LearningProduct }) {
  const [missing, setMissing] = useState(false);
  const [open, setOpen] = useState(false);
  const [image, setImage] = useState(product.image);
  const imageFailed = () => {
    if (image !== product.fallbackImage) setImage(product.fallbackImage);
    else { setMissing(true); setOpen(false); }
  };
  return (
    <article className="min-w-0 overflow-hidden rounded-lg border border-border bg-card">
      <div className="m-3 flex aspect-[4/3] items-center justify-center overflow-hidden rounded-md bg-muted">
        {missing ? (
          <div className="flex flex-col items-center gap-2 text-sm text-muted-foreground" role="img" aria-label={`${product.alt} — image coming soon`}>
            <ImageIcon className="size-8" aria-hidden="true" />
            <span>Image coming soon</span>
          </div>
        ) : (
          <Button variant="ghost" className="relative h-full w-full rounded-md p-3" aria-label={`Enlarge ${product.alt}`} title={`Enlarge ${product.alt}`} onClick={() => setOpen(true)}>
            <img src={image} alt={product.alt} className="h-full w-full object-contain" onError={imageFailed} />
            <Expand className="absolute bottom-2 right-2 size-4 text-muted-foreground" aria-hidden="true" />
          </Button>
        )}
      </div>
      <div className="space-y-3 px-4 pb-5 pt-1">
        <h3 className="text-base font-bold">{product.title}</h3>
        <p className="text-sm leading-relaxed text-muted-foreground">{product.text}</p>
      </div>
      <Dialog open={open && !missing} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90dvh] max-w-4xl overflow-y-auto">
          <DialogHeader><DialogTitle>{product.title}</DialogTitle></DialogHeader>
          <div className="flex min-h-0 justify-center rounded-md bg-muted p-3">
            <img src={image} alt={product.alt} className="max-h-[70dvh] w-full object-contain" onError={imageFailed} />
          </div>
        </DialogContent>
      </Dialog>
    </article>
  );
}