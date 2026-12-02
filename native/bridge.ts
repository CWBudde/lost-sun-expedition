// Mirrors a three.js scene graph (built by the browser renderer's own builders) into a ThreeRT scene.
//
// The browser code stays the single source of the machine's geometry: three.js builds it here as it does in the
// page (ExtrudeGeometry, TubeGeometry and the rest run unchanged inside QuickJS), and this bridge hands the finished
// triangles to ThreeRT. Every frame `sync()` copies what the game animates: world transforms, visibility, material
// colours and emission, per-instance insert colours and point lights.

import {
  BufferAttribute as RAttr,
  BufferGeometry as RGeometry,
  Group as RGroup,
  Mesh as RMesh,
  type Object3D as RObject,
  MeshPhysicalMaterial as RPhysical,
  PointLight as RPointLight,
  SphereGeometry as RSphere,
  MeshStandardMaterial as RStandard,
  Texture as RTexture,
} from '@threert/scene';
import * as T from 'three';
import { GLASS_NAME } from '../src/render/materials';

/** three.js works in mm; ThreeRT in metres. */
export const MM = 0.001;
/** Where hidden balls wait, m: far below the room's floor. */
const PARK_Y = -20;

export interface BridgeOptions {
  /** Converts a three.js point light's intensity (mm units, three's lighting) to candela. */
  pointLightScale: number;
  /** Emission of unlit/lit surfaces: three's emissive colour × intensity × this = nits. */
  emissiveNits: number;
  /** Nits of a fully lit insert (MeshBasicMaterial instance colour 1.0). */
  insertNits: number;
  /** Glow of the ball, nits (0: a plain mirror). */
  ballNits: number;
  /** Nits of a torch flame's core. */
  flameNits: number;
  /** Drop the playfield glass (a thin transmissive pane costs samples and mostly adds noise). */
  skipGlass: boolean;
}

interface MeshLink {
  src: T.Object3D;
  /** Hidden by moving it away instead of by `visible`. */
  parkable?: boolean;
  dst: RObject;
  /** Only meshes whose world matrix may change are re-read every frame. */
  last: Float32Array;
  material?: T.Material;
}

interface InstanceLink {
  src: T.InstancedMesh;
  index: number;
  dst: RMesh;
  mat: RStandard;
  last: Float32Array;
}

interface MaterialLink {
  src: T.MeshStandardMaterial | T.MeshBasicMaterial;
  dst: RStandard;
  emissive: boolean;
}

interface LightLink {
  src: T.PointLight;
  dst: RPointLight;
}

const tmpPos = new T.Vector3();
const tmpQuat = new T.Quaternion();
const tmpScale = new T.Vector3();
const tmpMat = new T.Matrix4();
const tmpColor = new T.Color();

const textures = new Map<T.Texture, RTexture>();

/** Texture art: a three.js texture whose `userData.uri` names a file under the ThreeRT asset root. */
function textureOf(t: T.Texture | null, colorSpace: 'srgb' | 'linear' = 'srgb'): RTexture | null {
  const uri = t?.userData?.uri;
  if (typeof uri !== 'string') return null;
  const have = textures.get(t as T.Texture);
  if (have) return have;
  const tex = new RTexture(uri, colorSpace);
  textures.set(t as T.Texture, tex);
  tex.repeat = [t?.repeat.x ?? 1, t?.repeat.y ?? 1];
  tex.wrap = t?.wrapS === T.RepeatWrapping ? 'repeat' : 'clamp';
  return tex;
}

export class Bridge {
  readonly root = new RGroup();
  private readonly meshes: MeshLink[] = [];
  private readonly instances: InstanceLink[] = [];
  private readonly materials = new Map<T.Material, MaterialLink>();
  private readonly geometries = new Map<T.BufferGeometry, RGeometry>();
  private readonly lights: LightLink[] = [];
  private readonly sprites: MeshLink[] = [];
  private ballMaterial: RStandard | null = null;
  readonly stats = { meshes: 0, instances: 0, triangles: 0, lights: 0, skipped: 0 };

  constructor(private readonly opts: BridgeOptions) {}

  /** Converts every object under `src` (already placed; `src` is given in mm and scaled to metres here). */
  add(src: T.Object3D): void {
    src.updateMatrixWorld(true);
    src.traverse((o) => {
      if (o instanceof T.InstancedMesh) this.addInstanced(o);
      else if (o instanceof T.Mesh) this.addMesh(o);
      else if (o instanceof T.Sprite) this.addSprite(o);
      else if (o instanceof T.PointLight) this.addLight(o);
    });
  }

