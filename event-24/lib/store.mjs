import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export class JsonStore {
  constructor(dataDir, fileName) {
    mkdirSync(dataDir, { recursive: true });
    this.path = join(dataDir, fileName);
    this.value = existsSync(this.path) ? JSON.parse(readFileSync(this.path, 'utf8')) : null;
  }

  save(value = this.value) {
    this.value = value;
    const temporary = `${this.path}.${process.pid}.tmp`;
    writeFileSync(temporary, JSON.stringify(value));
    renameSync(temporary, this.path);
  }
}
