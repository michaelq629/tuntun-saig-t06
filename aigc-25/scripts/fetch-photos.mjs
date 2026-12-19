import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PHOTO_DIR = path.join(ROOT, 'cache', 'photos');
const LIST_PAGES = [1, 2, 3, 4];
const PHOTOS_WANTED = 160;
const PARALLEL_DOWNLOADS = 4;
const SHAPES = [[1024, 1024], [1280, 720], [768, 1024], [1080, 1440], [1536, 1024], [720, 1280], [1024, 768]];

async function listPhotos() {
  const photos = [];
  for (const page of LIST_PAGES) {
    const response = await fetch(`https://picsum.photos/v2/list?page=${page}&limit=100`);
    photos.push(...await response.json());
  }
  const step = photos.length / PHOTOS_WANTED;
  return Array.from({ length: PHOTOS_WANTED }, (unused, index) => photos[Math.floor(index * step)]);
}

async function downloadPhoto(photo, index) {
  const [width, height] = SHAPES[index % SHAPES.length];
  const file = path.join(PHOTO_DIR, `p${String(index).padStart(3, '0')}.jpg`);
  const exists = await fs.stat(file).then(() => true, () => false);
  if (!exists) {
    const response = await fetch(`https://picsum.photos/id/${photo.id}/${width}/${height}.jpg`);
    if (!response.ok) {
      throw new Error(`Photo ${photo.id} failed with HTTP ${response.status}`);
    }
    await fs.writeFile(file, Buffer.from(await response.arrayBuffer()));
  }
  return { file: path.basename(file), id: photo.id, author: photo.author, source: photo.url, licence: 'Unsplash License via Lorem Picsum' };
}

await fs.mkdir(PHOTO_DIR, { recursive: true });
const photos = await listPhotos();
const credits = [];
for (let start = 0; start < photos.length; start += PARALLEL_DOWNLOADS) {
  const batch = photos.slice(start, start + PARALLEL_DOWNLOADS);
  credits.push(...await Promise.all(batch.map((photo, offset) => downloadPhoto(photo, start + offset))));
}
await fs.writeFile(path.join(PHOTO_DIR, 'credits.json'), JSON.stringify(credits, null, 2));
process.stdout.write(`${credits.length} photos ready in ${PHOTO_DIR}\n`);
