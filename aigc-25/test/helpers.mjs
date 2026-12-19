import sharp from 'sharp';

export async function photoLike(format, { width = 480, height = 320 } = {}) {
  const gradient = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2b5876"/><stop offset="1" stop-color="#e0a96d"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/><circle cx="${width * 0.6}" cy="${height * 0.45}" r="${height * 0.25}" fill="#f4e3c1" fill-opacity="0.7"/></svg>`);
  return sharp(gradient)[format]().toBuffer();
}

export async function withText(buffer, { text, x, y, size, fill = '#ffffff', opacity = 1, anchor = 'start' }) {
  const { width, height, format } = await sharp(buffer).metadata();
  const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><text x="${x}" y="${y}" font-family="Noto Sans CJK SC" font-size="${size}" fill="${fill}" fill-opacity="${opacity}" text-anchor="${anchor}">${text}</text></svg>`);
  return sharp(buffer).composite([{ input: svg }])[format === 'jpeg' ? 'jpeg' : format]().toBuffer();
}
