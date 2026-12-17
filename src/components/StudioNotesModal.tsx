import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';

interface StudioNotesModalProps {
  userId: string;
  open: boolean;
  onClose: () => void;
}

export const StudioNotesModal: React.FC<StudioNotesModalProps> = ({
  userId,
  open,
  onClose,
}) => {
  const storageKey = `odinmeet_notes_${userId}`;
  const [notesText, setNotesText] = useState<string>(() => {
    try {
      return window.localStorage.getItem(storageKey) || '';
    } catch {
      return '';
    }
  });

  useEffect(() => {
    if (!open) return;
    try {
      setNotesText(window.localStorage.getItem(storageKey) || '');
    } catch {
      setNotesText('');
    }
  }, [open, storageKey]);

  if (!open) return null;

  return (
    <div
      className="km-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Workspace scratchpad notes"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="km-modal-card km-popover">
        <div className="km-modal-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span
              className="material-symbols-outlined"
              style={{ fontSize: 20, color: 'var(--odin-yellow)' }}
              aria-hidden="true"
            >
              edit_note
            </span>
            <h3
              style={{
                margin: 0,
                fontFamily: 'Outfit, sans-serif',
                fontSize: 16,
                fontWeight: 600,
              }}
            >
              Studio Scratchpad Notes
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close notes"
            className="km-icon-btn-sm"
          >
            <X size={15} />
          </button>
        </div>

        <textarea
          value={notesText}
          onChange={(e) => {
            const val = e.target.value;
            setNotesText(val);
            try {
              window.localStorage.setItem(storageKey, val);
            } catch {
              // ignore storage quota errors
            }
          }}
          rows={8}
          placeholder="Jot down meeting takeaways, room codes, or action items (auto-saved locally)..."
          className="km-input"
          style={{
            width: '100%',
            borderRadius: 12,
            padding: 12,
            fontSize: 13.5,
            lineHeight: 1.5,
            resize: 'vertical',
          }}
        />

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            fontSize: 12,
          }}
          className="km-muted"
        >
          <span>Auto-saved to your browser workspace</span>
          <button type="button" onClick={onClose} className="km-pill-primary">
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
