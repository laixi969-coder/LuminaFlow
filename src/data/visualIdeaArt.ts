// The picker and the offline poster preview share the same small composition studies.
const studies: Record<string, string> = {
  accent: `
    <rect width="180" height="120" fill="#242542"/>
    ${[0, 40, 80, 120].map((y, row) =>
      Array.from({ length: 6 }, (_, i) =>
        `<circle cx="${40 * i - 10 + (row % 2) * 20}" cy="${y}" r="17" fill="${(row + i) % 2 ? "#6259a2" : "#8174c5"}"/>`
      ).join("")
    ).join("")}
    <circle cx="90" cy="40" r="17" fill="#ffbc40"/>
    <path d="M80 38a11 11 0 0 1 10-9" fill="none" stroke="#fff1af" stroke-width="4"/>`,
  scale: `
    <rect width="180" height="120" fill="#2854ba"/>
    <path d="M0 100h180v20H0z" fill="#132957"/>
    <circle cx="131" cy="36" r="65" fill="#ff654b"/>
    <path d="M81 30a50 50 0 0 1 26-39" fill="none" stroke="#ffab79" stroke-width="7"/>
    <circle cx="37" cy="91" r="10" fill="#fff3cf"/>`,
  diagonal: `
    <rect width="180" height="120" fill="#412470"/>
    <path d="M-20 102 168-20M12 138 200 16M94 138 200 69" stroke="#d5f450" stroke-width="22"/>
    <path d="m42 94 96-62" stroke="#fff6d6" stroke-width="7"/>
    <circle cx="93" cy="61" r="23" fill="#ff635b" stroke="#fff6d6" stroke-width="5"/>`,
  breakout: `
    <rect width="180" height="120" fill="#2670b2"/>
    <path fill="#164272" d="M39 26h106v78H39z"/>
    <path fill="#112742" stroke="#fff3d7" stroke-width="8" d="M34 18h106v76H34z"/>
    <path fill="#112742" opacity=".55" d="M83 64h40l44 41q-32 16-65 0z"/>
    <path fill="#d34138" d="M68 66a23 23 0 0 1 31-33l49 19-45 52z"/>
    <circle cx="130" cy="79" r="35" fill="#ff754d"/>
    <path d="M108 75a22 22 0 0 1 20-18" fill="none" stroke="#ffc887" stroke-width="6"/>`,
  speed: `
    <rect width="180" height="120" fill="#11283e"/>
    <path d="M22 26h108M0 60h128M45 94h85" stroke="#33cdcc" stroke-width="5"/>
    <path d="M0 41h130M27 78h103" stroke="#ff8251" stroke-width="10"/>
    <circle cx="127" cy="60" r="33" fill="#ff8251"/>
    <path d="M115 59h23m-10-11 11 11-11 11" stroke="#fff4d9" stroke-width="6" fill="none"/>`,
  space: `
    <rect width="180" height="120" fill="#a4dfe9"/>
    <path d="M0 82 41 72l47 12 58-16 34 6v26H0Z" fill="#6db6d4"/>
    <path d="M0 83h180v37H0z" fill="#e2f5f0"/>
    <path d="M108 92h8l5 24h-7z" fill="#98cad6"/>
    <circle cx="111" cy="70" r="4.5" fill="#c52f29"/>
    <path d="M107 76h8l3 15h-14Z" fill="#ed3f2b"/>`,
  fusion: `
    <rect width="180" height="120" fill="#ffdfac"/>
    <path fill="#ce3d2b" d="M33 94Q58 85 68 67 49 46 65 10q6 20 26 25Q111 45 107 65q9-28 31-16l15 8-17 3Q111 108 63 88Z"/>
    <path fill="#ff903b" d="M65 10Q51 44 77 65q10 9 5 19 18-4 13-24Q72 43 65 10Z"/>
    <path fill="#ffe494" d="M74 47q7 14 10 31 8-14-10-31Z"/>
    <circle cx="132" cy="54" r="2.6" fill="#ffdfac"/>`,
  exaggerate: `
    <rect width="180" height="120" fill="#e14c22"/>
    <circle cx="90" cy="-14" r="78" fill="#ffbd38" stroke="#fff1ad" stroke-width="7"/>
    <path d="m90-14 60 39M90-14l34 65M90-14v74M90-14 56 51M90-14 30 25" stroke="#fff1ad" stroke-width="4"/>
    <path d="M90 65q-12 17 0 17 12 0 0-17" fill="#ffdc55"/>
    <path d="M72 87h36l-5 25H77z" fill="#fff1ad"/>
    <path d="M77 94h26l-3 14H80z" fill="#ff9b19"/>`,
  sensory: `
    <rect width="180" height="120" fill="#0b5065"/>
    <g fill="none" stroke="#73e4df" stroke-width="4">
      <ellipse cx="90" cy="79" rx="40" ry="11"/>
      <ellipse cx="90" cy="79" rx="65" ry="21"/>
      <ellipse cx="90" cy="79" rx="91" ry="33"/>
    </g>
    <rect x="65" y="12" width="50" height="69" rx="7" fill="#ffb733"/>
    <circle cx="90" cy="29" r="7" fill="#132a40"/>
    <circle cx="90" cy="58" r="16" fill="#132a40"/>
    <circle cx="90" cy="58" r="7" fill="#ff8251"/>`,
};

export function visualIdeaSvg(code: string, width = 900, height = 600): string {
  if (!Object.hasOwn(studies, code)) return "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 180 120" stroke-linecap="round" stroke-linejoin="round">${studies[code]}</svg>`;
}

export function visualIdeaUrl(code: string): string {
  return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(visualIdeaSvg(code));
}
