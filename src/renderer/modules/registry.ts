import type { NavModuleDescriptor, OverviewWidgetDescriptor } from './types';

/** Ordered core navigation routes. Future features register here without editing App shell logic. */
export const CORE_NAV_MODULES: readonly NavModuleDescriptor[] = [
  { id: 'overview', label: 'Home', order: 1 },
  { id: 'library', label: 'Library', order: 2, shortcutHint: 'Ctrl+K' },
  { id: 'stats', label: 'Stats', order: 3 },
  { id: 'sessions', label: 'Sessions', order: 4 },
  { id: 'settings', label: 'Settings', order: 5 },
];

/** Minimal registry allowing feature modules to plug into navigation and Overview slots. */
export class RendererModuleRegistry {
  private readonly navItems = new Map<string, NavModuleDescriptor>();
  private readonly overviewWidgets = new Map<string, OverviewWidgetDescriptor>();

  constructor(initialNav: readonly NavModuleDescriptor[] = CORE_NAV_MODULES) {
    for (const item of initialNav) {
      this.navItems.set(item.id, item);
    }
  }

  registerNav(item: NavModuleDescriptor): void {
    this.navItems.set(item.id, item);
  }

  getNavItems(): NavModuleDescriptor[] {
    return [...this.navItems.values()].sort((a, b) => a.order - b.order);
  }

  registerOverviewWidget(widget: OverviewWidgetDescriptor): void {
    this.overviewWidgets.set(widget.id, widget);
  }

  getOverviewWidgets(): OverviewWidgetDescriptor[] {
    return [...this.overviewWidgets.values()].sort((a, b) => a.order - b.order);
  }
}