  private geometry(g: T.BufferGeometry): RGeometry {
    const have = this.geometries.get(g);
    if (have) return have;
    const out = new RGeometry();
    const pos = g.getAttribute('position');
    if (!pos) return out;
    // Interleaved or not, copy into plain arrays; positions go to metres here so instances need no scale.
    const n = pos.count;
    const p = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      p[i * 3] = pos.getX(i) * MM;
      p[i * 3 + 1] = pos.getY(i) * MM;
      p[i * 3 + 2] = pos.getZ(i) * MM;
    }
    out.setAttribute('position', new RAttr(p, 3));
    const nor = g.getAttribute('normal');
    if (nor) {
      const a = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        a[i * 3] = nor.getX(i);
        a[i * 3 + 1] = nor.getY(i);
        a[i * 3 + 2] = nor.getZ(i);
      }
      out.setAttribute('normal', new RAttr(a, 3));
    }
    const uv = g.getAttribute('uv');
    if (uv) {
      const a = new Float32Array(n * 2);
      for (let i = 0; i < n; i++) {
        // ThreeRT samples images with three.js's flipY convention (v = 1 at the image's top row), so UVs pass as they
        // are. Turning v over here showed the backglass and playfield art upside down.
        a[i * 2] = uv.getX(i);
        a[i * 2 + 1] = uv.getY(i);
      }
      out.setAttribute('uv', new RAttr(a, 2));
    }
    const col = g.getAttribute('color');
    if (col) {
      const a = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        a[i * 3] = col.getX(i);
        a[i * 3 + 1] = col.getY(i);
        a[i * 3 + 2] = col.getZ(i);
      }
      out.setAttribute('color', new RAttr(a, 3));
    }
    const idx = g.getIndex();
    if (idx) out.index = Uint32Array.from(idx.array as ArrayLike<number>);
    this.stats.triangles += (idx ? idx.count : n) / 3;
    this.geometries.set(g, out);
    return out;
  }

  private material(m: T.Material): RStandard | null {
    const have = this.materials.get(m);
    if (have) return have.dst;
    const glass = m.name === GLASS_NAME;
    if (m.blending === T.AdditiveBlending && !glass) return null;
    let dst: RStandard;
    let emissive = false;
    if (m instanceof T.MeshStandardMaterial) {
      const transparent = m.transparent && m.opacity < 0.999;
      if (glass) {
        // The playfield glass: only its reflections are added in the page; a clear pane here.
        if (this.opts.skipGlass) return null;
        dst = new RPhysical({
          name: m.name,
          color: 0xffffff,
          roughness: 0,
          metalness: 0,
          transmission: 1,
          ior: 1.5,
        });
      } else if (transparent) {
        // Clear plastics: tinted transmissive sheets instead of alpha blending.
        dst = new RPhysical({
          name: m.name,
          color: m.color.clone().getHex(),
          roughness: Math.min(m.roughness, 0.25),
          metalness: 0,
          transmission: 1 - m.opacity * 0.6,
          ior: 1.49,
        });
      } else {
        dst = new RStandard({
          name: m.name,
          color: m.color.getHex(),
          roughness: m.roughness,
          metalness: m.metalness,
          vertexColors: m.vertexColors,
          side: m.side === T.DoubleSide ? 'double' : 'front',
        });
      }
      const map = textureOf(m.map);
      if (map) dst.map = map;
      const em = textureOf(m.emissiveMap);
      if (em) dst.emissiveMap = em;
      const nm = textureOf(m.normalMap, 'linear');
      if (nm) {
        dst.normalMap = nm;
        dst.normalScale = [m.normalScale.x, m.normalScale.y];
      }
      const rm = textureOf(m.roughnessMap, 'linear');
      if (rm) dst.roughnessMap = rm;
      emissive = true;
    } else if (m instanceof T.MeshBasicMaterial) {
      // Faked soft shadows (a radial texture blended over the playfield) are what the path tracer does for real.
      if (m.transparent && m.map && typeof m.map.userData?.uri !== 'string') return null;
      // Unlit three.js surfaces (holes, the display, decals): black base, their colour as emission.
      dst = new RStandard({ name: m.name, color: 0x000000, roughness: 0.9 });
      const map = textureOf(m.map);
      if (map) {
        dst.color.set(0xffffff);
        dst.map = map;
      }
      emissive = true;
    } else {
      return null;
    }
    const link: MaterialLink = { src: m as T.MeshStandardMaterial, dst, emissive };
    this.materials.set(m, link);
    this.syncMaterial(link);
    return dst;
  }

  private syncMaterial(l: MaterialLink): void {
    const m = l.src;
    if (m instanceof T.MeshStandardMaterial) {
      const c = l.dst.color;
      if (!(l.dst instanceof RPhysical) && (c.r !== m.color.r || c.g !== m.color.g || c.b !== m.color.b))
        c.setRGB(m.color.r, m.color.g, m.color.b);
      const k = m.emissiveIntensity * this.opts.emissiveNits;
      if (
        l.dst.emissive.r !== m.emissive.r ||
        l.dst.emissive.g !== m.emissive.g ||
        l.dst.emissive.b !== m.emissive.b
      )
        l.dst.emissive.setRGB(m.emissive.r, m.emissive.g, m.emissive.b);
      if (l.dst.emissiveIntensity !== k) l.dst.emissiveIntensity = k;
    } else if (m instanceof T.MeshBasicMaterial && !l.dst.map) {
      // A basic material's colour is what it shows: as light, scaled so 1.0 reads like a lit insert.
      const e = l.dst.emissive;
      if (e.r !== m.color.r || e.g !== m.color.g || e.b !== m.color.b)
        e.setRGB(m.color.r, m.color.g, m.color.b);
      if (l.dst.emissiveIntensity !== this.opts.emissiveNits)
        l.dst.emissiveIntensity = this.opts.emissiveNits;
    }
  }

  private place(src: T.Object3D, dst: RObject, last: Float32Array): void {
    const e = src.matrixWorld.elements;
    let same = true;
    for (let i = 0; i < 16; i++) {
      if (last[i] !== e[i]) {
        same = false;
        last[i] = e[i] ?? 0;
      }
    }
    if (same) return;
    src.matrixWorld.decompose(tmpPos, tmpQuat, tmpScale);
    dst.position.set(tmpPos.x * MM, tmpPos.y * MM, tmpPos.z * MM);
    dst.quaternion.set(tmpQuat.x, tmpQuat.y, tmpQuat.z, tmpQuat.w);
    dst.scale.set(tmpScale.x, tmpScale.y, tmpScale.z);
  }

  private visible(o: T.Object3D): boolean {
    for (let p: T.Object3D | null = o; p; p = p.parent) if (!p.visible) return false;
    return true;
  }

  private addMesh(o: T.Mesh): void {
    const m = Array.isArray(o.material) ? o.material[0] : o.material;
    if (!m) return;
    let mat = this.material(m);
    if (!mat) {
      this.stats.skipped++;
      return;
    }
    if ((o.userData.kinds as string[] | undefined)?.includes('ball') && this.opts.ballNits > 0) {
      // A polished ball in a dim room mirrors mostly darkness, and the live denoiser smears a small fast object: a
      // faint glow keeps it readable at 1 sample a pixel (the page gets the same from its environment map).
      mat = this.ballMaterial ??= new RStandard({
        name: 'ball',
        // Not a pure mirror: a share of diffuse steel takes the key light directly, which is noise-free, so the
        // denoiser has a solid ball to hold instead of a dark reflection it blends into a trail.
        color: 0xd8dce0,
        metalness: 0.75,
        roughness: 0.28,
        emissive: 0xfff2e0,
        emissiveIntensity: this.opts.ballNits,
      });
    }
    const dst = new RMesh(this.geometry(o.geometry), mat);
    dst.name = o.name;
    const link: MeshLink = { src: o, dst, last: new Float32Array(16).fill(Number.NaN), material: m };
    this.place(o, dst, link.last);
    const kinds = o.userData.kinds as string[] | undefined;
    if (kinds?.includes('ball')) {
      // Balls come and go all game long; they stay in the scene and wait below the floor while out of play.
      link.parkable = true;
      if (!(this.visible(o) && m.visible)) dst.position.set(0, PARK_Y, 0);
    } else {
      dst.visible = this.visible(o) && m.visible;
    }
    this.root.add(dst);
    this.meshes.push(link);
    this.stats.meshes++;
  }

  private addInstanced(o: T.InstancedMesh): void {
    const m = Array.isArray(o.material) ? o.material[0] : o.material;
    if (!m || m.blending === T.AdditiveBlending) {
      this.stats.skipped++;
      return;
    }
    const geo = this.geometry(o.geometry);
    for (let i = 0; i < o.count; i++) {
      // One material per instance: inserts light up one by one.
      const mat = new RStandard({ name: `${o.name}#${i}`, color: 0x000000, roughness: 0.35 });
      const dst = new RMesh(geo, mat);
      const link: InstanceLink = { src: o, index: i, dst, mat, last: new Float32Array(16).fill(Number.NaN) };
      this.syncInstance(link);
      this.root.add(dst);
      this.instances.push(link);
      this.stats.instances++;
    }
  }

  private syncInstance(l: InstanceLink): void {
    l.src.getMatrixAt(l.index, tmpMat);
    tmpMat.premultiply(l.src.matrixWorld);
    const e = tmpMat.elements;
    let same = true;
    for (let i = 0; i < 16; i++) {
      if (l.last[i] !== e[i]) {
        same = false;
        l.last[i] = e[i] ?? 0;
      }
    }
    if (!same) {
      tmpMat.decompose(tmpPos, tmpQuat, tmpScale);
      l.dst.position.set(tmpPos.x * MM, tmpPos.y * MM, tmpPos.z * MM);
      l.dst.quaternion.set(tmpQuat.x, tmpQuat.y, tmpQuat.z, tmpQuat.w);
      l.dst.scale.set(tmpScale.x, tmpScale.y, tmpScale.z);
    }
    if (l.src.instanceColor) {
      l.src.getColorAt(l.index, tmpColor);
      // Unlit inserts keep a little colour as albedo, lit ones are light sources.
      const lum = Math.max(tmpColor.r, tmpColor.g, tmpColor.b);
      const e = l.mat.emissive;
      if (e.r !== tmpColor.r || e.g !== tmpColor.g || e.b !== tmpColor.b) {
        l.mat.color.setRGB(tmpColor.r * 0.6, tmpColor.g * 0.6, tmpColor.b * 0.6);
        e.setRGB(tmpColor.r, tmpColor.g, tmpColor.b);
      }
      const k = lum > 0.35 ? this.opts.insertNits : this.opts.insertNits * 0.02;
      if (l.mat.emissiveIntensity !== k) l.mat.emissiveIntensity = k;
    }
  }

  private addSprite(o: T.Sprite): void {
    // Flame cores: a small emissive ball stands in for the camera-facing card. The wide, faint glow cards are what a
    // path tracer gets from the light itself, so they are left out.
    if (o.material.opacity < 0.9) return;
    const c = o.material.color;
    const r = Math.min(o.scale.x, o.scale.y) * 0.22 * MM;
    const mat = new RStandard({
      name: 'flame',
      color: 0x000000,
      emissive: c.getHex(),
      emissiveIntensity: this.opts.flameNits,
    });
    const dst = new RMesh(new RSphere(1, 16, 10), mat);
    o.getWorldPosition(tmpPos);
    dst.position.set(tmpPos.x * MM, tmpPos.y * MM, tmpPos.z * MM);
    dst.scale.set(r, r * 1.4, r);
    this.root.add(dst);
    this.sprites.push({ src: o, dst, last: new Float32Array(16) });
  }

  private addLight(o: T.PointLight): void {
    const dst = new RPointLight(o.color.getHex(), 0, o.distance * MM, o.decay);
    dst.radius = 0.03;
    this.root.add(dst);
    this.lights.push({ src: o, dst });
    this.stats.lights++;
  }

  /** Copies what the game animated since the last call. */
  sync(): void {
    for (const l of this.materials.values()) this.syncMaterial(l);
    for (const l of this.meshes) {
      const v = this.visible(l.src) && (l.material?.visible ?? true);
      if (l.parkable && !v) {
        // Hidden by moving it out of sight; NaN makes the next `place` write the real pose again.
        if (l.dst.position.y !== PARK_Y) l.dst.position.set(0, PARK_Y, 0);
        l.last.fill(Number.NaN);
        continue;
      }
      this.place(l.src, l.dst, l.last);
      if (!l.parkable && l.dst.visible !== v) l.dst.visible = v;
    }
    for (const l of this.instances) this.syncInstance(l);
    for (const l of this.lights) {
      const k = l.src.intensity * this.opts.pointLightScale;
      if (l.dst.intensity !== k) l.dst.intensity = k;
      if (k === 0) continue;
      l.src.getWorldPosition(tmpPos);
      const p = l.dst.position;
      if (p.x !== tmpPos.x * MM || p.y !== tmpPos.y * MM || p.z !== tmpPos.z * MM)
        p.set(tmpPos.x * MM, tmpPos.y * MM, tmpPos.z * MM);
      const c = l.dst.color;
      if (c.r !== l.src.color.r || c.g !== l.src.color.g || c.b !== l.src.color.b)
        c.setRGB(l.src.color.r, l.src.color.g, l.src.color.b);
    }
  }
}
