# Shared style

Every prompt is the **Preamble** text block below, a blank line, the text block of the asset's kind,
a blank line, the entry from [prompts.md](prompts.md), a blank line, and one line per attachment.
`.claude/skills/gfx-imagegen/scripts/assemble.sh` puts them together; `preamble.sh <kind>` prints the
first two parts.

## Preamble

```text
Newly authored, original artwork for a 1930s jungle-expedition pinball machine. Hand-painted
1980s-90s pinball playfield illustration: a confident black key line of varying weight (heavy on
outer contours, fine on inner detail), flat gouache colour fields with two-step cel shading (one lit
tone, one shaded tone per colour) and soft airbrushed glows around light sources. Bold, simple shapes
that read from one metre away; no fussy texture, no photographic detail. Light from the upper left.
Warm, saturated palette built on jungle green, deep teal, sun gold, temple sandstone, terracotta,
parchment, night indigo and biplane red, with near-black key lines. Not a photograph, not a 3D render,
not pixel art, not a flat vector icon. No text, letters, numbers, labels, logos, signatures or
watermarks unless the asset below asks for them. Do not copy or imitate any existing pinball table,
film, game or comic.
```

## Palette

Targets for every asset. Lit and shaded values are the two cel-shading steps; code may grade a pick
toward these means (`bin/grade`) instead of re-prompting.

| Name | Base RGB | Lit RGB | Shaded RGB | Use |
| --- | --- | --- | --- | --- |
| jungle green | 28,92,62 | 64,138,84 | 14,52,38 | foliage, canopy, Marta's flight jacket |
| deep teal | 16,60,72 | 40,104,112 | 8,34,44 | river, deep shade, orbit channels |
| sun gold | 236,176,48 | 255,214,110 | 176,112,24 | the sun disc, glows, brass, highlights |
| temple sandstone | 196,150,96 | 226,188,134 | 138,96,58 | the vault, carved stone, steps |
| terracotta | 188,84,44 | 222,124,72 | 124,50,26 | pavers, pottery, warm earth, camp ground |
| parchment | 232,214,170 | 246,234,200 | 190,164,118 | maps, canvas, paper |
| night indigo | 30,28,64 | 60,56,112 | 16,14,36 | night sky, deepest shadow |
| biplane red | 196,44,36 | 232,84,62 | 128,24,22 | the biplane, accents, danger |
| key-line black | 18,16,20 | | | every outline |

## World

1934. Survey pilot and cartographer **Marta Quill** flies a red mail biplane into an unmapped river
basin to find the **Sun Vault of Tamar-Ke**, the stepped sandstone treasury of an invented culture.
Marta wears a brown leather flying cap with pushed-up goggles, a jungle-green flight jacket with brass
buttons, khaki trousers and lace-up boots; she carries a brass theodolite on a wooden tripod and a
leather map case. She is competent and curious, a surveyor, not a brawler. Tamar-Ke art is invented:
concentric sun discs with stepped rays, interlocking stepped frets, chevron bands, triangle-and-dot
borders and stylised parrots and jaguars made of the same geometry. Supporting cast: a rope suspension
bridge, wooden crates of dig tools, a hurricane lantern, a camp fire, a rolled map with a compass.

**Avoid, always:** fedoras, bullwhips, leather-jacket rogue heroes, pistols or any guns, skulls on
pedestals, rolling boulders, swastikas or any real-world insignia, flags or emblems; real Maya, Aztec,
Inca, Egyptian, Khmer or any other real-world glyphs, calendars and deities; any existing pinball
table's or film's characters, logos or compositions; photographs, 3D renders, pixel art.

## Playfield

```text
This is playfield art: the flat painted wooden surface of a pinball table, seen strictly from above
(orthographic, no perspective, no horizon). The scene is painted as a map-like landscape seen from
above, with objects shown in plan view or a slight raised-relief look, never as a side-on picture.
The attached layout guide shows exactly where the table's parts stand: the black outlines are rails,
posts, bumpers, slingshots, targets and flippers; paint the landscape continuously underneath and
around them, do not paint the outlines themselves. The solid mid-grey shapes are where lit plastic
inserts and holes sit: under each of them paint only calm, flat, mid-dark colour with no lines,
texture or detail, and do not paint the grey shapes or any lamp, star or arrow. Light-grey hatching
marks areas under ramps: keep them simple. Never paint text, letters, numbers, arrows, stars, insert
lamps, balls, flippers, posts or screws: the game draws all of those. Fill the canvas edge to edge.
```

## Backglass

```text
This is a pinball backglass: one upright illustration behind glass, painted like a 1980s-90s
backglass with a strong central composition, theatrical lighting and a deep sky. Full bleed to every
edge, no frame or border painted in. Keep the faces, hands and the main subject well inside the
central 80 percent. The calm band at the top stays free for a title that is added in code.
```

## Plastics

```text
These are pinball plastics: small flat panels of painted art that sit above the playfield on clear
plastic. Each panel is a self-contained vignette with a heavy black outer key line and a simple,
bold subject that reads at a few centimetres size. Opaque panels fill their cell edge to edge; cut-out
items stand on true alpha transparency with alpha zero outside the object, no ground plate, no halo,
no checkerboard and no cast shadow.
```

## Cabinet

```text
This is pinball cabinet art: large decorative panels for the wooden cabinet (sides, front, apron).
Big bold shapes, a strong silhouette and a limited palette that reads from across a room, with
generous calm areas of one colour. Pattern and ornament are Tamar-Ke stepped frets, sun rays and
chevrons. Flat-on view, no perspective of the cabinet itself; the art is the flat panel.
```

## Decal

```text
These are small printed decals for pinball targets, spinners and caps: simple flat emblems with a
heavy black key line, two-step cel shading and at most four colours each, readable at 2 to 3 cm.
Each item sits centred in its own cell on true alpha transparency with alpha zero outside the item,
no halo, no ground plate, no checkerboard and no cast shadow.
```
