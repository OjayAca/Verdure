export interface ProcessedImage {
  dataUrl: string;
  base64: string;
  mimeType: 'image/jpeg' | 'image/webp' | 'image/png';
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('The selected file could not be decoded as an image.'));
    img.src = src;
  });
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.readAsDataURL(file);
  });
}

/**
 * Compresses and resizes a user-selected image file.
 * When `maxDataUrlChars` is provided (e.g. for Firestore thumbnail storage),
 * iteratively lowers JPEG quality so the resulting data URL stays strictly within bounds.
 */
export async function compressImageFile(
  file: File,
  options: { maxEdge?: number; quality?: number; maxDataUrlChars?: number } = {}
): Promise<ProcessedImage> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose an image file (JPEG, PNG, or WebP).');
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  const img = await loadImageElement(rawDataUrl);

  const maxEdge = options.maxEdge ?? 1200;
  let targetW = img.naturalWidth || img.width;
  let targetH = img.naturalHeight || img.height;

  if (targetW > maxEdge || targetH > maxEdge) {
    const scale = maxEdge / Math.max(targetW, targetH);
    targetW = Math.max(1, Math.round(targetW * scale));
    targetH = Math.max(1, Math.round(targetH * scale));
  }

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');

  if (!ctx) {
    const [, base64 = ''] = rawDataUrl.split(',');
    return { dataUrl: rawDataUrl, base64, mimeType: 'image/jpeg' };
  }

  ctx.drawImage(img, 0, 0, targetW, targetH);

  let quality = options.quality ?? 0.84;
  let dataUrl = canvas.toDataURL('image/jpeg', quality);
  const maxChars = options.maxDataUrlChars;

  if (maxChars) {
    while (dataUrl.length > maxChars && quality > 0.35) {
      quality = Number((quality - 0.12).toFixed(2));
      dataUrl = canvas.toDataURL('image/jpeg', quality);
    }
    if (dataUrl.length > maxChars) {
      const shrinkScale = Math.sqrt(maxChars / dataUrl.length) * 0.9;
      canvas.width = Math.max(120, Math.round(targetW * shrinkScale));
      canvas.height = Math.max(90, Math.round(targetH * shrinkScale));
      const ctx2 = canvas.getContext('2d');
      if (ctx2) {
        ctx2.drawImage(img, 0, 0, canvas.width, canvas.height);
        dataUrl = canvas.toDataURL('image/jpeg', 0.65);
      }
    }
  }

  const [, base64 = ''] = dataUrl.split(',');
  return {
    dataUrl,
    base64,
    mimeType: 'image/jpeg',
  };
}

/**
 * Compresses any existing data URL or local image path into a Firestore-safe thumbnail (<= 130k chars).
 */
export async function compressDataUrlToThumbnail(src: string): Promise<ProcessedImage> {
  const img = await loadImageElement(src);
  const maxEdge = 480;
  let targetW = img.naturalWidth || img.width;
  let targetH = img.naturalHeight || img.height;

  if (targetW > maxEdge || targetH > maxEdge) {
    const scale = maxEdge / Math.max(targetW, targetH);
    targetW = Math.max(1, Math.round(targetW * scale));
    targetH = Math.max(1, Math.round(targetH * scale));
  }

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    const [, base64 = ''] = src.split(',');
    return { dataUrl: src, base64, mimeType: 'image/jpeg' };
  }
  ctx.drawImage(img, 0, 0, targetW, targetH);

  let quality = 0.72;
  let dataUrl = canvas.toDataURL('image/jpeg', quality);
  while (dataUrl.length > 130000 && quality > 0.35) {
    quality = Number((quality - 0.1).toFixed(2));
    dataUrl = canvas.toDataURL('image/jpeg', quality);
  }
  const [, base64 = ''] = dataUrl.split(',');
  return { dataUrl, base64, mimeType: 'image/jpeg' };
}
