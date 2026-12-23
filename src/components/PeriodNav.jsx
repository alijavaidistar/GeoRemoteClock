import { niceDate } from '../lib/time.js';

export default function PeriodNav({ range, mode, offset, maxOffset = 0, onChange, children }) {
  return (
    <div className="controls">
      <div className="period-nav">
        <button className="btn" type="button" aria-label="Earlier" onClick={() => onChange(mode, offset - 1)}>
          ‹
        </button>
        <div className="period-label">{`${niceDate(range.start)} - ${niceDate(range.end, true)}`}</div>
        <button
          className="btn"
          type="button"
          aria-label="Later"
          disabled={offset >= maxOffset}
          onClick={() => onChange(mode, offset + 1)}
        >
          ›
        </button>
      </div>
      <div className="btn-group">
        <div className="segmented" role="group" aria-label="Show hours by">
          <button type="button" aria-pressed={mode === 'period'} onClick={() => onChange('period', 0)}>
            Pay period
          </button>
          <button type="button" aria-pressed={mode === 'week'} onClick={() => onChange('week', 0)}>
            Week
          </button>
        </div>
        {children}
        <button className="btn" type="button" onClick={() => window.print()}>
          Print
        </button>
      </div>
    </div>
  );
}
