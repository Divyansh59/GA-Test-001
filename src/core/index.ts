export { EventBus } from './events';
export type { PlayShelfEventHandler, PlayShelfEventMap, PlayShelfEventName } from './events';
export { matchForegroundGame, normalizePath } from './matching';
export { PluginRegistry } from './plugins/plugin-registry';
export type { PlayShelfPlugin, PluginContext } from './plugins/plugin-registry';
export {
  addActiveTimeToBuckets,
  computePlaytimeSummary,
  formatDateKey,
  getLocalUtcOffsetMinutes,
} from './time-buckets';
export type { PlaytimeSummary } from './time-buckets';
export {
  DEFAULT_CHECKPOINT_INTERVAL_MS,
  DEFAULT_SETTINGS,
  recoverUnclosedSessions,
  TrackerEngine,
} from './tracker-engine';
export type { TrackerEngineOptions, TrackerStatus } from './tracker-engine';
