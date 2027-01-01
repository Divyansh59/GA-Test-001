/// <reference types="vite/client" />
import type { PlaylogApi } from '../shared/ipc-contracts';

declare global {
  interface Window {
    playlogApi?: PlaylogApi;
  }
}

export {};
