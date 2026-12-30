export type Photo = { canvas: HTMLCanvasElement; scale: number };

export class PhotoError extends Error {}
function reject(message: string): never { throw new PhotoError(message); }
const formatMessage = 'Pilih file JPEG atau PNG yang valid.';
const sof = new Set([192,193,194,195,197,198,199,201,202,203,205,206,207]);

function header(bytes: Uint8Array): [number, number, string] {
  const d = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length >= 33 && d.getUint32(0) === 0x89504e47 && d.getUint32(4) === 0x0d0a1a0a) {
    if (d.getUint32(8) !== 13 || d.getUint32(12) !== 0x49484452) reject(formatMessage);
    for (let i = 8; i + 12 <= bytes.length;) {
      const size = d.getUint32(i), type = d.getUint32(i + 4);
      if (i + size + 12 > bytes.length) reject(formatMessage);
      if (type === 0x6163544c) reject('PNG animasi tidak didukung.');
      if (type === 0x49454e44) return [d.getUint32(16),d.getUint32(20),'image/png'];
      i += size + 12;
    }
  } else if (bytes[0] === 255 && bytes[1] === 216) {
    for (let i = 2; i + 4 <= bytes.length;) {
      if (bytes[i++] !== 255) break;
      while (bytes[i] === 255) i++;
      const marker = bytes[i++];
      if (marker === 217 || marker === 218 || i + 2 > bytes.length) break;
      const size = d.getUint16(i);
      if (size < 2 || i + size > bytes.length) break;
      if (sof.has(marker) && size >= 8) return [d.getUint16(i + 5),d.getUint16(i + 3),'image/jpeg'];
      i += size;
    }
  }
  return reject(formatMessage);
}

export async function preparePhoto(file: File, options?: { bodyReference: true }): Promise<Photo> {
  if (!file.size || file.size > 10_000_000) reject('Ukuran file harus antara 1 byte dan 10 MB.');
  const [w,h,type] = header(new Uint8Array(await file.arrayBuffer()));
  if (file.type && file.type !== type) reject(formatMessage);
  if (Math.min(w,h) < 320 || w * h > 16_000_000) reject('Foto perlu minimal 320 px per sisi dan maksimal 16 megapiksel.');
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => reject(formatMessage));
  const canvas = document.createElement('canvas'), probe = document.createElement('canvas');
  try {
    if (bitmap.width * bitmap.height !== w*h) reject(formatMessage);
    const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.round(bitmap.width * scale); canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

    probe.width = probe.height = 96;
    const ctx = probe.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(canvas, 0, 0, 96, 96);
    const { data } = ctx.getImageData(0,0,96,96);
    let dark = 0, bright = 0, sum = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] !== 255) reject('Foto transparan tidak didukung.');
      const y = .2126 * data[i] + .7152 * data[i + 1] + .0722 * data[i + 2];
      dark += Number(y < 21); bright += Number(y > 247); sum += y;
    }
    const n = data.length / 4;
    if (!options?.bodyReference) {
      if (dark/n > .83 && sum/n < 27) reject('Foto terlalu gelap. Pilih foto dengan cahaya merata.');
      if (bright/n > .83) reject('Foto terlalu terang. Hindari sorotan langsung.');
    }
    return { canvas, scale };
  } catch (error) { releasePhoto(canvas); throw error; }
  finally { bitmap.close(); releasePhoto(probe); }
}

export function releasePhoto(canvas?: HTMLCanvasElement | null) { if (canvas) canvas.width = canvas.height = 0; }
