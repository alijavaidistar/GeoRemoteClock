import { useEffect } from 'react';

export default function Modal({ title, onClose, busy, children }) {
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose, busy]);

  return (
    <div className="modal-overlay">
      <div className="modal" role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-titlebar">
          <div className="titlebar-left">
            <img src="/logo-mark.png" alt="" />
            <span className="titlebar-text">{title}</span>
          </div>
          <button className="modal-close" type="button" aria-label="Close" disabled={busy} onClick={onClose}>
            ✕
          </button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}

export function Result({ kind = 'success', title, children }) {
  return (
    <div className={`result ${kind}`} role="status">
      <div className="result-icon">{kind === 'success' ? '✓' : '✕'}</div>
      <div className="result-title">{title}</div>
      <div className="result-detail">{children}</div>
    </div>
  );
}
