import {
  AdditiveBlending,
  CanvasTexture,
  Color,
  DataTexture,
  DoubleSide,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PointsMaterial,
  RepeatWrapping,
  RGBAFormat,
  SpriteMaterial,
  SRGBColorSpace,
  type Texture,
  TextureLoader,
} from 'three';

/**
 * Textures that need a DOM (canvas or image loading). Kept behind an interface so the mesh
 * builders run in Node, where `createMaterials(null)` leaves the maps empty.
 */
export interface TextureProvider {
  /** Procedural wood grain, repeating. */
  wood(): Texture;
  /** Temple flagstones, repeating; one repeat is ROOM_FLOOR_UV mm square. */
  floor(): StoneMaps;
  /** Coursed sandstone with one frieze row; one repeat is ROOM_WALL_UV mm square, v = 0 at the floor. */
  wall(): StoneMaps;
  /** Placeholder playfield art; v = 0 at the player end. */
  playfield(tableName: string, width: number, height: number): Texture;
  /** Load an optional art file; calls `onLoad` only when it exists and decodes. */
  load(path: string, onLoad: (t: Texture) => void): void;
}

/** Albedo plus relief derived from it, so torchlight grazing the stone picks out joints and wear. */
export interface StoneMaps {
  map: Texture;
  normalMap: Texture;
  roughnessMap: Texture;
}

export interface Materials {
  ball: MeshStandardMaterial;
  steel: MeshStandardMaterial;
  chrome: MeshStandardMaterial;
  /** Lacquered: the clear coat is switched on by `setMaterialQuality`. */
  wood: MeshPhysicalMaterial;
  rubber: MeshStandardMaterial;
  rubberWhite: MeshStandardMaterial;
  blackPlastic: MeshStandardMaterial;
  /** Dark ink ring printed around each insert. */
  insertRing: MeshStandardMaterial;
  whitePlastic: MeshStandardMaterial;
  plastic: MeshStandardMaterial;
  rampPlastic: MeshStandardMaterial;
  /** Clear-coated like a real playfield on high (see `setMaterialQuality`). */
  playfield: MeshPhysicalMaterial;
  /** Adds only its reflections (additive, black base), so it never greys the art. */
  glass: MeshStandardMaterial;
  cabinet: MeshPhysicalMaterial;
  /** Brushed steel lockdown bar. */
  lockdown: MeshStandardMaterial;
  apron: MeshStandardMaterial;
  backglass: MeshStandardMaterial;
  /** Decals: hidden (`visible = false`) until their art has loaded, so missing files leave plain wood. */
  logo: MeshBasicMaterial;
  cabinetSide: MeshStandardMaterial;
  cabinetFront: MeshStandardMaterial;
  apronArt: MeshStandardMaterial;
  hole: MeshBasicMaterial;
  blob: MeshBasicMaterial;
  /** Room around the machine: dark, vertex-shaded so it falls off into the dark away from the machine. */
  roomFloor: MeshStandardMaterial;
  roomWall: MeshStandardMaterial;
  iron: MeshStandardMaterial;
  /** Additive fire glow for the braziers; `color` is set per sprite. */
  flame: SpriteMaterial;
  /** Sparks rising from the braziers; brightness comes from the per-point colour (additive). */
  ember: PointsMaterial;
  glow: DataTexture;
  /**
   * Calls `onLoad` with the bumper cap art once it has loaded (right away if it already has).
   * Never calls back without a texture provider or when the file is missing.
   */
  bumperCap(onLoad: (t: Texture) => void): void;
  all(): Array<MeshStandardMaterial | MeshBasicMaterial | SpriteMaterial | PointsMaterial>;
  /** Every texture owned by the materials, including art that no material in `all()` references. */
  textures(): Texture[];
}

/** Radial falloff as an RGBA texture; built from data so it works without a DOM. */
export function radialTexture(size: number, power: number): DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const dx = ((i + 0.5) / size) * 2 - 1;
      const dy = ((j + 0.5) / size) * 2 - 1;
      const r = Math.min(1, Math.sqrt(dx * dx + dy * dy));
      const a = (1 - r) ** power;
      const k = (j * size + i) * 4;
      data[k] = 255;
      data[k + 1] = 255;
      data[k + 2] = 255;
      data[k + 3] = Math.round(a * 255);
    }
  }
  const t = new DataTexture(data, size, size, RGBAFormat);
  t.needsUpdate = true;
  return t;
}

