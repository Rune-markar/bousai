import { useId } from 'react';

function CottageWindow({ x, y }) {
  return <g transform={`translate(${x} ${y})`}>
    <rect x="-2" y="-2" width="25" height="32" rx="1.5" fill="#d5b788" />
    <rect className="house-pane" width="21" height="27" rx="1" fill="#87c2ca" stroke="#3b605a" strokeWidth="2.5" />
    <path className="house-pane-shade" fill="#467984" d="M1 1h19v6H1z" />
    <path fill="#e2f7ed" d="M1 17 14 2h5L1 23zm9 9 10-12v4l-6 8z" opacity=".65" />
    <path stroke="#fff8de" strokeWidth="2" d="M10.5 1v25M1 11h19" />
    <path fill="#936840" d="M-4 28h29v4H-4z" />
    <path stroke="#d79659" strokeWidth="2" d="M-4 28h29" />
  </g>;
}

function GardenTree({ transform }) {
  return <g transform={transform}>
    <path fill="#528668" d="M0 3C-17 3-24-9-20-27c2-8 6-11 6-18C-13-59-6-67 2-67c10 0 16 14 15 25C31-16 21 3 0 3Z" />
    <path fill="#8eb465" d="M-20-27c2-8 6-11 6-18C-13-59-6-67 2-67c5 0 10 4 12 11C4-51 9-37 1-32c-9 6-4 17-19 23q-5-7-2-18Z" />
    <path fill="none" stroke="#42634b" strokeWidth="3.5" strokeLinecap="round" d="M0 23v-66m0 32 11-14M0-20l-10-12" />
    <path fill="none" stroke="#c6d883" strokeWidth="3.5" strokeLinecap="round" d="m-7-46 1-4m-8 29 1-4" />
  </g>;
}

