import test from 'node:test';
import assert from 'node:assert/strict';
import { stampVersion, resolveInside } from '../../lib/http.mjs';

test('every local script and stylesheet URL gets the build version', () => {
  const html = '<link rel="stylesheet" href="/style.css"><script type="module" src="/app.js"></script><a href="/guide">';
  assert.equal(stampVersion(html, 'abc'), '<link rel="stylesheet" href="/style.css?v=abc"><script type="module" src="/app.js?v=abc"></script><a href="/guide">');
  assert.equal(stampVersion("import { tr } from '/i18n.js';", 'abc'), "import { tr } from '/i18n.js?v=abc';");
});

test('static paths cannot leave the public folder', () => {
  assert.equal(resolveInside('/srv/public', '../server.mjs'), null);
  assert.equal(resolveInside('/srv/public', 'app.js'), '/srv/public/app.js');
});
