import type { EventBus } from '../events';

/** Context exposed to core plugins (goals, streaks, achievements, Discord RPC, etc.). */
export interface PluginContext {
  events: EventBus;
}

/** Contract implemented by optional Playlog core feature plugins. */
export interface PlaylogPlugin {
  readonly id: string;
  readonly name: string;
  readonly version: string;
  setup(context: PluginContext): void;
  teardown?(): void;
}

/** Registry managing lifecycle of core Playlog plugins without bloating the engine. */
export class PluginRegistry {
  private readonly plugins = new Map<string, PlaylogPlugin>();

  constructor(private readonly context: PluginContext) {}

  register(plugin: PlaylogPlugin): void {
    if (this.plugins.has(plugin.id)) {
      throw new Error(`Plugin with id "${plugin.id}" is already registered`);
    }
    plugin.setup(this.context);
    this.plugins.set(plugin.id, plugin);
  }

  unregister(pluginId: string): boolean {
    const plugin = this.plugins.get(pluginId);
    if (!plugin) {
      return false;
    }
    plugin.teardown?.();
    return this.plugins.delete(pluginId);
  }

  list(): readonly PlaylogPlugin[] {
    return [...this.plugins.values()];
  }

  disposeAll(): void {
    for (const plugin of [...this.plugins.values()]) {
      plugin.teardown?.();
    }
    this.plugins.clear();
  }
}
