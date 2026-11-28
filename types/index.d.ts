// One image placed in the conversation: which file, and its size in pixels.
export type Shown = { id: string; path: string; width: number; height: number }

declare module 'claude-code' {
  interface PluginState {
    'show-image': { shown: Shaped<Shown[]> }
  }
}
