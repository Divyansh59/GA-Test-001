/// <reference types="vite/client" />
import type { PlayShelfApi } from '../shared/ipc-contracts';

declare global {
  interface Window {
    playshelfApi?: PlayShelfApi;
  }
}

export {};
