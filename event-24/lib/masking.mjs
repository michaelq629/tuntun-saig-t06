export function maskName(name) {
  const chars = [...String(name ?? '')];
  if (chars.length === 0) return '';
  return chars[0] + '*'.repeat(Math.max(1, Math.min(chars.length - 1, 2)));
}

export function maskPhone(phone) {
  const digits = String(phone ?? '');
  return digits.length === 11 ? `${digits.slice(0, 3)}****${digits.slice(7)}` : '***';
}
