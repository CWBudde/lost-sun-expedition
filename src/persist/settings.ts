import { loadJson, saveJson } from './storage';

export interface Settings {
  volume: number;
  musicVolume: number;
  quality: 'auto' | 'high' | 'low';
  camera: 'fixed' | 'follow';
}

const DEFAULTS: Settings = { volume: 0.8, musicVolume: 0.6, quality: 'auto', camera: 'follow' };

export function loadSettings(): Settings {
  return { ...DEFAULTS, ...loadJson<Partial<Settings>>('settings', {}) };
}

export function saveSettings(s: Settings): void {
  saveJson('settings', s);
}
