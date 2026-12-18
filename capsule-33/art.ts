// Built-in artwork: the Mark印 seal and the fallback illustration used when AI image generation is
// unavailable (quota spent, endpoint down) or still loading. Inline SVG: no network, works offline.

export function sealSvg(size = 56, id = "s"): string {
  return `<svg class="seal" width="${size}" height="${size}" viewBox="0 0 120 120" role="img" aria-label="Mark印">
<defs><filter id="${id}r" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="2" seed="7"/><feDisplacementMap in="SourceGraphic" scale="3.2"/></filter>
<filter id="${id}g"><feTurbulence type="fractalNoise" baseFrequency="1.6" numOctaves="1" seed="2" result="n"/><feColorMatrix in="n" type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 -1.6 1.15"/><feComposite in2="SourceGraphic" operator="in"/></filter></defs>
<g filter="url(#${id}r)"><rect x="6" y="6" width="108" height="108" rx="9" fill="#b8322a"/>
<rect x="13" y="13" width="94" height="94" rx="5" fill="none" stroke="#f7efe2" stroke-width="2.6"/>
<text x="60" y="33" text-anchor="middle" font-size="13.5" letter-spacing="3.5" font-weight="700" fill="#f7efe2" font-family="Georgia,'Times New Roman',serif">MARK</text>
<line x1="28" y1="40" x2="92" y2="40" stroke="#f7efe2" stroke-width="1.6"/>
<text x="60" y="95" text-anchor="middle" font-size="56" font-weight="700" fill="#f7efe2" font-family="'Kaiti SC','STKaiti','KaiTi','Songti SC','STSong','Noto Serif CJK SC','Noto Serif SC',serif">印</text></g>
<rect x="6" y="6" width="108" height="108" rx="9" fill="#fff" opacity=".18" filter="url(#${id}g)"/></svg>`;
}

export const ILLUSTRATION = `<svg class="art" viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" role="img" aria-label="ink-wash landscape">
<defs>
<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#efe4d2"/><stop offset=".65" stop-color="#f6efe3"/><stop offset="1" stop-color="#ece2d1"/></linearGradient>
<radialGradient id="sun" cx=".45" cy=".4" r=".6"><stop offset="0" stop-color="#d4493b"/><stop offset="1" stop-color="#a82c24"/></radialGradient>
<linearGradient id="m1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7d817d" stop-opacity=".55"/><stop offset="1" stop-color="#7d817d" stop-opacity="0"/></linearGradient>
<linearGradient id="m2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3f4441" stop-opacity=".8"/><stop offset="1" stop-color="#3f4441" stop-opacity=".05"/></linearGradient>
<linearGradient id="m3" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1d1a16" stop-opacity=".95"/><stop offset="1" stop-color="#1d1a16" stop-opacity=".55"/></linearGradient>
<filter id="paper"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="3" seed="4"/><feColorMatrix type="matrix" values="0 0 0 0 .45  0 0 0 0 .38  0 0 0 0 .3  0 0 0 .09 0"/></filter>
<filter id="soft"><feGaussianBlur stdDeviation="1.2"/></filter>
</defs>
<rect width="400" height="300" fill="url(#sky)"/>
<circle cx="282" cy="100" r="36" fill="url(#sun)" opacity=".92"/>
<path d="M0 196 C38 160 66 138 104 164 C130 182 150 118 192 132 C226 144 236 170 262 150 C300 120 338 136 400 168 L400 300 L0 300Z" fill="url(#m1)" filter="url(#soft)"/>
<path d="M0 228 C40 200 78 206 118 196 C160 186 182 160 220 178 C258 196 282 186 314 176 C350 166 376 190 400 204 L400 300 L0 300Z" fill="url(#m2)"/>
<rect x="0" y="214" width="400" height="16" fill="#f6efe3" opacity=".55" filter="url(#soft)"/>
<path d="M0 262 C52 240 104 258 150 248 C196 238 232 230 276 246 C318 260 360 244 400 252 L400 300 L0 300Z" fill="url(#m3)"/>
<g stroke="#a82c24" stroke-opacity=".35" stroke-width="2"><line x1="252" y1="276" x2="312" y2="276"/><line x1="264" y1="284" x2="300" y2="284"/><line x1="274" y1="291" x2="290" y2="291"/></g>
<path d="M112 268 l34 0 l-6 6 l-22 0 z" fill="#1d1a16"/><line x1="130" y1="268" x2="130" y2="252" stroke="#1d1a16" stroke-width="1.4"/>
<g fill="none" stroke="#1d1a16" stroke-width="1.6" stroke-linecap="round"><path d="M150 84 q6 -6 12 0 q6 -6 12 0"/><path d="M182 70 q4 -4 8 0 q4 -4 8 0"/><path d="M128 100 q3 -3 6 0 q3 -3 6 0"/></g>
<rect width="400" height="300" filter="url(#paper)"/>
</svg>`;
