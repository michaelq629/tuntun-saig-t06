// One-click export: a zip with the original snapshots, a copy with the matched person outlined,
// a result list (CSV, opens in Excel) and a note that every result is only a hint for human review.
import fs from 'node:fs';
import { decode, drawMatchBox, encodeJpeg } from './image.mjs';

const CRC = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (buf) => { let c = 0xffffffff; for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

/** Minimal zip writer (stored, no compression: JPEGs do not compress), UTF-8 file names. */
export function zip(files, when = new Date()) {
  const local = [], central = [];
  const dosTime = (when.getHours() << 11) | (when.getMinutes() << 5) | (when.getSeconds() >> 1);
  const dosDate = ((when.getFullYear() - 1980) << 9) | ((when.getMonth() + 1) << 5) | when.getDate();
  let offset = 0;
  for (const { name, data } of files) {
    const n = Buffer.from(name, 'utf8'), crc = crc32(data);
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(dosTime, 10); h.writeUInt16LE(dosDate, 12); h.writeUInt32LE(crc, 14); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(dosTime, 12); c.writeUInt16LE(dosDate, 14); c.writeUInt32LE(crc, 16); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(offset, 42);
    local.push(h, n, data); central.push(c, n); offset += 30 + n.length + data.length;
  }
  const cd = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, cd, end]);
}

const csvCell = (v) => `"${String(v).replace(/"/g, '""')}"`;
const local = (iso) => iso.replace('T', ' ').slice(0, 19);

/** @param {{rank?:number,id:string,path:string,camera:string,cameraName:string,time:string,box:number[]|null,score?:number}[]} items */
export function exportZip(items, query) {
  const files = [], rows = [['序号', '文件', '标注文件', '摄像头', '位置', '拍摄时间', '相似度']];
  items.forEach((e, i) => {
    const base = `${String(i + 1).padStart(2, '0')}_${e.camera}_${local(e.time).replace(/[-: ]/g, '').slice(0, 12)}`;
    const raw = fs.readFileSync(e.path), ext = raw[0] === 0xff ? 'jpg' : 'png';
    files.push({ name: `原图/${base}.${ext}`, data: raw });
    let marked = '';
    if (e.box) { const img = decode(raw); drawMatchBox(img, e.box.map(Math.round), Math.max(3, Math.round(img.w / 320))); files.push({ name: `标注/${base}.jpg`, data: Buffer.from(encodeJpeg(img, 88)) }); marked = `标注/${base}.jpg`; }
    rows.push([i + 1, `原图/${base}.${ext}`, marked, e.camera, e.cameraName, local(e.time), e.score ?? '']);
  });
  const csv = '﻿' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n');
  const note = [`查询描述：${query}`, `导出时间：${local(new Date(Date.now() + 8 * 3600e3).toISOString())}（北京时间）`, `图片数：${items.length}`, '',
    '说明：以下结果由本地模型按衣着、携带物品等外观描述自动检索，仅作“提示”，须由值班人员人工复核后再作判断。',
    '系统不做人脸识别、不做身份比对，不输出任何人的身份信息；不自动定性、不自动处置。',
    '“标注”文件夹中的白色方框（黑色描边）是匹配区域，即模型认为最符合描述的人；方框颜色与衣服颜色无关。'].join('\r\n');
  files.push({ name: '结果清单.csv', data: Buffer.from(csv, 'utf8') }, { name: '说明（仅作提示，需人工复核）.txt', data: Buffer.from('﻿' + note, 'utf8') });
  return zip(files);
}
