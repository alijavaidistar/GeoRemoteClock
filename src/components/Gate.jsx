import { OFFICE_TZ } from '../config.js';
import { DAY, deviceZone, formatIn, offsetMin, zoneWorks } from '../lib/time.js';
import { useNow } from '../useNow.js';
import { Legal, Swoosh, Wordmark } from './Brand.jsx';

const CLOCK = { hour: 'numeric', minute: '2-digit', hour12: true };

function OfficeClock() {
  const now = useNow();
  const device = deviceZone();
  const away = zoneWorks(device) && offsetMin(now, device) !== offsetMin(now, OFFICE_TZ);
  const [time, half] = formatIn(now, OFFICE_TZ, CLOCK).split(/\s/);
  return (
    <div className="gate-clock">
      <p className="gate-time">
        {time}
        <small>{half}</small>
      </p>
      <p className="gate-date">{formatIn(now, OFFICE_TZ, DAY)}</p>
      <p className="gate-zone">
        Houston time{away && `. It is ${formatIn(now, device, CLOCK)} where you are.`}
      </p>
    </div>
  );
}

export default function Gate({ children }) {
  return (
    <div className="gate">
      <aside className="gate-brand">
        <Swoosh />
        <Wordmark light />
        <OfficeClock />
      </aside>
      <main className="gate-main">
        <div className="gate-body">{children}</div>
        <Legal />
      </main>
    </div>
  );
}
