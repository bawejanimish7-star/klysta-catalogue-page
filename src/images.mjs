// Makes the small cover images.
import { writeFile } from 'node:fs/promises';
import sharp from 'sharp';

const MAX_BYTES = 60 * 1024;

// Shrinks a picture to a small WebP cover, never cropping it.
export async function makeCover(input, output) {
  for (const [size, quality] of [[600, 80], [600, 65], [600, 50], [480, 50], [400, 40]]) {
    const { data, info } = await sharp(input, { limitInputPixels: false })
      .flatten({ background: '#fff' })
      .resize({ width: 480, height: size, fit: 'inside', withoutEnlargement: true })
      .webp({ quality, effort: 5 }).toBuffer({ resolveWithObject: true });
    if (data.length <= MAX_BYTES || size === 400) {
      await writeFile(output, data);
      return { width: info.width, height: info.height, bytes: data.length };
    }
  }
}
