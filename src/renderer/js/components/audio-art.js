// Speaker and microphone illustrations of the overview cards. They react to the live level
// through the --lv / --lvl CSS variables set by the meter loop (see styles/overview.css).

// Arc of a circle centred at (cx, cy) with radius r, spanning +-25 degrees on the left or right side.
function waveArc(cx, cy, r, side, cls) {
  const dx = r * 0.9063, dy = r * 0.4226;
  const x = side === 'left' ? cx - dx : cx + dx;
  return `<path class="wave ${cls}" d="M ${x.toFixed(1)} ${(cy - dy).toFixed(1)} A ${r} ${r} 0 0 ${side === 'left' ? 0 : 1} ${x.toFixed(1)} ${(cy + dy).toFixed(1)}"/>`;
}

function waves(cx, cy, radii, gradient) {
  return `<g stroke="url(#${gradient})">${radii.map((r, i) => waveArc(cx, cy, r, 'left', 'w' + (i + 1)) + waveArc(cx, cy, r, 'right', 'w' + (i + 1))).join('')}</g>`;
}

export function speakerSvg() {
  const screws = [[98, 30], [222, 30], [98, 266], [222, 266]]
    .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3.2" fill="#0d1118" stroke="rgba(255,255,255,0.1)"/>`).join('');
  const frameScrews = [[-1, -1], [1, -1], [-1, 1], [1, 1]]
    .map(([sx, sy]) => `<circle cx="${160 + sx * 47}" cy="${190 + sy * 47}" r="2.6" fill="#0b0e14" stroke="rgba(255,255,255,0.12)"/>`).join('');
  return `<svg class="art speaker" viewBox="0 0 320 300" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="spkCab" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2b3344"/><stop offset="1" stop-color="#131823"/></linearGradient>
      <linearGradient id="spkEdge" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff" stop-opacity="0.22"/><stop offset="1" stop-color="#ffffff" stop-opacity="0.02"/></linearGradient>
      <radialGradient id="spkCone" cx="0.5" cy="0.42" r="0.62"><stop offset="0" stop-color="#424c62"/><stop offset="0.65" stop-color="#1c222e"/><stop offset="1" stop-color="#0d1118"/></radialGradient>
      <radialGradient id="spkCap" cx="0.36" cy="0.3" r="0.8"><stop offset="0" stop-color="#b4bfd3"/><stop offset="0.35" stop-color="#525d73"/><stop offset="1" stop-color="#181d28"/></radialGradient>
      <radialGradient id="spkDome" cx="0.36" cy="0.3" r="0.85"><stop offset="0" stop-color="#f1f5f9"/><stop offset="0.4" stop-color="#8590a6"/><stop offset="1" stop-color="#222835"/></radialGradient>
      <linearGradient id="spkRing" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#6b7489"/><stop offset="0.5" stop-color="#1e2430"/><stop offset="1" stop-color="#535c71"/></linearGradient>
      <radialGradient id="spkGlow" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#38bdf8" stop-opacity="0.7"/><stop offset="0.6" stop-color="#818cf8" stop-opacity="0.25"/><stop offset="1" stop-color="#a78bfa" stop-opacity="0"/></radialGradient>
      <linearGradient id="spkWave" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#38bdf8"/><stop offset="1" stop-color="#a78bfa"/></linearGradient>
    </defs>
    <ellipse cx="160" cy="290" rx="96" ry="7" fill="#000" opacity="0.45"/>
    ${waves(160, 190, [112, 132, 152], 'spkWave')}
    <rect x="82" y="14" width="156" height="268" rx="24" fill="url(#spkCab)" stroke="url(#spkEdge)" stroke-width="1.5"/>
    <rect x="91" y="23" width="138" height="250" rx="17" fill="none" stroke="#ffffff" stroke-opacity="0.04"/>
    ${screws}
    <circle cx="160" cy="72" r="31" fill="url(#spkRing)"/>
    <circle cx="160" cy="72" r="25" fill="#0e121a"/>
    <circle cx="160" cy="72" r="18" fill="url(#spkDome)"/>
    <ellipse cx="153" cy="65" rx="5" ry="3" fill="#fff" opacity="0.4"/>
    <circle class="led" cx="160" cy="118" r="3"/>
    <circle class="glow" cx="160" cy="190" r="92" fill="url(#spkGlow)"/>
    <circle cx="160" cy="190" r="72" fill="url(#spkRing)"/>
    <circle cx="160" cy="190" r="63" fill="#0a0d13"/>
    ${frameScrews}
    <g class="cone">
      <circle cx="160" cy="190" r="58" fill="url(#spkCone)" stroke="#1b202a" stroke-width="7"/>
      <circle cx="160" cy="190" r="45" fill="none" stroke="#ffffff" stroke-opacity="0.05"/>
      <circle cx="160" cy="190" r="34" fill="none" stroke="#ffffff" stroke-opacity="0.04"/>
      <circle cx="160" cy="190" r="21" fill="url(#spkCap)"/>
      <ellipse cx="153" cy="182" rx="7" ry="4" fill="#fff" opacity="0.28"/>
    </g>
    <rect x="134" y="263" width="52" height="8" rx="4" fill="#0a0d13" stroke="#ffffff" stroke-opacity="0.05"/>
  </svg>`;
}