function std(color: number, roughness: number, metalness: number): MeshStandardMaterial {
  return new MeshStandardMaterial({ color, roughness, metalness });
}

function lacquered(color: number, roughness: number): MeshPhysicalMaterial {
  return new MeshPhysicalMaterial({ color, roughness, metalness: 0, clearcoat: 0, clearcoatRoughness: 0.2 });
}

/** Name the native bridge looks for: the glass is drawn additively here but is a clear pane there. */
export const GLASS_NAME = 'playfieldGlass';

/**
 * Clear coats only on high: a clear coat is a second specular layer per pixel, and three.js compiles it
 * out of the shader while `clearcoat` is 0.
 */
export function setMaterialQuality(m: Materials, high: boolean): void {
  m.playfield.clearcoat = high ? 0.6 : 0;
  m.wood.clearcoat = high ? 0.35 : 0;
  m.cabinet.clearcoat = high ? 0.35 : 0;
  // With real shadows the blob only adds the dark contact spot under the ball.
  m.blob.opacity = high ? 0.5 : 0.8;
}

function decal(roughness: number): MeshStandardMaterial {
  const mat = new MeshStandardMaterial({ color: 0xffffff, roughness, metalness: 0 });
  mat.visible = false;
  return mat;
}

/** Repeat length of the floor texture in mm. */
export const ROOM_FLOOR_UV = 1400;
/** Repeat length of the wall texture in mm; its frieze row sits at 0.55 of it above the floor. */
export const ROOM_WALL_UV = 1600;

function room(color: number, roughness: number): MeshStandardMaterial {
  const mat = new MeshStandardMaterial({ color, roughness, metalness: 0, vertexColors: true });
  // The environment map is a bright studio; at full strength it would lift the whole room evenly.
  mat.envMapIntensity = 0.15;
  return mat;
}

function stoneMaps(mat: MeshStandardMaterial, maps: StoneMaps, color: number, relief: number): void {
  mat.map = maps.map;
  mat.normalMap = maps.normalMap;
  mat.normalScale.set(relief, relief);
  mat.roughnessMap = maps.roughnessMap;
  // The roughness map carries the full range; the factor would only scale it.
  mat.roughness = 1;
  mat.color.set(color);
}

/** Brightness of the backlit backglass: a visible glow that stays below the bloom threshold. */
const BACKGLASS_GLOW = 0.55;

