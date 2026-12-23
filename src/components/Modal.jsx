import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

export default function Modal({ title, onClose, busy, children }) {
  const box = useRef(null);

  useEffect(() => {
    const before = document.activeElement;
    box.current?.focus();
    return () => before?.focus?.();
  }, []);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose, busy]);

  return createPortal(
    <div className="modal-overlay">
      <div className="modal" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={box}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="modal-close" type="button" aria-label="Close" disabled={busy} onClick={onClose}>
            ✕
          </button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>,
    document.body
  );
}

export function Result({ kind = 'success', children }) {
  return (
    <div className={`result ${kind}`} role="status">
      <span className="result-icon" aria-hidden="true">
        {kind === 'success' ? '✓' : '!'}
      </span>
      <div>{children}</div>
    </div>
  );
}
