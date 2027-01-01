import { useEffect, useRef } from 'react';

interface ConfirmDangerDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * HUMAN-ONLY ZONE: Confirmation dialog guarding all irreversible/destructive data actions (AC-13).
 * Focuses the safe Cancel button on open and closes cleanly on Escape.
 */
export function ConfirmDangerDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel = 'Cancel',
  onConfirm,
  onCancel,
}: ConfirmDangerDialogProps) {
  const cancelRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) {
      return;
    }
    cancelRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onCancel]);

  if (!open) {
    return null;
  }

  return (
    <div
      className="modal-backdrop"
      data-testid="confirm-danger-dialog"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="confirm-danger-title"
      aria-describedby="confirm-danger-desc"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onCancel();
        }
      }}
    >
      <div className="modal-panel surface">
        <h2 id="confirm-danger-title" className="modal-title">
          {title}
        </h2>
        <p id="confirm-danger-desc" className="modal-desc">
          {description}
        </p>
        <div className="modal-actions">
          <button
            ref={cancelRef}
            type="button"
            data-testid="confirm-danger-cancel"
            className="btn btn-secondary"
            onClick={onCancel}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            data-testid="confirm-danger-confirm"
            className="btn btn-danger"
            onClick={onConfirm}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
