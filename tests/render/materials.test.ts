import { Mesh, Texture } from 'three';
import { describe, expect, test } from 'vitest';
import { buildTableScene } from '../../src/render/build';
import { machineLayout } from '../../src/render/layout';
import { createMaterials, type TextureProvider } from '../../src/render/materials';
import { testbench } from '../../src/table/tables/testbench';

const layout = machineLayout(testbench.width, testbench.height, testbench.inclineDeg);

/** Provider whose art files all "exist", loaded either at once or when `flush` runs. */
function fakeTextures(): { tex: TextureProvider; flush: () => void; paths: string[] } {
  const pending: Array<() => void> = [];
  const paths: string[] = [];
  return {
    tex: {
      wood: () => new Texture(),
      floor: () => ({ map: new Texture(), normalMap: new Texture(), roughnessMap: new Texture() }),
      wall: () => ({ map: new Texture(), normalMap: new Texture(), roughnessMap: new Texture() }),
      playfield: () => new Texture(),
      load(path, onLoad) {
        paths.push(path);
        pending.push(() => onLoad(new Texture()));
      },
    },
    flush: () => {
      for (const f of pending.splice(0)) f();
    },
    paths,
  };
}

describe('art textures', () => {
  test('without a texture provider the decals stay hidden and caps stay flat', () => {
    const m = createMaterials(testbench, null);
    for (const mat of [m.logo, m.cabinetSide, m.cabinetFront, m.apronArt]) expect(mat.visible).toBe(false);
    const built = buildTableScene(testbench, layout, m, () => {});
    for (const b of built.dyn.bumpers) expect(b.mat.map).toBeNull();
  });

  test('decals appear and caps take the art once it loads after the scene was built', () => {
    const f = fakeTextures();
    const m = createMaterials(testbench, f.tex);
    const built = buildTableScene(testbench, layout, m, () => {});
    expect(m.cabinetSide.visible).toBe(false);
    f.flush();
    for (const mat of [m.logo, m.cabinetSide, m.cabinetFront, m.apronArt]) {
      expect(mat.visible).toBe(true);
      expect(mat.map).not.toBeNull();
    }
    expect(m.backglass.map).toBe(m.backglass.emissiveMap);
    expect(built.dyn.bumpers.length).toBeGreaterThan(0);
    for (const b of built.dyn.bumpers) {
      expect(b.mat.map).not.toBeNull();
      expect(b.mat.emissiveMap).toBe(b.mat.map);
    }
    expect(new Set(f.paths).size).toBe(f.paths.length);
  });

  test('caps built after the art loaded still pick it up', () => {
    const f = fakeTextures();
    const m = createMaterials(testbench, f.tex);
    f.flush();
    const built = buildTableScene(testbench, layout, m, () => {});
    for (const b of built.dyn.bumpers) expect(b.mat.map).not.toBeNull();
  });

  test('decal and cap UVs stay inside the art, so nothing samples past its edges', () => {
    const m = createMaterials(testbench, null);
    const built = buildTableScene(testbench, layout, m, () => {});
    const art = new Set([m.logo, m.cabinetSide, m.cabinetFront, m.apronArt, m.backglass]);
    for (const b of built.dyn.bumpers) art.add(b.mat);
    let checked = 0;
    built.root.traverse((o) => {
      if (!(o instanceof Mesh) || Array.isArray(o.material) || !art.has(o.material)) return;
      const uv = o.geometry.getAttribute('uv');
      for (let i = 0; i < uv.array.length; i++) {
        expect(uv.array[i]).toBeGreaterThanOrEqual(0);
        expect(uv.array[i]).toBeLessThanOrEqual(1);
      }
      checked++;
    });
    expect(checked).toBeGreaterThanOrEqual(5 + built.dyn.bumpers.length);
  });
});

describe('room materials', () => {
  test('build without a texture provider and are owned by the material set', () => {
    const m = createMaterials(testbench, null);
    for (const mat of [m.roomFloor, m.roomWall, m.iron, m.flame, m.ember]) expect(m.all()).toContain(mat);
    expect(m.roomFloor.map).toBeNull();
    expect(m.roomFloor.vertexColors).toBe(true);
  });

  test('take the procedural stone textures from the provider', () => {
    const f = fakeTextures();
    const m = createMaterials(testbench, f.tex);
    expect(m.roomFloor.map).not.toBeNull();
    expect(m.roomWall.map).not.toBeNull();
    expect(m.textures()).toContain(m.roomWall.map);
    expect(m.roomFloor.normalMap).not.toBeNull();
    expect(m.textures()).toContain(m.roomWall.normalMap);
    expect(m.textures()).toContain(m.roomFloor.roughnessMap);
  });
});
