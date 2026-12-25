import sharp from 'sharp';

export interface DownscaleOptions {
  maxBytes?: number;
}

const DEFAULT_MAX_BYTES = 260_000;
const STEPS: Array<{ maxDim: number; quality: number }> = [
  { maxDim: 1024, quality: 82 },
  { maxDim: 1024, quality: 72 },
  { maxDim: 1024, quality: 62 },
  { maxDim: 1024, quality: 52 },
  { maxDim: 896, quality: 70 },
  { maxDim: 768, quality: 68 },
  { maxDim: 640, quality: 64 },
];

export async function downscaleImageForMcp(
  filePath: string,
  options: DownscaleOptions = {},
): Promise<{ data: string; mimeType: string; bytes: number }> {
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;
  let lastBuffer: Buffer | null = null;

  for (const step of STEPS) {
    const buffer = await sharp(filePath)
      .rotate()
      .resize({
        width: step.maxDim,
        height: step.maxDim,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .jpeg({ quality: step.quality, mozjpeg: true })
      .toBuffer();

    lastBuffer = buffer;
    if (buffer.length <= maxBytes) {
      return {
        data: buffer.toString('base64'),
        mimeType: 'image/jpeg',
        bytes: buffer.length,
      };
    }
  }

  return {
    data: lastBuffer!.toString('base64'),
    mimeType: 'image/jpeg',
    bytes: lastBuffer!.length,
  };
}
