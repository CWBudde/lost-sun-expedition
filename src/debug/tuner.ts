import type { MaterialId } from '../core/ids';
import type { PhysicsParams, SurfaceParams } from '../core/types';

type NumKey = {
  [K in keyof PhysicsParams]: PhysicsParams[K] extends number ? K : never;
}[keyof PhysicsParams];

interface Slider {
  get(): number;
  set(v: number): void;
  initial: number;
  input: HTMLInputElement;
  readout: HTMLSpanElement;
}

function fmt(v: number): string {
  return Math.abs(v) >= 100 ? v.toFixed(0) : Number(v.toPrecision(4)).toString();
}

/**
 * Live physics tuner. Sliders write straight into `params`, which the physics world reads every
 * step, so changes take effect immediately.
 */
export function createTuner(
  container: HTMLElement,
  params: PhysicsParams,
  onChange?: () => void,
): { dispose(): void } {
  const initial: PhysicsParams = structuredClone(params);
  const sliders: Slider[] = [];

  const panel = document.createElement('div');
  panel.style.cssText =
    'position:absolute;top:8px;right:8px;z-index:20;font:11px monospace;color:#e8e8e8;' +
    'background:rgba(12,14,20,0.85);border:1px solid #333;border-radius:4px;max-height:calc(100% - 16px);' +
    'overflow:auto;width:300px;';
  const header = document.createElement('button');
  header.type = 'button';
  header.textContent = '▾ physics tuner';
  header.style.cssText =
    'display:block;width:100%;text-align:left;background:none;border:none;color:inherit;font:inherit;' +
    'padding:6px 8px;cursor:pointer;';
  const body = document.createElement('div');
  body.style.cssText = 'padding:0 8px 8px;';
  panel.append(header, body);

  let collapsed = false;
  header.addEventListener('click', () => {
    collapsed = !collapsed;
    body.style.display = collapsed ? 'none' : '';
    header.textContent = `${collapsed ? '▸' : '▾'} physics tuner`;
  });

  function addSlider(label: string, init: number, get: () => number, set: (v: number) => void): void {
    const row = document.createElement('label');
    row.style.cssText = 'display:grid;grid-template-columns:130px 1fr 52px;gap:4px;align-items:center;';
    const name = document.createElement('span');
    name.textContent = label;
    name.title = label;
    name.style.cssText = 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap;';
    const input = document.createElement('input');
    input.type = 'range';
    // A zero default would give an empty range; fall back to 0..1.
    const max = init > 0 ? 3 * init : 1;
    input.min = '0';
    input.max = String(max);
    input.step = String(init > 0 ? init / 100 : 0.01);
    input.value = String(get());
    const readout = document.createElement('span');
    readout.textContent = fmt(get());
    readout.style.textAlign = 'right';
    input.addEventListener('input', () => {
      const v = Number(input.value);
      set(v);
      readout.textContent = fmt(v);
      onChange?.();
    });
    row.append(name, input, readout);
    body.appendChild(row);
    sliders.push({ get, set, initial: init, input, readout });
  }

  const numKeys = (Object.keys(params) as (keyof PhysicsParams)[]).filter(
    (k): k is NumKey => typeof params[k] === 'number',
  );
  for (const k of numKeys) {
    addSlider(
      k,
      initial[k],
      () => params[k],
      (v) => {
        params[k] = v;
      },
    );
  }

  const materials = Object.keys(params.surfaces) as MaterialId[];
  for (const m of materials) {
    for (const f of ['restitution', 'friction'] as const satisfies readonly (keyof SurfaceParams)[]) {
      addSlider(
        `${m}.${f}`,
        initial.surfaces[m][f],
        () => params.surfaces[m][f],
        (v) => {
          params.surfaces[m][f] = v;
        },
      );
    }
  }

  const buttons = document.createElement('div');
  buttons.style.cssText = 'display:flex;gap:6px;margin-top:8px;';
  const btnCss =
    'flex:1;background:#2a2f3a;color:inherit;border:1px solid #444;border-radius:3px;font:inherit;padding:3px;cursor:pointer;';
  const reset = document.createElement('button');
  reset.type = 'button';
  reset.textContent = 'reset';
  reset.style.cssText = btnCss;
  const copy = document.createElement('button');
  copy.type = 'button';
  copy.textContent = 'copy JSON';
  copy.style.cssText = btnCss;
  buttons.append(reset, copy);
  const out = document.createElement('textarea');
  out.readOnly = true;
  out.rows = 6;
  out.style.cssText =
    'display:none;width:100%;box-sizing:border-box;margin-top:6px;background:#111;color:#cfc;font:10px monospace;';
  body.append(buttons, out);

  reset.addEventListener('click', () => {
    for (const s of sliders) {
      s.set(s.initial);
      s.input.value = String(s.initial);
      s.readout.textContent = fmt(s.initial);
    }
    onChange?.();
  });

  copy.addEventListener('click', () => {
    const json = JSON.stringify(params, null, 2);
    out.value = json;
    out.style.display = '';
    out.select();
    // Clipboard may be denied (insecure context, no permission); the textarea is the fallback.
    navigator.clipboard?.writeText(json).catch(() => undefined);
  });

  container.appendChild(panel);
  return {
    dispose(): void {
      panel.remove();
    },
  };
}
