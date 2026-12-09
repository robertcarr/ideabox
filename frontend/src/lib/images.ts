import { desk } from '../theme/tokens';

export interface PreparedImage {
  src: string;
  naturalWidth: number;
  naturalHeight: number;
}

/**
 * Reads a pasted or dropped image and scales it down so it fits in browser
 * storage. In production this becomes an upload to S3 that returns a URL.
 */
export async function prepareImage(file: Blob, maxEdge: number = desk.maxImageEdge): Promise<PreparedImage> {
  if (!file.type.startsWith('image/')) throw new Error('That file is not an image.');
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('This browser cannot process images.');
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  return { src: canvas.toDataURL('image/webp', 0.85), naturalWidth: width, naturalHeight: height };
}

/** First image file in a clipboard or drag payload, if any. */
export function firstImageFile(data: DataTransfer | null): File | null {
  if (!data) return null;
  for (const file of Array.from(data.files)) {
    if (file.type.startsWith('image/')) return file;
  }
  return null;
}
