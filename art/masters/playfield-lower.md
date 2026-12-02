# playfield-lower

Installed masters of `playfield-lower`, newest last. Pins: art/manifest.json.

## v1 PF1 (2026-11-30)

`pf1-01.png` (exec-4e49a16e), native 1024x1536. Lower playfield half, table y 0-771. Positions match the guide; 29 of 31 insert zones exceed sigma L* 6 (parchment grain and jungle, typically 9-14), accepted because the engine draws opaque inserts over them. Attachments: image 1 guide-lower.png. The prompt was the `art/style.md` Preamble and kind text, then:

```text
Asset: the LOWER HALF of the playfield, one PORTRAIT canvas 1024x1536 pixels (aspect 2:3, taller
than wide), opaque and filled edge to edge. It shows the table from its bottom edge (y = 0 mm) up to
y = 771 mm across the full 514 mm width: 1.99 px per mm in both directions. The pinball is 27 mm,
about 54 px across, roughly 1/19 of the canvas width; paint no single motif much smaller than that.
The layout guide (image 1) has the same framing at 1028x1542: everything sits where the guide shows it.

Composition, bottom to top (x and y in pixels of this canvas, y from the top edge):
- y 1100-1536, the flipper zone: Marta's expedition map spread out on a camp table. A large sheet of
  parchment (base RGB 232,214,170, lit 246,234,200, shaded 190,164,118) fills the width between the
  side rails, its lower corners held by two brass weights near x 200 and x 820, y 1420. The map shows,
  in fine brown-black ink, the river basin from above: a winding river line, contour rings and small
  triangle-tree symbols; no words, no numbers. Under the drain gap (x 428-536, y 1317-1486) and below
  the flippers keep the parchment plain and quiet.
- y 740-1100: the map continues. A large faint compass rose of the Tamar-Ke kind (concentric rings,
  sixteen stepped rays in sun gold RGB 236,176,48 with shaded RGB 176,112,24, about 440 px across)
  is centred near x 482, y 830, so the five lamp shapes at y 755-902 sit inside its calm inner ring.
  The slingshot triangles at x 167-271 and x 753-857, y 869-1128 stand on the map's margins.
- y 690-760: the top edge of the map is torn and curls back, and beyond it the map becomes the
  real landscape it describes.
- y 340-740: a broad river in deep teal (base RGB 16,60,72, lit 40,104,112 along its sunlit banks,
  shaded 8,34,44 in the deep channel) flows from the upper left (x 140, y 340) across to the right
  side (x 870, y 700), 110-150 px wide, with two pale sandbars and short airbrushed glints. Its banks
  are dense jungle in jungle green (base RGB 28,92,62, lit 64,138,84, shaded 14,52,38): big rounded
  leaf clusters and palm crowns seen from above, each 60-120 px across.
- y 72-301, x 398-568: the vault forecourt, a paved plaza of temple sandstone slabs (base RGB
  196,150,96, lit 226,188,134, shaded 138,96,58) with terracotta (RGB 188,84,44) inlaid stepped frets,
  and a broad stairway at its top edge leading up and out of the canvas toward the vault. Flanked by
  two carved sun pillars seen from above.
- x 155-259, y 80-183: the map-room corner, a small ruined stone niche with a sunken round cup; the
  cup itself is a flat dark warm brown (RGB 70,44,30) with no detail.
- x 273-365, y 221-261: the foot of the rope bridge: two wooden anchor posts and the first planks,
  the bridge running up and out of the top of the canvas over the hatched strip.
- x 584-715, y 183-307: a small dig site along the diagonal of the three short target lines: an
  excavated trench edged with sandstone blocks and a pick and shovel lying flat.
- The narrow lanes along the left (x 20-88) and right (x 873-944) sides, and the plunger lane at
  x 944-1008, are carved channels of dark teal stone (RGB 16,60,72 shading to 8,34,44) with a thin
  sandstone edge line, running the full height.

Avoid: text, letters, numbers, compass letters N/E/S/W, arrows, stars, round lamps, balls, flippers,
posts, screws; any figure of a person; real-world glyphs; photographic texture; the guide's own black
outlines, grey shapes, hatching or red corner marks.

Image 1 is the layout guide of this half; take every position from it, do not paint its outlines, grey shapes, hatching or red corner marks.
```

## v2 PF1 edit (2026-12-02)

`pf1e-01.png` (exec-581a3894), native 1024x1536. An edit of v1 that removes the foot of the painted rope bridge (planks, ropes and the two posts at x 245-395, y 0-320), which lay under the clear plastic ramp and made it look doubled; that area is now a plain dark teal gorge. The rest is re-rendered with small drift (PSNR about 29 dB below y 350 against v1), positions unchanged. Attachments: image 1 playfield-lower-v1.png. The prompt was:

```text
Edit image 1, the lower half of a pinball playfield painting (PORTRAIT 1024x1536, aspect 2:3). Return the same picture at the same size, 1024x1536, with everything identical except one change.

Change: remove the foot of the wooden rope bridge at the top of the canvas: the brown wooden planks between two twisted ropes at x 245-370, y 0-280, and the two short wooden posts wrapped in rope at its bottom corners (x 245-285 and x 350-395, y 240-320). Paint that area as a plain, calm dark teal ravine floor (RGB 16,60,72 shading to 8,34,44 at its edges) that ends at y 300 in the jungle leaves and riverbank below it, with one or two flat grey-teal rocks. No planks, no ropes, no posts, no path, no bridge, no lane, no stripes.

Keep unchanged, pixel for pixel where possible: the round stone well at the left (x 115-260, y 50-240), the temple stairway and its two sun pillars, the plaza paving, the dig site with pick and shovel, the river, the jungle, the map parchment and everything below y 330.

Avoid: text, letters, numbers, arrows, round lamps, any new object.

Image 1 is the picture to edit; keep its size, framing, colours and every part except the bridge foot.
```