export function createMaterials(
  table: { name: string; width: number; height: number },
  tex: TextureProvider | null,
): Materials {
  const plastic = new MeshStandardMaterial({
    color: 0xff7a2a,
    roughness: 0.25,
    metalness: 0,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    side: DoubleSide,
  });
  const rampPlastic = plastic.clone();
  rampPlastic.color.set(0x9fd8ff);
  rampPlastic.opacity = 0.45;
  const glow = radialTexture(64, 2);
  let capArt: Texture | null = null;
  const capWaiting: Array<(t: Texture) => void> = [];
  const m: Materials = {
    ball: std(0xffffff, 0.08, 1),
    steel: std(0xc8ccd2, 0.3, 1),
    chrome: std(0xffffff, 0.12, 1),
    wood: lacquered(0xb07a46, 0.6),
    // Rubber has a faint sheen; fully matte reads as painted foam.
    rubber: std(0x7a1212, 0.55, 0),
    rubberWhite: std(0xf0efe8, 0.6, 0),
    blackPlastic: std(0x141418, 0.4, 0),
    insertRing: Object.assign(std(0x1c120a, 0.6, 0), { polygonOffset: true, polygonOffsetFactor: -2 }),
    whitePlastic: std(0xdedbd2, 0.35, 0),
    plastic,
    rampPlastic,
    playfield: new MeshPhysicalMaterial({
      color: 0xe8d6aa,
      roughness: 0.42,
      metalness: 0,
      clearcoat: 0,
      clearcoatRoughness: 0.08,
    }),
    glass: new MeshStandardMaterial({
      name: GLASS_NAME,
      // Black and additive: the pane adds only its reflections (strong at grazing angles), never a grey veil.
      color: 0x000000,
      roughness: 0.03,
      metalness: 0,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      envMapIntensity: 0.5,
    }),
    cabinet: lacquered(0x2a1b12, 0.55),
    lockdown: std(0xb4b8be, 0.28, 1),
    apron: std(0x1c2230, 0.45, 0.1),
    backglass: new MeshStandardMaterial({
      color: 0x0d1f4a,
      emissive: new Color(0x1a3a8a),
      emissiveIntensity: 0.6,
      roughness: 0.3,
    }),
    logo: new MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, visible: false }),
    cabinetSide: decal(0.5),
    cabinetFront: decal(0.5),
    apronArt: decal(0.45),
    hole: new MeshBasicMaterial({ color: 0x050403, polygonOffset: true, polygonOffsetFactor: -2 }),
    blob: new MeshBasicMaterial({
      color: 0x000000,
      map: glow,
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
    }),
    roomFloor: room(0x4a3826, 0.85),
    roomWall: room(0x5a4630, 0.9),
    iron: std(0x2a2622, 0.55, 0.7),
    flame: new SpriteMaterial({
      map: glow,
      color: 0xffffff,
      blending: AdditiveBlending,
      transparent: true,
      depthWrite: false,
    }),
    ember: new PointsMaterial({
      map: glow,
      size: 22,
      sizeAttenuation: true,
      vertexColors: true,
      blending: AdditiveBlending,
      transparent: true,
      depthWrite: false,
    }),
    glow,
    bumperCap(onLoad) {
      if (capArt) onLoad(capArt);
      else capWaiting.push(onLoad);
    },
    textures() {
      const out = new Set<Texture>([glow]);
      if (capArt) out.add(capArt);
      for (const mat of m.all()) {
        if (mat.map) out.add(mat.map);
        if (mat instanceof MeshStandardMaterial) {
          for (const t of [mat.emissiveMap, mat.normalMap, mat.roughnessMap]) if (t) out.add(t);
        }
      }
      return [...out];
    },
    all() {
      return [
        m.ball,
        m.steel,
        m.chrome,
        m.wood,
        m.rubber,
        m.rubberWhite,
        m.blackPlastic,
        m.insertRing,
        m.whitePlastic,
        m.plastic,
        m.rampPlastic,
        m.playfield,
        m.glass,
        m.cabinet,
        m.lockdown,
        m.apron,
        m.backglass,
        m.logo,
        m.cabinetSide,
        m.cabinetFront,
        m.apronArt,
        m.hole,
        m.blob,
        m.roomFloor,
        m.roomWall,
        m.iron,
        m.flame,
        m.ember,
      ];
    },
  };
  if (tex) {
    const wood = tex.wood();
    m.wood.map = wood;
    m.wood.color.set(0xc79a74);
    m.cabinet.map = wood;
    m.cabinet.color.set(0x6a4a34);
    stoneMaps(m.roomFloor, tex.floor(), 0x5a4a3a, 1.2);
    stoneMaps(m.roomWall, tex.wall(), 0x5e5040, 1);
    m.playfield.map = tex.playfield(table.name, table.width, table.height);
    m.playfield.color.set(0xffffff);
    tex.load('tex/playfield_albedo.webp', (t) => {
      const pf = m.playfield;
      pf.map = t;
      pf.color.set(0xffffff);
      // The art itself stays matte and the clear coat on top carries the gloss. Both reflect the dim room
      // (see `reflectRoom`), so the coat shows torches and the overhead light, not a grey sheen.
      pf.roughness = 0.8;
      pf.envMapIntensity = 0.6;
      pf.needsUpdate = true;
    });
    tex.load('tex/backglass.webp', (t) => {
      const bg = m.backglass;
      bg.map = t;
      bg.emissiveMap = t;
      // Mostly self-lit like a lamp-backed translight; the dim diffuse part keeps it from looking flat.
      bg.color.set(0x404040);
      bg.emissive.set(0xffffff);
      bg.emissiveIntensity = BACKGLASS_GLOW;
      bg.roughness = 0.35;
      bg.needsUpdate = true;
    });
    tex.load('tex/logo.webp', (t) => {
      m.logo.map = t;
      m.logo.visible = true;
      m.logo.needsUpdate = true;
    });
    const show = (mat: MeshStandardMaterial, path: string): void =>
      tex.load(path, (t) => {
        mat.map = t;
        mat.visible = true;
        mat.needsUpdate = true;
      });
    show(m.cabinetSide, 'tex/cabinet_side.webp');
    show(m.cabinetFront, 'tex/cabinet_front.webp');
    show(m.apronArt, 'tex/apron.webp');
    tex.load('tex/bumper_cap.webp', (t) => {
      capArt = t;
      for (const cb of capWaiting.splice(0)) cb(t);
    });
  }
  return m;
}

