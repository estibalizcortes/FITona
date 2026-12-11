/**
 * Reduce una foto en el propio navegador (lado mayor ≤ 1024 px, JPEG al 80 %): se envía poco, el servidor gratuito no se
 * ahoga y no se supera el límite de tamaño de la petición. Devuelve el JPEG en base64 (sin el prefijo «data:»).
 */
export async function shrinkImage(file: File, maxSide = 1024): Promise<{ mimeType: 'image/jpeg'; data: string }> {
  const bitmap = await createImageBitmap(file);
  try {
    const k = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * k));
    canvas.height = Math.max(1, Math.round(bitmap.height * k));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('canvas');
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/jpeg', 0.8));
    if (!blob) throw new Error('jpeg');
    return { mimeType: 'image/jpeg', data: await toBase64(blob) };
  } finally {
    bitmap.close();
  }
}

function toBase64(blob: Blob): Promise<string> {
  return new Promise((ok, fail) => {
    const reader = new FileReader();
    reader.onload = () => ok(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => fail(reader.error);
    reader.readAsDataURL(blob);
  });
}
