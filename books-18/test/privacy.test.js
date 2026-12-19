import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createStore, emptyBook } from '../lib/store.js';

function freshStore() {
  const dir = mkdtempSync(join(tmpdir(), 'books18-store-'));
  return { dir, store: createStore(dir), done: () => rmSync(dir, { recursive: true, force: true }) };
}

test('each owner only ever reads their own ledger', async () => {
  const { store, done } = freshStore();
  try {
    const a = store.createOwner('甲店', '1111', { book: { ...emptyBook(), entries: [{ id: 'x', day: '2026-12-01', kind: 'sale', amount: 1600 }] } });
    const b = store.createOwner('乙店', '2222');
    const sessionA = store.readToken(a.token);
    const sessionB = store.readToken(b.token);
    assert.equal(store.readBook(sessionA).entries.length, 1);
    assert.equal(store.readBook(sessionB).entries.length, 0);
    assert.throws(() => store.readBook({ ownerId: sessionA.ownerId, bookKey: sessionB.bookKey }), /owner/);
    await store.updateBook(sessionB, (book) => { book.entries.push({ id: 'y' }); });
    assert.equal(store.readBook(sessionA).entries.length, 1);
  } finally {
    done();
  }
});

test('ledgers are encrypted on disk and the PIN is never stored', () => {
  const { dir, store, done } = freshStore();
  try {
    const owner = store.createOwner('丙店', '987654', { book: { ...emptyBook(), entries: [{ said: '鱼籽炸酱面卖了五十碗', itemId: 'yuzi-zhajiang' }] } });
    const ownerDir = join(dir, 'owners', owner.owner.id);
    const raw = readFileSync(join(ownerDir, readdirSync(ownerDir)[0]));
    assert.ok(!raw.includes(Buffer.from('yuzi')));
    assert.ok(!raw.includes(Buffer.from('鱼籽')));
    const accounts = readFileSync(join(dir, 'accounts.json'), 'utf8');
    assert.ok(!accounts.includes('987654'));
    assert.ok(!accounts.includes('yuzi'));
  } finally {
    done();
  }
});

test('wrong PINs, tampered tokens and duplicate names are refused', () => {
  const { store, done } = freshStore();
  try {
    const owner = store.createOwner('丁店', '4321');
    assert.throws(() => store.login('丁店', '0000'), (e) => e.status === 401);
    assert.throws(() => store.login('没有这家', '4321'), (e) => e.status === 401);
    assert.throws(() => store.createOwner('丁店', '5555'), (e) => e.status === 409);
    assert.throws(() => store.createOwner('戊店', '12'), (e) => e.status === 400);
    assert.throws(() => store.createOwner('', '1234'), (e) => e.status === 400);
    const tampered = `${owner.token.slice(0, 30)}${owner.token[30] === 'A' ? 'B' : 'A'}${owner.token.slice(31)}`;
    assert.equal(store.readToken(tampered), null);
    assert.equal(store.readToken('not-a-token'), null);
    assert.ok(store.readToken(store.login('丁店', '4321').token));
  } finally {
    done();
  }
});

test('a deleted owner is gone, and their old sign-in stops working', () => {
  const { store, done } = freshStore();
  try {
    const owner = store.createOwner('己店', '2468');
    const session = store.readToken(owner.token);
    store.deleteOwner(session);
    assert.equal(store.readToken(owner.token), null);
    assert.equal(store.findOwnerByName('己店'), null);
  } finally {
    done();
  }
});