export function SceneHouseGraphic() {
  const id = useId();
  return <svg className="scene-house-graphic" viewBox="0 0 264 184" aria-hidden="true" focusable="false" strokeLinejoin="round">
    <defs>
      <linearGradient id={`${id}-roof`} x2=".35" y2="1">
        <stop stopColor="#629785" /><stop offset="1" stopColor="#246054" />
      </linearGradient>
      <linearGradient id={`${id}-plaster`} x2="0" y2="1">
        <stop stopColor="#ebc78e" /><stop offset=".55" stopColor="#fff6d8" /><stop offset="1" stopColor="#f7e3b8" />
      </linearGradient>
    </defs>
    {/* Sky and garden */}
    <g className="house-day">
      <circle cx="49" cy="44" r="23" fill="#ffda83" />
      <path fill="#fffefa" d="M9 58q0-9 13-9a14 14 0 0 1 26 2q11-2 13 7Zm191-12q1-7 10-6a12 12 0 0 1 23 0q11-2 14 6Z" />
      <path fill="none" stroke="#537a6c" strokeWidth="2" strokeLinecap="round" d="M74 26q6-1 9 4 2-6 8-6m-1-10q4 0 6 3 2-4 6-4" />
    </g>
    <g className="house-night" fill="#ffe3a1">
      <path d="M55 17a22 22 0 1 0 15 34A24 24 0 0 1 55 17Z" />
      <path d="m80 34 2-7 2 7 6 2-6 2-2 7-2-7-6-2Zm137 2 3-10 3 10 8 3-8 3-3 9-3-9-8-3Z" />
      <circle cx="20" cy="59" r="2" /><circle cx="238" cy="20" r="2" /><circle cx="93" cy="12" r="2" />
    </g>
    <ellipse cx="132" cy="151" rx="127" ry="24" fill="#cfdfa7" />
    <ellipse cx="137" cy="151" rx="111" ry="17" fill="#93b481" />
    <GardenTree transform="translate(232 124) scale(.9)" />
    <GardenTree transform="translate(32 133)" />
    <path fill="#396d55" d="M187 143q5-27 25-20 9-22 24-5 18-1 17 22l-24 9ZM14 145q-3-16 15-18 13-21 30-6l6 30Z" />
    {/* Gable and shaded side elevation */}
    <path className="house-wall-shade" fill="#dbb885" stroke="#795c41" strokeWidth="2" d="m153 90 61-16v74l-61 16Z" />
    <g transform="matrix(1 -.26 0 1 154 90)">
      <path fill="#b48961" d="M0 0h60v16L0 22Z" />
      <path stroke="#cda575" strokeWidth="1.8" d="M1 29h59M1 39h59M1 49h59M1 59h59" />
      <path fill="#6a7663" d="M0 66h60v8H0z" />
      <CottageWindow x={13} y={26} />
      <path fill="none" stroke="#785c42" strokeWidth="4" d="M53 9v58" />
    </g>
    <g transform="matrix(1 .09 0 1 54 80)">
      <path fill={`url(#${id}-plaster)`} stroke="#835e40" strokeWidth="2" d="M0 3 50-53 100 3v72H0Z" />
      <path fill="#b68b58" opacity=".46" d="M0 5 50-51 100 4v14L50-37 0 18Z" />
      <path fill="#b19a72" d="M0 67h100v8H0z" />
      <path stroke="#ab7646" strokeWidth="3" d="M2 5v62M98 5v62" />
      <circle cx="50" cy="-11" r="11" fill="#ffefcb" stroke="#b37c4b" strokeWidth="2" />
      <circle className="house-glass" cx="50" cy="-11" r="8" fill="#437577" />
      <path stroke="#ffefcb" strokeWidth="2" d="M50-19v16m-8-8h16" />
      <CottageWindow x={10} y={21} />
      <CottageWindow x={69} y={21} />
      <rect x="37" y="20" width="26" height="52" fill="#704832" rx="1" />
      <path fill="#cf743d" d="M40 22h20v49H40z" />
      <path fill="#ed9e52" d="M41 27h17v39H41z" />
      <path fill="#99502e" d="M43 30h13v15H43zm1 21h2v13h-2zm9 0h2v13h-2z" />
      <path fill="#ffe5a0" d="M45 32h9v11h-9z" />
      <circle cx="56" cy="48" r="2.3" fill="#593e2a" />
      <path fill="#805331" d="M32 16h36v6H32z" />
      <path fill="#44806b" stroke="#22584c" strokeWidth="2" d="M37 8h26l7 9H30Z" />
    </g>
    {/* Standing seams follow the long roof slope. */}
    <path fill={`url(#${id}-roof)`} stroke="#1c4c42" strokeWidth="2.5" d="m102 27 62-16 62 73-62 17Z" />
    <path fill="none" stroke="#25584c" strokeWidth="2.4" d="m118 24 62 73m-47-77 62 73m-47-77 62 73" />
    <path fill="none" stroke="#96bdae" strokeWidth="1.4" d="m120 24 62 73m-47-77 62 73m-47-77 62 73" />
    <path fill="#214d40" d="m163 99 64-17v7l-64 17Z" />
    <path fill="#b96641" stroke="#754534" strokeWidth="2" d="M161 42V16l14-4 8 4v31l-9 3Z" />
    <path fill="#df8e5b" d="m162 18 11 3v27l-11-7Z" />
    <path fill="#734938" d="m158 12 15-4 13 4v7l-13 4-15-4Z" />
    <path fill="#ffc08a" d="m158 12 15-4 13 4-13 4Z" />
    <path fill="#fff1c9" stroke="#744a30" strokeWidth="2" d="m45 87 59-61 59 72v9l-59-68-59 57Z" />
    <path fill="#38715d" stroke="#19483c" strokeWidth="2.5" d="m38 86 63-64q3-3 6 0l62 76-7 6-58-70-59 59Z" />
    <path fill="none" stroke="#90b995" strokeWidth="2.5" d="m42 85 62-62 62 75" />
    {/* Front steps and flowering shrubs */}
    <path fill="#fdf2d3" d="m89 158 29 2 16 17-62-1Z" />
    <path fill="#927452" d="m84 155 39 3v6l-39-3Z" />
    <path fill="#c8a47b" d="m81 161 44 3 3 6-51-4Z" />
    <path fill="#4e845b" d="M8 150c0-11 10-16 20-12 4-14 17-19 26-7 12-5 23 5 20 17q9 0 7 10-37 3-73-8Zm123 13q-3-17 13-18 4-19 22-11 11-12 20 1 11 0 13 13-20 16-68 15Z" />
    <path fill="#88b356" d="M7 148q1-14 17-13 4-10 15-9 14 2 12 18-12-7-15 4Zm144 13q-3-13 12-16 4-15 18-12 11-14 27-1 13-7 22 8-20 14-79 21Z" />
    <path fill="#609353" d="M196 151q1-13 12-13 6-15 21-10 15 0 17 14Z" />
    <g fill="#ffe48a">
      <circle cx="26" cy="142" r="3" /><circle cx="59" cy="143" r="3.5" /><circle cx="68" cy="151" r="2.5" />
      <circle cx="147" cy="154" r="3" /><circle cx="157" cy="144" r="3" /><circle cx="219" cy="138" r="3" />
    </g>
    <path fill="none" stroke="#fffadd" strokeWidth="3.5" strokeLinecap="round" d="m41 135 1-1m6 15 1-1m135-5 1-1m-14 10 1-1m59-13 1-1" />
  </svg>;
}

