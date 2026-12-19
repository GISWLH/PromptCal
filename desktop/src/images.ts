// Client-side image pipeline for desktop: resize/compress pasted, dropped, or picked images to JPEG data URLs
// (white background for transparent PNGs) plus compact thumbnails safe for localStorage history.
import { inTauri, readClipboardImages } from './api';

export const MAX_IMAGES = 4;
const MAX_DIM = 1600;
const THUMB_DIM = 180;

export interface AttachedImage {
  dataUrl: string;
  thumbUrl: string;
  width: number;
  height: number;
}

function loadImg(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to decode image'));
    img.src = src;
  });
}

function renderJpeg(img: HTMLImageElement, maxSide: number, quality: number): { url: string; w: number; h: number } {
  const nw = img.naturalWidth || img.width || 1;
  const nh = img.naturalHeight || img.height || 1;
  const scale = Math.min(1, maxSide / Math.max(nw, nh));
  const w = Math.max(1, Math.round(nw * scale));
  const h = Math.max(1, Math.round(nh * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');
  // Fill white so transparent PNG screenshots never turn black when encoded to JPEG.
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  return { url: canvas.toDataURL('image/jpeg', quality), w, h };
}

export async function processImageSource(src: Blob | string): Promise<AttachedImage> {
  let objUrl: string | null = null;
  try {
    const loadUrl = typeof src === 'string' ? src : (objUrl = URL.createObjectURL(src));
    const img = await loadImg(loadUrl);
    const full = renderJpeg(img, MAX_DIM, 0.84);
    const thumb = renderJpeg(img, THUMB_DIM, 0.68);
    return { dataUrl: full.url, thumbUrl: thumb.url, width: full.w, height: full.h };
  } finally {
    if (objUrl) URL.revokeObjectURL(objUrl);
  }
}

export async function processImageSources(sources: (Blob | string)[]): Promise<AttachedImage[]> {
  const out: AttachedImage[] = [];
  for (const s of sources.slice(0, MAX_IMAGES)) {
    try {
      out.push(await processImageSource(s));
    } catch {
      /* skip unreadable image */
    }
  }
  return out;
}

/** Synchronously inspects a ClipboardEvent to decide if it carries image content (or no plain text). */
export function clipboardHasImages(e?: ClipboardEvent): boolean {
  const dt = e?.clipboardData;
  if (!dt) return false;
  for (const it of Array.from(dt.items || [])) {
    if (it.kind === 'file' && it.type.startsWith('image/')) return true;
  }
  for (const f of Array.from(dt.files || [])) {
    if (f.type.startsWith('image/')) return true;
  }
  const html = dt.getData('text/html') || '';
  if (/<img[^>]+src=["']data:image\//i.test(html)) return true;
  return false;
}

export async function extractImagesFromClipboard(e?: ClipboardEvent): Promise<AttachedImage[]> {
  const sources: (Blob | string)[] = [];
  const dt = e?.clipboardData;
  if (dt) {
    for (const it of Array.from(dt.items || [])) {
      if (it.kind === 'file' && it.type.startsWith('image/')) {
        const f = it.getAsFile();
        if (f) sources.push(f);
      }
    }
    if (!sources.length) {
      for (const f of Array.from(dt.files || [])) {
        if (f.type.startsWith('image/')) sources.push(f);
      }
    }
    if (!sources.length) {
      const html = dt.getData('text/html') || '';
      const re = /<img[^>]+src=["'](data:image\/[^"']+)["']/gi;
      let m: RegExpExecArray | null;
      while ((m = re.exec(html)) !== null && sources.length < MAX_IMAGES) {
        sources.push(m[1]);
      }
    }
    if (sources.length) return processImageSources(sources);
    if ((dt.getData('text/plain') || '').trim().length > 0) return [];
  }

  if (inTauri) {
    try {
      const urls = await readClipboardImages();
      if (urls.length) return processImageSources(urls);
    } catch {
      /* ignore native clipboard errors */
    }
  } else if (!e && navigator.clipboard?.read) {
    try {
      const items = await navigator.clipboard.read();
      for (const it of items) {
        const imgType = it.types.find((ty) => ty.startsWith('image/'));
        if (imgType) {
          sources.push(await it.getType(imgType));
          if (sources.length >= MAX_IMAGES) break;
        }
      }
      if (sources.length) return processImageSources(sources);
    } catch {
      /* browser may deny clipboard.read() without permission */
    }
  }
  return [];
}

export function pickImageFiles(): Promise<AttachedImage[]> {
  return new Promise((resolve) => {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = 'image/*';
    inp.multiple = true;
    inp.style.display = 'none';
    const done = async () => {
      const files = Array.from(inp.files || []).filter((f) => f.type.startsWith('image/'));
      inp.remove();
      resolve(files.length ? await processImageSources(files) : []);
    };
    inp.addEventListener('change', () => void done(), { once: true });
    inp.addEventListener('cancel', () => { inp.remove(); resolve([]); }, { once: true });
    document.body.appendChild(inp);
    inp.click();
  });
}