/** Small deterministic hash so the wood grain looks the same on every load. */
function hash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

function woodCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const g = c.getContext('2d');
  if (!g) return c;
  g.fillStyle = '#b07a46';
  g.fillRect(0, 0, c.width, c.height);
  // Grain runs along v (the long direction of the rails).
  for (let i = 0; i < 140; i++) {
    const x0 = hash(i) * c.width;
    const w = 0.6 + hash(i + 50) * 2.4;
    const dark = hash(i + 99) > 0.5;
    g.strokeStyle = dark ? `rgba(70,38,16,${0.15 + hash(i + 7) * 0.3})` : 'rgba(230,180,120,0.12)';
    g.lineWidth = w;
    g.beginPath();
    for (let y = 0; y <= c.height; y += 16) {
      const x = x0 + Math.sin(y * 0.012 + i) * 6 + Math.sin(y * 0.047 + i * 3) * 2;
      if (y === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.stroke();
  }
  return c;
}

/** Sandstone shade for stone `i`: a few nearby warm tones, some leaning to terracotta. */
function stoneTone(i: number, light: number): string {
  const k = 0.82 + hash(i) * 0.3;
  const warm = hash(i + 0.5) > 0.7 ? 1 : 0;
  const r = Math.round((196 + warm * 10) * k * light);
  const g = Math.round((150 - warm * 30) * k * light);
  const b = Math.round((96 - warm * 25) * k * light);
  return `rgb(${r},${g},${b})`;
}

/** Fill a stone with its tone, a lit top-left edge, a shaded bottom-right edge and some speckle. */
function stone(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, i: number): void {
  const joint = 3;
  g.fillStyle = stoneTone(i, 1);
  g.fillRect(x + joint, y + joint, w - 2 * joint, h - 2 * joint);
  g.fillStyle = 'rgba(255,235,200,0.12)';
  g.fillRect(x + joint, y + joint, w - 2 * joint, 3);
  g.fillRect(x + joint, y + joint, 3, h - 2 * joint);
  g.fillStyle = 'rgba(40,24,10,0.25)';
  g.fillRect(x + joint, y + h - joint - 4, w - 2 * joint, 4);
  g.fillRect(x + w - joint - 4, y + joint, 4, h - 2 * joint);
  for (let k = 0; k < (w * h) / 220; k++) {
    const sx = x + joint + hash(i * 97 + k) * (w - 2 * joint);
    const sy = y + joint + hash(i * 89 + k + 0.3) * (h - 2 * joint);
    g.fillStyle = hash(i + k * 1.7) > 0.5 ? 'rgba(60,36,16,0.18)' : 'rgba(255,230,190,0.1)';
    g.fillRect(sx, sy, 2, 2);
  }
}

/** Rows of stones from canvas row `y0`; each row wraps around the side edges, so the canvas tiles. */
function stoneRows(
  g: CanvasRenderingContext2D,
  size: number,
  y0: number,
  rows: readonly number[],
  seed: number,
): void {
  let y = y0;
  let i = seed;
  for (const h of rows) {
    const shift = hash(i * 3.1) * size;
    let x = 0;
    while (x < size) {
      let w = (0.18 + hash(i * 7.3) * 0.22) * size;
      // The last stone of a row takes up the rest, and never leaves a sliver behind it.
      if (size - x - w < size * 0.12) w = size - x;
      const sx = (x + shift) % size;
      stone(g, sx, y, w, h, i);
      if (sx + w > size) stone(g, sx - size, y, w, h, i);
      x += w;
      i++;
    }
    y += h;
  }
}

function floorCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const g = c.getContext('2d');
  if (!g) return c;
  g.fillStyle = '#2a1c10';
  g.fillRect(0, 0, c.width, c.height);
  stoneRows(g, c.width, 0, [150, 110, 140, 112], 11);
  return c;
}

/**
 * Coursed sandstone with one carved frieze row: a band of stepped frets between two
 * triangle-and-dot borders (Tamar-Ke ornament, see art/style.md).
 */
