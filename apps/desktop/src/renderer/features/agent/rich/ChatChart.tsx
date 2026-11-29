import { useId, useState } from 'react';
import type { ChatChart as Chart } from '@daybreak/contracts';
import { formatChatValue } from './format';

const COLORS = ['var(--chart-1)', 'var(--info)', 'var(--success)'];
const WIDTH = 360;
const HEIGHT = 160;
const LEFT = 8;
const TOP = 12;
const BOTTOM = 140;

export function ChatChart({ chart }: { chart: Chart }) {
  const id = useId();
  const [selected, setSelected] = useState(0);
  const active = Math.min(selected, chart.labels.length - 1);
  const values = chart.series.flatMap((series) =>
    series.values.filter((value): value is number => value !== null),
  );
  const min = Math.min(0, ...values);
  const max = Math.max(1, ...values);
  const span = max - min || 1;
  const y = (value: number) => BOTTOM - ((value - min) / span) * (BOTTOM - TOP);
  const step = (WIDTH - LEFT * 2) / chart.labels.length;
  const x = (index: number) => LEFT + step * (index + 0.5);
  const hasData = values.length > 0;
  return (
    <section className="chat-chart" aria-labelledby={`${id}-title`}>
      <h4 id={`${id}-title`} className="chat-block-title">
        {chart.title}
      </h4>
      <div className="chat-chart-scale" aria-hidden="true">
        <span>{formatChatValue(max, chart.format)}</span>
        <span>{formatChatValue(min, chart.format)}</span>
      </div>
      {hasData ? (
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          role="img"
          aria-label={`${chart.title}. ${chart.style === 'bar' ? 'Bar' : 'Line'} chart. Use the data point control or data table for exact values.`}
          onPointerMove={(event) => {
            const bounds = event.currentTarget.getBoundingClientRect();
            if (bounds.width)
              setSelected(
                Math.max(
                  0,
                  Math.min(
                    chart.labels.length - 1,
                    Math.floor(
                      ((event.clientX - bounds.left) / bounds.width) * chart.labels.length,
                    ),
                  ),
                ),
              );
          }}
        >
          <line x1={LEFT} x2={WIDTH - LEFT} y1={y(0)} y2={y(0)} stroke="var(--border)" />
          <line
            x1={x(active)}
            x2={x(active)}
            y1={TOP}
            y2={BOTTOM}
            stroke="var(--fg-muted)"
            strokeDasharray="3 4"
            opacity={0.35}
          />
          {chart.series.map((series, seriesIndex) => {
            const color = COLORS[seriesIndex] ?? COLORS[0];
            let previous = false;
            const path = series.values
              .map((value, index) => {
                if (value === null) {
                  previous = false;
                  return '';
                }
                const command = previous ? 'L' : 'M';
                previous = true;
                return `${command}${x(index)},${y(value)}`;
              })
              .join(' ');
            return (
              <g key={series.name}>
                {chart.style === 'line' && (
                  <path
                    d={path}
                    fill="none"
                    stroke={color}
                    strokeWidth={2}
                    strokeLinejoin="round"
                  />
                )}
                {series.values.map((value, index) =>
                  value === null ? (
                    <line
                      key={index}
                      x1={x(index) - 2}
                      x2={x(index) + 2}
                      y1={y(0)}
                      y2={y(0)}
                      stroke="var(--fg-muted)"
                      strokeDasharray="1 2"
                    />
                  ) : chart.style === 'bar' ? (
                    <rect
                      key={index}
                      x={
                        LEFT +
                        step * index +
                        step * 0.15 +
                        (seriesIndex * step * 0.7) / chart.series.length
                      }
                      y={Math.min(y(0), y(value))}
                      width={Math.max(1, (step * 0.7) / chart.series.length - 1)}
                      height={Math.max(value === 0 ? 1 : 0, Math.abs(y(value) - y(0)))}
                      fill={color}
                      opacity={index === active ? 1 : 0.75}
                    />
                  ) : (
                    <circle
                      key={index}
                      cx={x(index)}
                      cy={y(value)}
                      r={index === active ? 3.5 : 2}
                      fill={color}
                    />
                  ),
                )}
              </g>
            );
          })}
        </svg>
      ) : (
        <p className="chat-chart-empty">
          No reported values in this chart. Missing data is not zero.
        </p>
      )}
      <label className="chat-point-picker" htmlFor={`${id}-point`}>
        Inspect data point
        <select
          id={`${id}-point`}
          aria-label={`Data point in ${chart.title}`}
          value={String(active)}
          onChange={(event) => setSelected(Number(event.target.value))}
        >
          {chart.labels.map((label, index) => (
            <option key={label} value={index}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <dl className="chat-chart-values" aria-live="polite">
        {chart.series.map((series, index) => (
          <div key={series.name}>
            <dt>
              <span aria-hidden="true" style={{ background: COLORS[index] }} />
              {series.name}
            </dt>
            <dd>{formatChatValue(series.values[active] ?? null, chart.format)}</dd>
          </div>
        ))}
      </dl>
      <p className="chat-source">
        {chart.source}
        {chart.format.kind === 'money' ? ` · ${chart.format.currency}` : ''}
      </p>
      <details className="chat-details">
        <summary>View chart data</summary>
        <div className="chat-table-scroll">
          <table className="chat-table">
            <caption className="sr-only">{chart.title} data</caption>
            <thead>
              <tr>
                <th scope="col">Period</th>
                {chart.series.map((series) => (
                  <th key={series.name} scope="col">
                    {series.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {chart.labels.map((label, index) => (
                <tr key={label}>
                  <th scope="row">{label}</th>
                  {chart.series.map((series) => (
                    <td key={series.name}>
                      {formatChatValue(series.values[index] ?? null, chart.format)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
