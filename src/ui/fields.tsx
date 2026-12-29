import { useState } from 'react';

/** 입력하는 동안에는 지우거나 고칠 수 있게 두고, 쓸 수 있는 값이 되면 바로 반영한다. */
export function NumberField({ id, label, unit, min, max, step, value, onChange }: { id: string; label: string; unit: string; min: number; max: number; step: number; value: number; onChange: (v: number) => void }) {
  const [text, setText] = useState(String(value));
  const fit = (v: number) => Math.round(Math.min(max, Math.max(min, v)) / step) * step;
  const type = (next: string) => {
    setText(next);
    const v = Number(next);
    if (next !== '' && v >= min && v <= max && fit(v) === v) onChange(v);
  };
  const finish = () => {
    const v = text === '' || !Number.isFinite(Number(text)) ? value : fit(Number(text));
    setText(String(v));
    onChange(v);
  };
  return (
    <>
      <label htmlFor={id}>{label}</label>
      <span className="number">
        <input type="range" aria-label={label} tabIndex={-1} min={min} max={max} step={step} value={value} onChange={e => type(e.target.value)} />
        <input id={id} type="number" inputMode="numeric" min={min} max={max} step={step} value={text} onChange={e => type(e.target.value)} onBlur={finish} />{unit}
      </span>
    </>
  );
}

export function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: Record<T, string>; onChange: (v: T) => void }) {
  return (
    <fieldset>
      <legend>{label}</legend>
      {(Object.keys(options) as T[]).map(k => (
        <label key={k}><input type="radio" name={label} value={k} checked={value === k} onChange={() => onChange(k)} />{options[k]}</label>
      ))}
    </fieldset>
  );
}

export function Slider({ label, min, max, value, onChange }: { label: string; min: number; max: number; value: number; onChange: (v: number) => void }) {
  return (
    <label className="slider">
      <span>{label}</span>
      <input type="range" min={min} max={max} step={0.05} value={value} onChange={e => onChange(Number(e.target.value))} />
      <output>{Math.round(value * 100)}%</output>
    </label>
  );
}
