// Entry point. The game shell is wired up in milestone M2.
declare global {
  interface Window {
    __pinball?: { ready: boolean };
  }
}

const root = document.getElementById('app');
if (!root) throw new Error('missing #app');
window.__pinball = { ready: true };

export {};
