import { useId, type CSSProperties } from 'react';
import { Tip } from './Tip';

interface SliderStyle extends CSSProperties {
  '--slider-fill': string;
}

export interface SliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  unit?: string;
  spectrum?: boolean;
  onChange(value: number): void;
}

/** Native range semantics with a shared track, fill and thumb in both engines. */
export function Slider({
  label,
  value,
  min,
  max,
  unit = '',
  spectrum = false,
  onChange,
}: SliderProps) {
  const id = useId();
  const style: SliderStyle = { '--slider-fill': `${((value - min) / (max - min)) * 100}%` };
  return (
    <div className="range-control">
      <Tip label={`Adjust ${label.toLowerCase()}`} className="range-tip">
        <input
          id={id}
          className="range-input"
          type="range"
          aria-label={label}
          aria-valuetext={`${value}${unit}`}
          min={min}
          max={max}
          step={1}
          value={value}
          style={style}
          data-spectrum={spectrum || undefined}
          onChange={(event) => onChange(Number(event.target.value))}
        />
      </Tip>
      <output htmlFor={id} className="range-value">
        {value}
        {unit}
      </output>
    </div>
  );
}
