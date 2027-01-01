import type { ReactNode } from 'react';

export type NavRouteId = 'overview' | 'library' | 'stats' | 'sessions' | 'settings';

/** Declarative descriptor for sidebar navigation routes (scalable extension point). */
export interface NavModuleDescriptor {
  id: NavRouteId;
  label: string;
  order: number;
  shortcutHint?: string;
}

/** Declarative descriptor for pluggable Overview dashboard widgets. */
export interface OverviewWidgetDescriptor {
  id: string;
  order: number;
  render: () => ReactNode;
}
