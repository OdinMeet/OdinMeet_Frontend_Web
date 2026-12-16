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
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Workspace scratchpad notes"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="km-popover w-full max-w-lg rounded-2xl p-5 shadow-2xl flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span
              className="material-symbols-outlined text-[20px]"
              style={{ color: 'var(--odin-yellow)' }}
              aria-hidden="true"
            >
              edit_note
            </span>
            <h3 className="font-headline text-[16px] font-semibold m-0">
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
          className="km-input w-full rounded-xl p-3 text-[13.5px] leading-relaxed resize-y"
        />

        <div className="flex items-center justify-between text-[12px] km-muted">
          <span>Auto-saved to your browser workspace</span>
          <button
            type="button"
            onClick={onClose}
            className="km-pill-primary"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
