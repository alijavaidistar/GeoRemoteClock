import { niceDate } from '../lib/time.js';

export default function PeriodNav({ range, mode, offset, maxOffset = 0, onChange, children }) {
  return (
    <div className="controls">
      <div className="period-nav">
        <button type="button" onClick={() => onChange(mode, offset - 1)}>
          ◀ Prev
        </button>
        <div className="period-label">{`${niceDate(range.start)} - ${niceDate(range.end, true)}`}</div>
        <button type="button" disabled={offset >= maxOffset} onClick={() => onChange(mode, offset + 1)}>
          Next ▶
        </button>
      </div>
      <div className="controls-right">
        <button className={`mode-btn ${mode === 'period' ? 'active' : ''}`} type="button" onClick={() => onChange('period', 0)}>
          Pay Period
        </button>
        <button className={`mode-btn ${mode === 'week' ? 'active' : ''}`} type="button" onClick={() => onChange('week', 0)}>
          Weekly
        </button>
        {children}
        <button className="print-btn" type="button" onClick={() => window.print()}>
          Print
        </button>
      </div>
    </div>
  );
}