export function SceneBagGraphic() {
  return <svg className="home-bag-graphic" viewBox="0 0 120 120" aria-hidden="true" focusable="false" stroke="#244c42" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round">
    <ellipse cx="60" cy="109" rx="51" ry="7" fill="#dbe4cf" stroke="none" />
    <path fill="#b27a43" d="M44 22V14c0-13 32-13 32 0v8h-8v-7c0-5-16-5-16 0v7Z" />
    <rect x="21" y="24" width="78" height="84" rx="16" fill="#245548" />
    <rect x="30" y="28" width="60" height="75" rx="13" fill="#d68338" />
    {/* Water bottle and side pockets */}
    <path fill="#90d1dc" d="M10 78V60l4-7h8l4 7v18Z" />
    <path fill="#457d88" d="M13 47h10v8H13z" />
    <path fill="#629882" d="M7 72h20v30H16q-9 0-9-9Zm86-4h13q7 0 7 7v18q0 9-9 9H93Z" />
    <path stroke="#a7cba2" d="M12 79h9m78-1h9" />
    <rect x="28" y="68" width="64" height="36" rx="9" fill="#f5ad45" />
    <path fill="#d17a36" stroke="none" d="M30 90q3 6 12 6h36q9 0 12-6v4q0 8-8 8H38q-8 0-8-8Z" />
    <path d="M36 80h48m-8 0v8" fill="none" />
    <path className="home-backpack-flap" fill="#ffc95e" d="M26 36q0-8 8-8h52q8 0 8 8v17c0 13-68 13-68 0Z" />
    <path fill="#386e5e" d="M36 35h8v33h-8zm40 0h8v33h-8z" />
    <path fill="#fff1ca" d="M34 54h12v10H34zm40 0h12v10H74z" />
    <path fill="#fff4d4" d="m60 39 9 3c0 10-3 13-9 16-6-3-9-6-9-16Z" />
    <path strokeWidth="2.5" fill="none" d="m56 48 3 3 5-6" />
    {/* Rolled mat */}
    <rect x="14" y="14" width="92" height="22" rx="11" fill="#73af94" />
    <path stroke="#c0e0ab" d="M24 20h66" />
    <circle cx="96" cy="25" r="11" fill="#abd4ab" />
    <path d="M96 30a5 5 0 1 1 5-5" fill="none" />
    <path fill="#335d4b" d="M34 14h8v22h-8zm39 0h8v22h-8z" />
  </svg>;
}

export function SceneShelterGraphic() {
  return <svg className="scene-shelter-graphic" viewBox="0 0 132 120" aria-hidden="true" focusable="false" stroke="#284f49" strokeWidth="3" strokeLinejoin="round">
    <ellipse cx="66" cy="104" rx="63" ry="9" fill="#d2dfb3" stroke="none" />
    <path d="M98 59V9" />
    <path fill="#ef9445" stroke="#a7592b" strokeWidth="2" d="M99 10h27l-6 8 6 8H99Z" />
    <path fill="#f3dfb2" d="M10 52h112v49H10z" />
    <path fill="#568190" d="M4 55 14 39h104l10 16Z" />
    <path fill="#487984" strokeWidth="2" d="M16 63h20v12H16zm0 19h20v12H16zm80-19h20v12H96zm0 19h20v12H96Z" />
    <path stroke="#c2e5de" d="M26 64v10m0 9v10m80-29v10m0 9v10" />
    <path fill="#fff1d0" d="M41 33h50v69H41Z" />
    <path fill="#558696" d="m34 35 32-22 32 22-4 6-28-18-28 18Z" />
    <path fill="#315f60" d="M52 75h28v27H52z" />
    <path stroke="#b6d4c8" d="M66 77v24" />
    <path className="shelter-canopy" fill="#669896" d="M47 67h38l6 9H41Z" />
    <rect x="50" y="36" width="32" height="28" rx="4" fill="#217357" stroke="none" />
    <circle cx="69" cy="42" r="3" stroke="none" fill="#fff" />
    <path stroke="#fff" strokeLinecap="round" strokeWidth="3.5" fill="none" d="m55 50 5-5 7 3 4 4 5-3m-9-1-4 6 6 2 2 4m-8-6-6 6" />
    <path className="shelter-ramp" fill="#c3b698" strokeWidth="2" d="M47 101h38l11 10H36Z" />
    <path fill="#6a9c60" stroke="none" d="M1 101q-1-14 11-14 6 0 8 7 10-2 10 10Zm130 0q1-14-11-14-6 0-8 7-10-2-10 10Z" />
  </svg>;
}
