import { $, L, initLang, toast } from '/ui.js';
import { mascotSvg } from '/mascot.js';

const CODE = /(?:^|\/j\/)([a-z2-9]{6})(?:[/?#].*)?$/;

function parseCode(raw) {
  return String(raw || '').trim().toLowerCase().match(CODE)?.[1] || '';
}

initLang();
$('#logo').innerHTML = mascotSvg('yuanqi', { size: 36, label: 'Tuntun' });
$('#joinForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const code = parseCode($('#code').value);
  if (!code) { toast(L('输入同学发来的 6 位邀请码', 'Enter the 6-character code from your classmate'), true); $('#code').focus(); return; }
  location.href = `/j/${code}`;
});
