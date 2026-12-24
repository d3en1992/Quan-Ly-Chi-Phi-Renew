// Ảnh PNG nhúng trong PDF (Flate + Predictor) phải để nguyên: pdf-lib không gỡ bộ lọc nên nén lại là hỏng ảnh (C-05)
import { PDFDocument, PDFRawStream } from 'pdf-lib';
import { deflateSync } from 'node:zlib';
import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { hasPredictor, shrinkImage } from './pdf-compress';

const W = 120, H = 100;
async function image(bytes: Uint8Array, extra: Record<string, unknown>) {
  const doc = await PDFDocument.create();
  const dict = doc.context.obj({ Type: 'XObject', Subtype: 'Image', Width: W, Height: H, ColorSpace: 'DeviceRGB', BitsPerComponent: 8, Filter: 'FlateDecode', ...extra } as never);
  return PDFRawStream.of(dict as never, new Uint8Array(deflateSync(bytes)));
}

describe('shrinkImage — ảnh lạ để nguyên', () => {
  it('có Predictor PNG (khai trực tiếp hoặc trong mảng) → không đụng', async () => {
    const raw = randomBytes((W * 3 + 1) * H);
    for (const DecodeParms of [{ Predictor: 15, Colors: 3, Columns: W }, [{ Predictor: 12 }]]) {
      const s = await image(raw, { DecodeParms });
      expect(hasPredictor(s.dict)).toBe(true);
      expect(await shrinkImage(s, 1600, 0.7)).toBeNull();
    }
  });
  it('không khai Predictor nhưng độ dài lệch → không đụng', async () => {
    const s = await image(randomBytes((W * 3 + 1) * H), {});
    expect(hasPredictor(s.dict)).toBe(false);
    expect(await shrinkImage(s, 1600, 0.7)).toBeNull();
  });
  it('Predictor = 1 (không lọc) không tính là có bộ lọc', async () => {
    expect(hasPredictor((await image(randomBytes(W * 3 * H), { DecodeParms: { Predictor: 1 } })).dict)).toBe(false);
  });
});
