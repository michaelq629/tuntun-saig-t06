// BERT WordPiece tokenizer as used by Chinese-CLIP (RoBERTa-wwm-ext vocab, lower-cased,
// every CJK character is its own token). Pure JS so the runtime needs no Python.
import fs from 'node:fs';

const isCjk = (c) => (c >= 0x4e00 && c <= 0x9fff) || (c >= 0x3400 && c <= 0x4dbf) || (c >= 0x20000 && c <= 0x2a6df) || (c >= 0xf900 && c <= 0xfaff) || (c >= 0x2f800 && c <= 0x2fa1f);
const isPunct = (ch) => /[\p{P}\p{S}]/u.test(ch);

export class Tokenizer {
  constructor(vocabFile, maxLen = 52) {
    this.vocab = new Map(fs.readFileSync(vocabFile, 'utf8').split('\n').map((t, i) => [t.replace(/\r$/, ''), i]));
    this.maxLen = maxLen; // Chinese-CLIP was trained with a 52-token context
    this.id = (t) => this.vocab.get(t) ?? this.vocab.get('[UNK]');
  }

  /** Basic tokenisation: lower-case, strip accents, split on spaces, punctuation and around every CJK character. */
  basic(text) {
    let s = '';
    for (const ch of text.normalize('NFD').replace(/\p{Mn}/gu, '').toLowerCase()) {
      const c = ch.codePointAt(0);
      if (c === 0 || c === 0xfffd || /\p{Cc}/u.test(ch) && !/\s/.test(ch)) continue;
      s += isCjk(c) || isPunct(ch) ? ` ${ch} ` : /\s/.test(ch) ? ' ' : ch;
    }
    return s.split(' ').filter(Boolean);
  }

  /** Greedy longest-match WordPiece on one basic token. */
  wordpiece(word) {
    if (word.length > 100) return ['[UNK]'];
    const out = [];
    for (let start = 0; start < word.length;) {
      let end = word.length, piece = null;
      while (start < end) { const sub = (start ? '##' : '') + word.slice(start, end); if (this.vocab.has(sub)) { piece = sub; break; } end--; }
      if (!piece) return ['[UNK]'];
      out.push(piece); start = end;
    }
    return out;
  }

  /** Token ids with [CLS] … [SEP], truncated to the model context. */
  encode(text) {
    const pieces = this.basic(text).flatMap((w) => this.wordpiece(w)).slice(0, this.maxLen - 2);
    return [this.id('[CLS]'), ...pieces.map(this.id), this.id('[SEP]')];
  }
}