function wallCanvas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  const S = 512;
  c.width = S;
  c.height = S;
  const g = c.getContext('2d');
  if (!g) return c;
  g.fillStyle = '#2a1c10';
  g.fillRect(0, 0, S, S);
  // Canvas row 0 is the top of a repeat; the frieze centre sits 55 % up from the floor.
  const bandH = 84;
  const bandTop = Math.round(S * 0.45 - bandH / 2);
  const bandBottom = bandTop + bandH;
  stoneRows(g, S, 0, [bandTop / 2, bandTop / 2], 3);
  stoneRows(g, S, bandBottom, [(S - bandBottom) / 3, (S - bandBottom) / 3, (S - bandBottom) / 3], 41);

  g.fillStyle = stoneTone(200, 0.8);
  g.fillRect(0, bandTop, S, bandH);
  const unit = S / 8;
  const fretTop = bandTop + 20;
  const fretH = bandH - 40;
  // Raised parts are drawn twice: a dark offset copy as the carved shadow, then the lit face.
  const carve = (draw: (dx: number, dy: number) => void): void => {
    g.fillStyle = 'rgba(30,18,8,0.55)';
    draw(2, 2);
    g.fillStyle = stoneTone(201, 1.05);
    draw(0, 0);
  };
  carve((dx, dy) => {
    for (let k = 0; k < 8; k++) {
      const x = k * unit + dx;
      const y = fretTop + dy;
      const s = fretH / 4;
      // One stepped fret: a hook that climbs in steps and turns back over itself.
      g.fillRect(x + 4, y + fretH - s, unit - 8, s);
      g.fillRect(x + 4, y, s, fretH);
      g.fillRect(x + 4, y, unit * 0.6, s);
      g.fillRect(x + 4 + unit * 0.6 - s, y, s, fretH * 0.62);
      g.fillRect(x + unit * 0.38, y + fretH * 0.62 - s, unit * 0.6 - unit * 0.38 + 4, s);
      g.fillRect(x + unit - 4 - s, y + fretH * 0.5, s, fretH * 0.5);
    }
  });
  carve((dx, dy) => {
    for (const [y0, dir] of [
      [bandTop + 3, 1],
      [bandBottom - 3, -1],
    ] as const) {
      for (let k = 0; k < 16; k++) {
        const x = k * (S / 16) + dx;
        g.beginPath();
        g.moveTo(x + 2, y0 + dy);
        g.lineTo(x + S / 16 - 2, y0 + dy);
        g.lineTo(x + S / 32, y0 + dy + dir * 12);
        g.closePath();
        g.fill();
        g.fillRect(x + S / 32 - 1.5 + S / 32, y0 + dy + dir * 5 - 1.5, 3, 3);
      }
    }
  });
  return c;
}

function playfieldCanvas(name: string, width: number, height: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  const scale = 1024 / width;
  c.width = 1024;
  c.height = Math.round(height * scale);
  const g = c.getContext('2d');
  if (!g) return c;
  g.fillStyle = '#e8d6aa';
  g.fillRect(0, 0, c.width, c.height);
  const vignette = g.createRadialGradient(c.width / 2, c.height / 2, 0, c.width / 2, c.height / 2, c.height);
  vignette.addColorStop(0, 'rgba(255,250,230,0.25)');
  vignette.addColorStop(1, 'rgba(120,80,30,0.25)');
  g.fillStyle = vignette;
  g.fillRect(0, 0, c.width, c.height);
  g.strokeStyle = 'rgba(90,60,20,0.13)';
  g.lineWidth = 1.5;
  for (let x = 0; x <= width; x += 50) {
    g.beginPath();
    g.moveTo(x * scale, 0);
    g.lineTo(x * scale, c.height);
    g.stroke();
  }
  // Canvas row 0 is the far end of the table, so the grid starts from the bottom edge.
  for (let y = 0; y <= height; y += 50) {
    g.beginPath();
    g.moveTo(0, c.height - y * scale);
    g.lineTo(c.width, c.height - y * scale);
    g.stroke();
  }
  g.fillStyle = 'rgba(110,70,30,0.35)';
  g.font = `bold ${Math.round(c.width / 12)}px serif`;
  g.textAlign = 'center';
  g.fillText(name.toUpperCase(), c.width / 2, c.height * 0.42);
  return c;
}

/**
 * Relief for a stone canvas: its luminance doubles as a height field (mortar joints and carved
 * shadows are dark, lit stone faces bright), so the normal map follows the painted joints and
 * frieze exactly. Faces get `faceRough` and joints are fully rough, so the worn tops of the stones
 * catch a soft highlight from the braziers. Neighbours wrap, so the maps tile like the albedo.
 */
