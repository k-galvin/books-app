/**
 * Compresses an uploaded image file client-side via <canvas>
 * to a max dimension of 900px and JPEG quality 0.82.
 * Returns a Blob suitable for uploading to cloud storage (never base64 in Postgres).
 */
export async function compressCoverImage(file: File, maxDim = 900, quality = 0.82): Promise<Blob> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode image file.'));
      el.src = objectUrl;
    });

    const { naturalWidth: w, naturalHeight: h } = img;
    let targetW = w;
    let targetH = h;

    if (w > maxDim || h > maxDim) {
      if (w >= h) {
        targetW = maxDim;
        targetH = Math.round((h * maxDim) / w);
      } else {
        targetH = maxDim;
        targetW = Math.round((w * maxDim) / h);
      }
    }

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, targetW);
    canvas.height = Math.max(1, targetH);

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context unavailable.');
    }

    // White matte background in case source PNG has transparency
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/jpeg', quality)
    );

    if (!blob) {
      throw new Error('Image compression failed.');
    }
    return blob;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
