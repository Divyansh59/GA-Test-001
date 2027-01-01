interface EmptyStateProps {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  actionTestId?: string;
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
  actionTestId,
}: EmptyStateProps) {
  return (
    <div className="empty-state">
      <p className="empty-state-title">{title}</p>
      <p className="empty-state-desc">{description}</p>
      {actionLabel && onAction ? (
        <button
          type="button"
          className="btn btn-primary"
          data-testid={actionTestId}
          onClick={onAction}
        >
          {actionLabel}
        </button>
      ) : null}
    </div>
  );
}
