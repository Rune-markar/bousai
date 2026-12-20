import { Minus, Plus } from 'lucide-react';
import { useState, useRef, useEffect } from 'react';
export function Stepper({ name, value, max, min = 0, onChange }) {
  return (
    <div className="pl-step">
      <button aria-label={name + 'を減らす'} disabled={value <= min} onClick={() => onChange(value - 1)}>
        <Minus />
      </button>
      <NumberBox label={name} value={value} max={max} min={min} onChange={onChange} />
      <button aria-label={name + 'を増やす'} disabled={value >= max} onClick={() => onChange(value + 1)}>
        <Plus />
      </button>
    </div>
  );
}
export function NumberBox({ label, value, max = 100000, min = 0, onChange, step = 1 }) {
  const [empty, blank] = useState(false);
  return (
    <input
      aria-label={label}
      type="number"
      inputMode={step === 1 ? 'numeric' : 'decimal'}
      min={min}
      max={max}
      step={step}
      value={empty ? '' : value}
      onBlur={() => blank(false)}
      onFocus={(e) => e.target.select()}
      onChange={(e) => {
        blank(!e.target.value);
        onChange(
          Math.max(min, Math.min(max, Number((Math.round(+e.target.value / step) * step).toFixed(3)))),
        );
      }}
    />
  );
}
export function Bar({ value, max, base = 0 }) {
  const width = (n) => Math.min(100, Math.max(0, (100 * n) / (max || 1))) + '%';
  return (
    <span aria-hidden="true" className="pl-bar">
      <span style={{ width: width(value) }} />
      <i style={{ width: width(base) }} />
    </span>
  );
}
export function Field({ label, name, ...props }) {
  return (
    <label>
      {label}
      <NumberBox label={name || label} {...props} />
    </label>
  );
}

// Keep feedback visible even when changing a control several screens below the chart.
export function LiveResult({ children }) {
  const marker = useRef();
  const [show, visible] = useState(false);
  useEffect(() => {
    if (!window.IntersectionObserver) return;
    const watcher = new IntersectionObserver(
      ([e]) => visible(!e.isIntersecting && e.boundingClientRect.top < 80),
      { rootMargin: '-80px 0px 0px 0px' },
    );
    watcher.observe(marker.current);
    return () => watcher.disconnect();
  }, []);
  return (
    <>
      <div ref={marker} />
      {show && (
        <div className="pl-sticky">
          <button onClick={() => window.scrollTo({ top: 0, behavior: 'instant' })}>
            {children}
            <span>結果へ ↑</span>
          </button>
        </div>
      )}
    </>
  );
}
