const SKIN = '#ffc9d6', EAR = '#f7a8be', EAR_IN = '#ef8aa8', SNOUT = '#ff9fba', NOSE = '#b8486b', INK = '#3b2230', BLUSH = '#ff7fa3';

const EYES = {
  yuanqi: `<circle cx="45" cy="63" r="6" fill="${INK}"/><circle cx="75" cy="63" r="6" fill="${INK}"/><circle cx="47.2" cy="60.6" r="2.2" fill="#fff"/><circle cx="77.2" cy="60.6" r="2.2" fill="#fff"/><circle cx="43.4" cy="65.4" r="1" fill="#fff"/><circle cx="73.4" cy="65.4" r="1" fill="#fff"/>
    <path d="M38 52 q7 -5 13 -1 M69 51 q6 -4 13 1" stroke="${INK}" stroke-width="2.4" fill="none" stroke-linecap="round"/>`,
  gaoleng: `<path d="M38.5 63 a6.5 5.5 0 0 0 13 0 z M68.5 63 a6.5 5.5 0 0 0 13 0 z" fill="${INK}"/><path d="M37 63 h16 M67 63 h16" stroke="${INK}" stroke-width="2.6" stroke-linecap="round"/>
    <path d="M38 55 l13 2.5 M82 55 l-13 2.5" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/>`,
  wenrou: `<path d="M39 64 q6 -6.5 12 0 M69 64 q6 -6.5 12 0" stroke="${INK}" stroke-width="2.8" fill="none" stroke-linecap="round"/>`,
};
const MOUTH = {
  yuanqi: `<path d="M53 90 q7 10 14 0 z" fill="${NOSE}"/><path d="M56 93.5 q4 3.2 8 0" fill="#ff8fab"/>`,
  gaoleng: `<path d="M55 92 h10" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/>`,
  wenrou: `<path d="M55.5 90.5 q4.5 4 9 0" stroke="${INK}" stroke-width="2.4" fill="none" stroke-linecap="round"/>`,
};
const ACC = {
  yuanqi: `<path d="M84 22 l3.6 7.4 8.1 1.2 -5.9 5.7 1.4 8.1 -7.2 -3.8 -7.2 3.8 1.4 -8.1 -5.9 -5.7 8.1 -1.2 z" fill="#ffb020" stroke="#e08a00" stroke-width="1.2" stroke-linejoin="round"/>`,
  gaoleng: `<rect x="36" y="34" width="20" height="11" rx="5" fill="#1f2937"/><rect x="64" y="34" width="20" height="11" rx="5" fill="#1f2937"/><path d="M56 38 h8" stroke="#1f2937" stroke-width="2.4"/><path d="M40 37 l5 0" stroke="#6b7280" stroke-width="1.6" stroke-linecap="round"/><path d="M68 37 l5 0" stroke="#6b7280" stroke-width="1.6" stroke-linecap="round"/>`,
  wenrou: `<path d="M60 31 q-1 -8 2 -13" stroke="#3f9a5a" stroke-width="2.4" fill="none" stroke-linecap="round"/><path d="M62 19 q9 -7 15 -1 q-7 6 -15 1 z" fill="#58b874"/><path d="M61 22 q-9 -6 -14 0 q7 5 14 0 z" fill="#7fcf93"/>`,
};

export function mascotSvg(persona = 'yuanqi', opts = {}) {
  const p = EYES[persona] ? persona : 'yuanqi';
  const size = opts.size || 64;
  const bg = opts.bg ? `<circle cx="60" cy="60" r="60" fill="${opts.bg}"/>` : '';
  const blush = p === 'wenrou' ? 0.75 : p === 'yuanqi' ? 0.6 : 0.35;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="${size}" height="${size}" role="img" aria-label="${opts.label || 'Tuntun'}">${bg}
  <path d="M27 50 C19 26 31 17 49 30 Z" fill="${EAR}"/><path d="M31 45 C27 30 34 25 44 32 Z" fill="${EAR_IN}"/>
  <path d="M93 50 C101 26 89 17 71 30 Z" fill="${EAR}"/><path d="M89 45 C93 30 86 25 76 32 Z" fill="${EAR_IN}"/>
  <ellipse cx="60" cy="68" rx="40" ry="36" fill="${SKIN}"/>
  <ellipse cx="60" cy="96" rx="22" ry="5" fill="#f4b3c4" opacity=".55"/>
  ${ACC[p]}
  <ellipse cx="34" cy="78" rx="7.5" ry="4.6" fill="${BLUSH}" opacity="${blush}"/><ellipse cx="86" cy="78" rx="7.5" ry="4.6" fill="${BLUSH}" opacity="${blush}"/>
  ${EYES[p]}
  <ellipse cx="60" cy="78" rx="14" ry="10" fill="${SNOUT}"/><ellipse cx="55" cy="78" rx="2.4" ry="3.6" fill="${NOSE}"/><ellipse cx="65" cy="78" rx="2.4" ry="3.6" fill="${NOSE}"/>
  ${MOUTH[p]}
</svg>`;
}

export const mascotDataUrl = (persona, opts = {}) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(mascotSvg(persona, { size: 240, ...opts }))}`;
