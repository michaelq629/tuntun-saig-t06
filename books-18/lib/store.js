import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync, rmSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes, randomUUID, scryptSync, createCipheriv, createDecipheriv, timingSafeEqual } from 'node:crypto';

const KEY_BYTES = 32;
const SCRYPT_COST = { N: 16384, r: 8, p: 1 };
export const SESSION_TTL_MS = 12 * 3600_000;
export const PIN_PATTERN = /^\d{4,8}$/;
export const NAME_MAX = 20;

export class StoreError extends Error {
  constructor(status, zh, en) {
    super(en);
    this.status = status;
    this.zh = zh;
    this.en = en;
  }
}

function seal(key, plain) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const body = Buffer.concat([cipher.update(plain), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]);
}

function unseal(key, sealed) {
  const decipher = createDecipheriv('aes-256-gcm', key, sealed.subarray(0, 12));
  decipher.setAuthTag(sealed.subarray(12, 28));
  return Buffer.concat([decipher.update(sealed.subarray(28)), decipher.final()]);
}

function writeAtomic(file, data) {
  const temp = `${file}.${process.pid}.tmp`;
  writeFileSync(temp, data, { mode: 0o600 });
  renameSync(temp, file);
}

export function createStore(dataDir) {
  const ownersDir = join(dataDir, 'owners');
  const accountsFile = join(dataDir, 'accounts.json');
  mkdirSync(ownersDir, { recursive: true });
  const secretFile = join(dataDir, 'secret');
  if (!existsSync(secretFile)) writeAtomic(secretFile, randomBytes(KEY_BYTES).toString('hex'));
  const serverKey = Buffer.from(readFileSync(secretFile, 'utf8').trim(), 'hex');
  const locks = new Map();

  const readAccounts = () => (existsSync(accountsFile) ? JSON.parse(readFileSync(accountsFile, 'utf8')) : []);
  const writeAccounts = (list) => writeAtomic(accountsFile, JSON.stringify(list, null, 1));
  const bookFile = (ownerId) => join(ownersDir, ownerId, 'book.enc');
  const sameName = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

  function deriveKeys(pin, salt) {
    const material = scryptSync(String(pin), Buffer.from(salt, 'hex'), KEY_BYTES * 2, SCRYPT_COST);
    return { bookKey: material.subarray(0, KEY_BYTES), verifier: material.subarray(KEY_BYTES).toString('hex') };
  }

  function issueToken(ownerId, bookKey) {
    const payload = JSON.stringify({ ownerId, key: bookKey.toString('hex'), exp: Date.now() + SESSION_TTL_MS });
    return seal(serverKey, Buffer.from(payload)).toString('base64url');
  }

  function readToken(token) {
    if (typeof token !== 'string' || token.length < 40 || token.length > 600) return null;
    try {
      const payload = JSON.parse(unseal(serverKey, Buffer.from(token, 'base64url')).toString('utf8'));
      if (payload.exp < Date.now()) return null;
      if (!readAccounts().some((a) => a.id === payload.ownerId)) return null;
      return { ownerId: payload.ownerId, bookKey: Buffer.from(payload.key, 'hex') };
    } catch {
      return null;
    }
  }

  function validateCredentials(name, pin) {
    const cleanName = String(name ?? '').trim();
    if (!cleanName || cleanName.length > NAME_MAX) throw new StoreError(400, `店名要写 1 到 ${NAME_MAX} 个字。`, `The shop name must be 1 to ${NAME_MAX} characters.`);
    if (!PIN_PATTERN.test(String(pin ?? ''))) throw new StoreError(400, '密码要 4 到 8 位数字。', 'The PIN must be 4 to 8 digits.');
    return cleanName;
  }

  function createOwner(name, pin, { demo = false, book } = {}) {
    const cleanName = validateCredentials(name, pin);
    const accounts = readAccounts();
    if (accounts.some((a) => sameName(a.name, cleanName))) throw new StoreError(409, '这个店名已经有账本了，换个名字或直接登录。', 'That shop already has a ledger - pick another name or sign in.');
    const owner = { id: randomUUID().replace(/-/g, '').slice(0, 16), name: cleanName, salt: randomBytes(16).toString('hex'), demo, createdAt: Date.now() };
    const { bookKey, verifier } = deriveKeys(pin, owner.salt);
    owner.verifier = verifier;
    mkdirSync(join(ownersDir, owner.id), { recursive: true, mode: 0o700 });
    writeBook(owner.id, bookKey, book ?? emptyBook());
    writeAccounts([...accounts, owner]);
    return { owner: publicOwner(owner), token: issueToken(owner.id, bookKey) };
  }

  function login(name, pin) {
    const cleanName = validateCredentials(name, pin);
    const owner = readAccounts().find((a) => sameName(a.name, cleanName));
    const fail = new StoreError(401, '店名或密码不对。', 'Wrong shop name or PIN.');
    if (!owner) throw fail;
    const { bookKey, verifier } = deriveKeys(pin, owner.salt);
    if (!timingSafeEqual(Buffer.from(verifier), Buffer.from(owner.verifier))) throw fail;
    return { owner: publicOwner(owner), token: issueToken(owner.id, bookKey) };
  }

  function writeBook(ownerId, bookKey, book) {
    writeAtomic(bookFile(ownerId), seal(bookKey, Buffer.from(JSON.stringify(book))));
  }

  function readBook(session) {
    const file = bookFile(session.ownerId);
    if (!existsSync(file)) throw new StoreError(404, '账本不存在。', 'Ledger not found.');
    try {
      return JSON.parse(unseal(session.bookKey, readFileSync(file)).toString('utf8'));
    } catch {
      throw new StoreError(403, '打不开这个账本：只有店主本人的登录能打开。', 'This ledger can only be opened by its owner.');
    }
  }

  async function updateBook(session, change) {
    const previous = locks.get(session.ownerId) ?? Promise.resolve();
    let release;
    const current = new Promise((resolve) => { release = resolve; });
    const queued = previous.then(() => current);
    locks.set(session.ownerId, queued);
    await previous;
    try {
      const book = readBook(session);
      const result = await change(book);
      writeBook(session.ownerId, session.bookKey, book);
      return result;
    } finally {
      release();
      if (locks.get(session.ownerId) === queued) locks.delete(session.ownerId);
    }
  }

  function deleteOwner(session) {
    readBook(session);
    rmSync(join(ownersDir, session.ownerId), { recursive: true, force: true });
    writeAccounts(readAccounts().filter((a) => a.id !== session.ownerId));
  }

  function ownerOf(session) {
    const owner = readAccounts().find((a) => a.id === session.ownerId);
    return owner ? publicOwner(owner) : null;
  }

  function storageFacts(session) {
    const file = bookFile(session.ownerId);
    const raw = readFileSync(file);
    return {
      path: `data/owners/${session.ownerId}/book.enc`,
      bytes: raw.length,
      head: raw.subarray(28, 52).toString('hex'),
      ownerFolders: readdirSync(ownersDir).length,
      cipher: 'AES-256-GCM',
      keyFrom: 'scrypt(PIN)',
    };
  }

  const findOwnerByName = (name) => readAccounts().find((a) => sameName(a.name, name)) ?? null;

  return { createOwner, login, readToken, readBook, updateBook, deleteOwner, ownerOf, storageFacts, findOwnerByName, bookFile };
}

export function emptyBook() {
  return { version: 1, entries: [], days: {}, settings: { bufferPct: 10, weeks: 4 }, llmCache: {} };
}

function publicOwner(owner) {
  return { id: owner.id, name: owner.name, demo: Boolean(owner.demo) };
}
