import {
  CanvasTexture,
  Color,
  DataTexture,
  DoubleSide,
  MeshBasicMaterial,
  MeshStandardMaterial,
  RepeatWrapping,
  RGBAFormat,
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
  /** Placeholder playfield art; v = 0 at the player end. */
  playfield(tableName: string, width: number, height: number): Texture;
  /** Load an optional art file; calls `onLoad` only when it exists and decodes. */
  load(path: string, onLoad: (t: Texture) => void): void;
}

export interface Materials {
  ball: MeshStandardMaterial;
  steel: MeshStandardMaterial;
  chrome: MeshStandardMaterial;
  wood: MeshStandardMaterial;
  rubber: MeshStandardMaterial;
  rubberWhite: MeshStandardMaterial;
  blackPlastic: MeshStandardMaterial;
  whitePlastic: MeshStandardMaterial;
  plastic: MeshStandardMaterial;
  rampPlastic: MeshStandardMaterial;
  playfield: MeshStandardMaterial;
  glass: MeshStandardMaterial;
  cabinet: MeshStandardMaterial;
  apron: MeshStandardMaterial;
  backglass: MeshStandardMaterial;
  /** Decals: hidden (`visible = false`) until their art has loaded, so missing files leave plain wood. */
  logo: MeshBasicMaterial;
  cabinetSide: MeshStandardMaterial;
  cabinetFront: MeshStandardMaterial;
  apronArt: MeshStandardMaterial;
  hole: MeshBasicMaterial;
  blob: MeshBasicMaterial;
  glow: DataTexture;
  /**
   * Calls `onLoad` with the bumper cap art once it has loaded (right away if it already has).
   * Never calls back without a texture provider or when the file is missing.
   */
  bumperCap(onLoad: (t: Texture) => void): void;
  all(): Array<MeshStandardMaterial | MeshBasicMaterial>;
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

function decal(roughness: number): MeshStandardMaterial {
  const mat = new MeshStandardMaterial({ color: 0xffffff, roughness, metalness: 0 });
  mat.visible = false;
  return mat;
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
    wood: std(0xb07a46, 0.6, 0),
    rubber: std(0x8a1414, 0.9, 0),
    rubberWhite: std(0xf0efe8, 0.9, 0),
    blackPlastic: std(0x141418, 0.4, 0),
    whitePlastic: std(0xdedbd2, 0.35, 0),
    plastic,
    rampPlastic,
    playfield: std(0xe8d6aa, 0.42, 0),
    glass: new MeshStandardMaterial({
      // Black, so the glass adds only its reflections; a lit white layer would grey the art evenly.
      color: 0x000000,
      roughness: 0.02,
      metalness: 0,
      transparent: true,
      opacity: 0.035,
      depthWrite: false,
    }),
    cabinet: std(0x2a1b12, 0.55, 0),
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
        if (mat instanceof MeshStandardMaterial && mat.emissiveMap) out.add(mat.emissiveMap);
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
        m.whitePlastic,
        m.plastic,
        m.rampPlastic,
        m.playfield,
        m.glass,
        m.cabinet,
        m.apron,
        m.backglass,
        m.logo,
        m.cabinetSide,
        m.cabinetFront,
        m.apronArt,
        m.hole,
        m.blob,
      ];
    },
  };
  if (tex) {
    const wood = tex.wood();
    m.wood.map = wood;
    m.wood.color.set(0xc79a74);
    m.cabinet.map = wood;
    m.cabinet.color.set(0x6a4a34);
    m.playfield.map = tex.playfield(table.name, table.width, table.height);
    m.playfield.color.set(0xffffff);
    tex.load('tex/playfield_albedo.webp', (t) => {
      const pf = m.playfield;
      pf.map = t;
      pf.color.set(0xffffff);
      // A rougher surface with a weaker environment keeps the room reflection from greying the art.
      pf.roughness = 0.8;
      pf.envMapIntensity = 0.2;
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

/** Browser texture provider: procedural canvases plus optional art from `assetBase`. */
export function browserTextures(assetBase: string): TextureProvider {
  let wood: Texture | null = null;
  const loader = new TextureLoader();
  return {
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
