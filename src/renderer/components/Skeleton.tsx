/** Shimmer skeleton loader mirroring the Overview bento grid layout. */
export function OverviewSkeleton() {
  return (
    <div className="skeleton-grid" data-testid="overview-skeleton" aria-busy="true" aria-label="Loading overview">
      <div className="bento-top">
        <div className="skeleton-card skeleton-hero">
          <div className="skeleton-hero-row">
            <div className="skeleton-block skeleton-cover" />
            <div className="skeleton-stack">
              <div className="skeleton-block skeleton-pill" />
              <div className="skeleton-block skeleton-heading" />
              <div className="skeleton-block skeleton-line" />
            </div>
          </div>
          <div className="skeleton-block skeleton-footer" />
        </div>
        <div className="bento-kpis">
          <div className="skeleton-block skeleton-kpi" />
          <div className="skeleton-block skeleton-kpi" />
          <div className="skeleton-block skeleton-kpi" />
        </div>
      </div>
      <div className="bento-bottom">
        <div className="skeleton-block skeleton-panel" />
        <div className="skeleton-block skeleton-panel" />
      </div>
    </div>
  );
}
