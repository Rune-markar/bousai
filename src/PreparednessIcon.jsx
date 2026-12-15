// Small pictograms share a 24-unit grid. Keep navigation arrows and controls monochrome.
const calendar = <>
  <rect x="3" y="4.5" width="18" height="16" rx="3" fill="#fff9eb" />
  <path fill="#f6ac57" d="M3 9V7.5a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3V9Z" />
  <path d="M7.5 2.5v4m9-4v4" />
</>;

const box = <>
  <path fill="#f4bd72" d="m12 2 9.5 5v10L12 22l-9.5-5V7Z" />
  <path fill="#ffe2a5" d="m12 2 9.5 5-9.5 5-9.5-5Z" />
  <path fill="#dd9055" d="m12 12 9.5-5v10L12 22Z" />
  <path d="m7.3 4.5 9.4 5v3" />
</>;

const icons = {
  home: <>
    <path fill="#ffedc8" d="M4.5 10v9a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-9L12 4Z" />
    <path fill="#72ac8e" d="m1.5 10.5 9-8a2.3 2.3 0 0 1 3 0l9 8-2.1 2L12 5.3l-8.4 7.2Z" />
    <path fill="#ec9950" d="M9.5 21v-7h5v7Z" />
  </>,
  inventory: box,
  register: <>
    {box}
    <circle cx="18" cy="17.5" r="5.5" fill="#367761" stroke="#fffef6" />
    <path stroke="#fffef6" d="M15.5 17.5h5M18 15v5" />
  </>,
  review: <>
    <circle cx="10" cy="10" r="7.5" fill="#b3e1df" />
    <path d="m16 16 5 5" strokeWidth="3" />
    <path d="m7 10 2 2 4-4" />
  </>,
  planning: <>
    <path fill="#9fd3b2" d="M12 2q4 3 9 3v6q0 7-9 11-9-4-9-11V5q5 0 9-3Z" />
    <path strokeWidth="2.3" d="M12 8v4m0 3.5v.1" />
  </>,
  plan: <>
    <rect x="4" y="4" width="16" height="18" rx="2" fill="#fff5d9" />
    <rect x="8" y="2" width="8" height="5" rx="1.5" fill="#84bdac" />
    <path d="M8 11h8m-8 4h8m-8 3.5h4" />
  </>,
  family: <>
    <circle cx="16.5" cy="8" r="3.5" fill="#ffcd84" />
    <path fill="#ffcd84" d="M11 20v-2a5.5 5.5 0 0 1 11 0v2Z" />
    <circle cx="8.5" cy="7" r="4" fill="#96cdb5" />
    <path fill="#96cdb5" d="M2 20v-2a6.5 6.5 0 0 1 13 0v2Z" />
  </>,
  target: <>{calendar}<path d="m9 14 2 2 4-4" /></>,
  expiry: <>
    {calendar}
    <path d="M7 13h1m-1 3h1" />
    <circle cx="17" cy="16.5" r="5.5" fill="#ffdb84" />
    <path d="M17 14v3l2 1" />
  </>,
  water: <g stroke="#215b78">
    <path fill="#72c9ed" d="M12 2C9 7 4.5 10.5 4.5 14.5a7.5 7.5 0 0 0 15 0C19.5 10.5 15 7 12 2Z" />
    <path fill="#389eda" stroke="none" d="M6 16q8 3 11.5-6c4.5 9-7 16-11.5 6Z" />
    <path d="M8.5 12q-2 3 1 5" stroke="#fff" strokeWidth="2" />
  </g>,
  food: <g stroke="#76471e">
    <path fill="#fff5da" d="M3 12Q2.5 8 6 7q1-4 5-3 3-3 6 1 4 0 4 7Z" />
    <path fill="#f6af4f" d="M2 11h20q-1 9-10 9T2 11Z" />
    <path d="M8 21h8M7 14.5h10" />
  </g>,
  toilet: <>
    <path fill="#a7ddc7" d="M3 3h6v10H3z" />
    <path fill="#def5e9" d="M3 12h18q0 5-6 6l1 3H7l1-3q-5-1-5-6Z" />
    <path d="M12 9h8M3 6h3" />
  </>,
  risk: <>
    <path fill="#f8b27d" d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z" />
    <circle cx="12" cy="10" r="3" fill="#fff7dc" />
  </>,
  contact: <path fill="#97d6ba" d="M3 5q0-2 2-2h4l1.5 5.5L8 11q2 4 5 5l2.5-2.5L21 15v4q0 2-2 2C11 21 3 13 3 5Z" />,
  medicine: <>
    <path d="M8 7V3h8v4" />
    <rect x="2" y="7" width="20" height="14" rx="3" fill="#f4b7a0" />
    <path fill="#fff8ef" strokeWidth="1.2" d="M12 12c3-4 8 1 0 6-8-5-3-10 0-6Z" />
  </>,
  light: <>
    <path fill="#ffda67" d="M9 17C9 14 5 13 5 9a7 7 0 1 1 14 0c0 4-4 5-4 8Z" />
    <path d="M10 21h4m-2-4v-5l-2-2m2 2 2-2" />
  </>,
  power: <>
    <rect x="5" y="4" width="14" height="18" rx="3" fill="#81bda0" />
    <path d="M10 1.8h4" strokeWidth="2.6" />
    <path fill="#ffe483" strokeWidth="1.2" d="m13.5 6-6 8h4l-1 6 6-8h-4Z" />
  </>,
  roadmap: <>
    <path fill="#a2d6b5" d="m2 6 7-3 6 3 7-3v15l-7 3-6-3-7 3Z" />
    <path fill="#ffdc86" d="m9 3 6 3v15l-6-3Z" />
    <path d="M5.5 14 10 9l4 5 4-5" strokeDasharray="1 2.5" />
  </>,
};

export default function PreparednessIcon({ name, size = 24 }) {
  return <svg className="preparedness-icon" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false"
    fill="none" stroke="#204d43" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
    {icons[name]}
  </svg>;
}
