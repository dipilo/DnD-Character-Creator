import { useState, type ChangeEvent } from 'react';
import { ImagePlus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { getPortraitSource, PORTRAIT_MAX_EDGE, toEmbeddableImage } from '@/lib/portraitImage';
import { cn } from '@/lib/utils';
import type { Character } from '@/types/dnd';

/** The thumbnail crops from the top, where a face usually is; opening it shows the whole picture. */
export function CharacterPortrait({ character, className }: Readonly<{
  character: Pick<Character, 'name' | 'portrait' | 'avatar'>;
  className?: string;
}>) {
  const source = getPortraitSource(character);
  if (!source) return null;

  return (
    <Dialog>
      <DialogTrigger asChild>
        <button
          type="button"
          aria-label={`View ${character.name}'s portrait`}
          className={cn('shrink-0 overflow-hidden rounded-lg border bg-muted focus-visible:outline-2 focus-visible:outline-ring', className)}
        >
          <img src={source} alt="" className="h-full w-full object-cover object-top" />
        </button>
      </DialogTrigger>
      <DialogContent className="w-fit sm:max-w-2xl">
        <DialogTitle className="pr-8">{character.name}</DialogTitle>
        <DialogDescription className="sr-only">Character portrait</DialogDescription>
        <img src={source} alt={`Portrait of ${character.name}`} className="mx-auto max-h-[calc(100dvh-8rem)] max-w-full rounded-md object-contain" />
      </DialogContent>
    </Dialog>
  );
}

export function PortraitField({ id, character, labelClassName, onChange }: Readonly<{
  id: string;
  character: Pick<Partial<Character>, 'portrait' | 'avatar'>;
  labelClassName?: string;
  onChange: (patch: Pick<Partial<Character>, 'portrait' | 'avatar'>) => void;
}>) {
  const [reading, setReading] = useState(false);
  const source = getPortraitSource(character);

  const handleUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.target;
    const file = input.files?.[0];
    if (!file) return;
    setReading(true);
    try {
      const imageDataUrl = await toEmbeddableImage(file, PORTRAIT_MAX_EDGE);
      // `avatar` is the fallback, so writing both would store the picture twice.
      onChange({ portrait: { ...character.portrait, imageDataUrl }, avatar: undefined });
      toast.success('Portrait added');
    } catch (error) {
      console.error(error);
      toast.error('Unable to read the selected image');
    } finally {
      input.value = '';
      setReading(false);
    }
  };

  return (
    <div className="space-y-2">
      <Label htmlFor={id} className={labelClassName}>Character Portrait</Label>
      {source ? (
        <img
          src={source}
          alt="Character portrait preview"
          className="max-h-72 max-w-full rounded-lg border object-contain"
        />
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1 sm:max-w-xs">
          <ImagePlus className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            id={id}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            disabled={reading}
            className="pl-9 coarse:min-h-11"
            onChange={(event) => void handleUpload(event)}
          />
        </div>
        {source ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="coarse:min-h-11"
            onClick={() => onChange({ portrait: undefined, avatar: undefined })}
          >
            <Trash2 className="h-4 w-4" />
            Remove
          </Button>
        ) : null}
      </div>
      {source ? null : (
        <p className="text-sm text-muted-foreground">Shown on the sheet, in My Characters and on the PDF.</p>
      )}
    </div>
  );
}
