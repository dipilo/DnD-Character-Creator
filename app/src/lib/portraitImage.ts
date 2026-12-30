import type { Character } from '@/types/dnd';

/** Enough for the full-size view and the PDF. A raw phone photo alone can fill localStorage. */
export const PORTRAIT_MAX_EDGE = 900;
export const EMBLEM_MAX_EDGE = 400;

export function getPortraitSource(character: Pick<Character, 'portrait' | 'avatar'>): string | undefined {
  return character.portrait?.imageDataUrl || character.avatar || undefined;
}

function hasTransparency(context: CanvasRenderingContext2D, width: number, height: number): boolean {
  const { data } = context.getImageData(0, 0, width, height);
  for (let index = 3; index < data.length; index += 4) {
    if (data[index] < 255) return true;
  }
  return false;
}

/** Keeps the proportions, and always answers PNG or JPEG: the PDF can embed nothing else. */
export async function toEmbeddableImage(source: Blob, maxEdge: number): Promise<string> {
  const bitmap = await createImageBitmap(source);
  try {
    const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('This browser cannot read images.');
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return hasTransparency(context, canvas.width, canvas.height)
      ? canvas.toDataURL('image/png')
      : canvas.toDataURL('image/jpeg', 0.86);
  } finally {
    bitmap.close();
  }
}
