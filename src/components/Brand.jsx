export function Swoosh() {
  return (
    <svg className="swoosh" viewBox="0 0 245 208" aria-hidden="true">
      <path d="M203 2C100 45-25 150 4 192c26 33 176-32 241-139C185 135 60 190 32 165 5 140 110 50 203 2Z" />
      <path d="M174 35C120 40 45 110 62 152c16 28 98-22 125-90-32 58-92 93-107 73-14-20 35-80 94-100Z" />
      <path d="M153 61c-33 4-78 44-71 65 10 19 63-16 85-44-27 28-59 43-67 32-8-14 20-42 53-53Z" />
    </svg>
  );
}

export function Wordmark({ light }) {
  return (
    <div className={`wordmark ${light ? 'light' : ''}`}>
      {light ? <span className="logo-white" aria-hidden="true" /> : <img src="/logo-mark.png" alt="" />}
      <span>Geometris Clock</span>
    </div>
  );
}

export function Splash() {
  return (
    <div className="splash" role="status" aria-label="Loading">
      <img src="/logo-mark.png" alt="" />
    </div>
  );
}

export function Legal() {
  return (
    <p className="legal">
      © 2026 Geometris LP. Made by Ali Javaid. Version {__APP_VERSION__}
    </p>
  );
}