export function micSvg() {
  return `<svg class="art mic" viewBox="0 0 320 300" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="micMetal" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stop-color="#252b37"/><stop offset="0.28" stop-color="#9aa5ba"/><stop offset="0.55" stop-color="#2f3646"/><stop offset="0.82" stop-color="#66718a"/><stop offset="1" stop-color="#1e232e"/>
      </linearGradient>
      <pattern id="micMesh" width="7" height="7" patternUnits="userSpaceOnUse">
        <rect width="7" height="7" fill="#131822"/><circle cx="3.5" cy="3.5" r="1.7" fill="#6b768d"/>
      </pattern>
      <linearGradient id="micShade" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stop-color="#000" stop-opacity="0.65"/><stop offset="0.32" stop-color="#000" stop-opacity="0"/><stop offset="0.45" stop-color="#fff" stop-opacity="0.14"/><stop offset="0.62" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.65"/>
      </linearGradient>
      <radialGradient id="micInner" cx="0.5" cy="0.55" r="0.55"><stop offset="0" stop-color="#38bdf8" stop-opacity="0.9"/><stop offset="1" stop-color="#a78bfa" stop-opacity="0"/></radialGradient>
      <radialGradient id="micGlow" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#38bdf8" stop-opacity="0.6"/><stop offset="0.6" stop-color="#818cf8" stop-opacity="0.2"/><stop offset="1" stop-color="#a78bfa" stop-opacity="0"/></radialGradient>
      <linearGradient id="micWave" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#a78bfa"/><stop offset="1" stop-color="#38bdf8"/></linearGradient>
      <clipPath id="micClip"><rect x="118" y="18" width="84" height="152" rx="42"/></clipPath>
    </defs>
    <ellipse cx="160" cy="290" rx="78" ry="7" fill="#000" opacity="0.45"/>
    ${waves(160, 92, [84, 104, 124], 'micWave')}
    <ellipse cx="160" cy="282" rx="58" ry="10" fill="url(#micMetal)"/>
    <ellipse cx="160" cy="279" rx="52" ry="7" fill="#1a1f29"/>
    <rect x="155" y="206" width="10" height="74" fill="url(#micMetal)"/>
    <rect x="151" y="166" width="18" height="44" rx="4" fill="url(#micMetal)"/>
    <circle class="glow" cx="160" cy="92" r="96" fill="url(#micGlow)"/>
    <g clip-path="url(#micClip)">
      <rect x="118" y="18" width="84" height="100" fill="url(#micMesh)"/>
      <rect class="inner" x="118" y="18" width="84" height="100" fill="url(#micInner)"/>
      <rect x="118" y="18" width="84" height="100" fill="url(#micShade)"/>
      <rect x="118" y="112" width="84" height="12" fill="url(#micMetal)"/>
      <rect x="118" y="124" width="84" height="46" fill="url(#micMetal)"/>
      <rect x="118" y="124" width="84" height="46" fill="#000" opacity="0.25"/>
    </g>
    <rect x="118" y="18" width="84" height="152" rx="42" fill="none" stroke="#ffffff" stroke-opacity="0.16" stroke-width="1.5"/>
    <circle class="led" cx="160" cy="142" r="3.5"/>
    <rect x="148" y="152" width="24" height="2" rx="1" fill="#fff" opacity="0.18"/>
    <path d="M 104 116 L 104 148 Q 104 206 160 206 Q 216 206 216 148 L 216 116" fill="none" stroke="url(#micMetal)" stroke-width="9" stroke-linecap="round"/>
    <circle cx="104" cy="116" r="10" fill="url(#micMetal)" stroke="#000" stroke-opacity="0.35"/>
    <circle cx="216" cy="116" r="10" fill="url(#micMetal)" stroke="#000" stroke-opacity="0.35"/>
    <circle cx="104" cy="116" r="3.5" fill="#11151d"/>
    <circle cx="216" cy="116" r="3.5" fill="#11151d"/>
  </svg>`;
}