function reliefCanvases(
  c: HTMLCanvasElement,
  faceRough: number,
): { normal: HTMLCanvasElement; rough: HTMLCanvasElement } {
  const w = c.width;
  const h = c.height;
  const normal = document.createElement('canvas');
  const rough = document.createElement('canvas');
  normal.width = rough.width = w;
  normal.height = rough.height = h;
  const g = c.getContext('2d');
  const gn = normal.getContext('2d');
  const gr = rough.getContext('2d');
  if (!g || !gn || !gr) return { normal, rough };
  const src = g.getImageData(0, 0, w, h).data;
  const lum = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    lum[i] = (0.3 * (src[i * 4] ?? 0) + 0.59 * (src[i * 4 + 1] ?? 0) + 0.11 * (src[i * 4 + 2] ?? 0)) / 255;
  }
  // A light blur rounds the stone edges, so they read as worn rather than cut.
  const height = new Float32Array(w * h);
  const at = (a: Float32Array, x: number, y: number): number => a[((y + h) % h) * w + ((x + w) % w)] ?? 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let sum = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) sum += at(lum, x + dx, y + dy);
      height[y * w + x] = Math.min(1, (sum / 9) * 2.2);
    }
  const nImg = gn.createImageData(w, h);
  const rImg = gr.createImageData(w, h);
  const strength = 3;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const du = (at(height, x + 1, y) - at(height, x - 1, y)) * strength;
      // Canvas rows run down while v runs up (the texture is flipped on upload).
      const dv = (at(height, x, y - 1) - at(height, x, y + 1)) * strength;
      const len = Math.hypot(du, dv, 1);
      nImg.data[i * 4] = Math.round((-du / len) * 127.5 + 127.5);
      nImg.data[i * 4 + 1] = Math.round((-dv / len) * 127.5 + 127.5);
      nImg.data[i * 4 + 2] = Math.round((1 / len) * 127.5 + 127.5);
      nImg.data[i * 4 + 3] = 255;
      const hv = height[i] ?? 0;
      const r = Math.round(255 * (faceRough + (1 - faceRough) * (1 - hv)));
      rImg.data[i * 4] = r;
      rImg.data[i * 4 + 1] = r;
      rImg.data[i * 4 + 2] = r;
      rImg.data[i * 4 + 3] = 255;
    }
  gn.putImageData(nImg, 0, 0);
  gr.putImageData(rImg, 0, 0);
  return { normal, rough };
}

function repeating(t: Texture, anisotropy: number): Texture {
  t.wrapS = RepeatWrapping;
  t.wrapT = RepeatWrapping;
  t.anisotropy = anisotropy;
  return t;
}

function stoneTextures(c: HTMLCanvasElement, faceRough: number): StoneMaps {
  const relief = reliefCanvases(c, faceRough);
  const map = repeating(new CanvasTexture(c), 8);
  map.colorSpace = SRGBColorSpace;
  // Normal and roughness data stay linear (the CanvasTexture default).
  return {
    map,
    normalMap: repeating(new CanvasTexture(relief.normal), 8),
    roughnessMap: repeating(new CanvasTexture(relief.rough), 4),
  };
}

/** Browser texture provider: procedural canvases plus optional art from `assetBase`. */
export function browserTextures(assetBase: string): TextureProvider {
  let wood: Texture | null = null;
  const loader = new TextureLoader();
  return {
    floor: () => stoneTextures(floorCanvas(), 0.78),
    wall: () => stoneTextures(wallCanvas(), 0.85),
    wood() {
      if (!wood) {
        wood = new CanvasTexture(woodCanvas());
        wood.wrapS = RepeatWrapping;
        wood.wrapT = RepeatWrapping;
        wood.colorSpace = SRGBColorSpace;
        wood.anisotropy = 4;
      }
      return wood;
    },
    playfield(name, width, height) {
      const t = new CanvasTexture(playfieldCanvas(name, width, height));
      t.colorSpace = SRGBColorSpace;
      t.anisotropy = 8;
      return t;
    },
    load(path, onLoad) {
      loader.load(
        assetBase + path,
        (t) => {
          t.colorSpace = SRGBColorSpace;
          t.anisotropy = 8;
          onLoad(t);
        },
        undefined,
        // Missing art is expected until the art pipeline delivers it.
        () => {},
      );
    },
  };
}
