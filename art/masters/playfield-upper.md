# playfield-upper

Installed masters of `playfield-upper`, newest last. Pins: art/manifest.json.

## v1 PF2 (2026-11-30)

`pf2-01.png` (exec-6f6591a6), native 1024x1536. Upper playfield half, table y 296-1067. The upper 600 px follow the guide; the strip repeated from PF1 sits about 110 px too low, so the runtime texture uses only rows 0-680 of this master and joins them to PF1 with overlap 90 px, feather 70 px. Attachments: image 1 guide-upper.png, image 2 pf1-01.png. The prompt was the `art/style.md` Preamble and kind text, then:

```text
Asset: the UPPER HALF of the playfield, one PORTRAIT canvas 1024x1536 pixels (aspect 2:3, taller than
wide), opaque and filled edge to edge. It shows the table from y = 296 mm at the bottom edge up to the
top of the table at y = 1067 mm, across the full 514 mm width: 1.99 px per mm in both directions. The
pinball is 27 mm, about 54 px across, roughly 1/19 of the canvas width. The layout guide (image 1) has
the same framing at 1028x1542.

Continuity: the bottom 946 px of this canvas (y 590-1536) show the same strip of table as the top
946 px of image 2, the finished lower half. Repaint that strip to match image 2 exactly: the river,
its banks, the forecourt, the map-room corner, the rope-bridge foot and the dig site at the same
places, in the same colours and shapes. Above y 590 continue the scene upward.

Composition (x and y in pixels of this canvas, y from the top edge):
- y 661-891, x 398-568: the sandstone vault forecourt from image 2, its stairway now climbing to
  y 661.
- y 464-661, x 396-568: the Sun Gate, the front of the Sun Vault of Tamar-Ke: a stepped gateway of
  temple sandstone (base RGB 196,150,96, lit 226,188,134, shaded 138,96,58) with carved stepped frets.
  Inside it a sunken round chamber, x 414-550, y 524-659, painted as flat warm darkness (RGB 60,38,26)
  with no detail.
- y 133-464, x 380-580: the upper steps of the vault rising toward the top arch, with a great carved
  sun disc on its face (concentric rings and stepped rays, about 150 px across, centred near x 482,
  y 330) in sun gold (base RGB 236,176,48, lit 255,214,110, shaded 176,112,24) and a soft airbrushed
  golden glow around it.
- x 542-789, y 373-638: the expedition camp, a round clearing of trampled terracotta earth (base RGB
  188,84,44, lit 222,124,72, shaded 124,50,26) about 250 px across, with a camp fire at its centre
  (x 660, y 496): crossed logs, orange-gold embers and an airbrushed warm glow that lights the
  clearing. Three large white circles of the guide stand in the clearing; paint the ground under and
  around them, nothing on them.
- x 522-793, y 213-303: three carved stone channels side by side between four short divider lines,
  each with a groove of stepped sun rays pointing down-table.
- The orbit: between the two big arcs of the guide (a channel about 68 px wide that sweeps over the
  top from the left side, through the top at y 20-90, down the right side) paint a carved channel of
  dark teal stone (RGB 16,60,72 shading to 8,34,44) with a chevron border in sandstone. Outside the
  outer arc, in the two top corners, deep night indigo (RGB 30,28,64, shaded 16,14,36).
- x 233-365, y 323-831 and the U-turn at x 88-325, y 163-353: under the hatched strip, the rope bridge
  over a deep jungle gorge: a simple dark teal ravine floor with a few rocks, keep it plain.
- x 112-143, y 283-1438: a narrow straight vine-edged stone path along the left side.
- Everything else above the river: dense jungle canopy in jungle green (base RGB 28,92,62, lit
  64,138,84, shaded 14,52,38), big rounded leaf clusters 60-120 px across, darkening toward the arch.
- The plunger lane at x 944-1008 continues as a carved dark teal channel to the top.

Avoid: text, letters, numbers, arrows, stars, round lamps, balls, bumpers, posts, screws, any figure of
a person, real-world glyphs, a skull, a boulder; photographic texture; the guide's own black outlines,
grey shapes, hatching or red corner marks.

Image 1 is the layout guide of this half; take every position from it, do not paint its outlines, grey shapes, hatching or red corner marks. Image 2 is the finished lower half: its top 946 px show the same strip of table as the bottom 946 px of this canvas; match colours, shapes and positions there exactly and continue the river, jungle, plaza, stairway and rope bridge upward; take nothing else from it.
```

## v2 PF2 edit (2026-12-02)

`pf2e-01.png` (exec-c9e80c76), native 1024x1536. An edit of v1 that removes the painted rope bridge (the plank arch from the bottom edge at x 235-360 over the U-turn at y 165-330), which lay under the clear plastic ramp and made it look doubled; it is now a plain dark teal gorge with a few rocks. The rest is re-rendered with small drift (PSNR about 31 dB right of x 400 against v1), positions unchanged. The runtime texture still uses only rows 0-680. Attachments: image 1 playfield-upper-v1.png. The prompt was:

```text
Edit image 1, the upper half of a pinball playfield painting (PORTRAIT 1024x1536, aspect 2:3). Return the same picture at the same size, 1024x1536, with everything identical except one change.

Change: remove the wooden rope bridge. It is the long arch of brown wooden planks with twisted rope edges that starts at the bottom edge at x 235-360, climbs straight up to y 330, turns left over the top at y 165-330 and ends at x 95-130, y 300. Paint over every plank and every rope of it with the jungle gorge that already shows inside the arch (x 120-240, y 250-760): a plain, calm dark teal ravine floor (RGB 16,60,72 shading to 8,34,44 at the edges) with two or three flat grey-teal rocks and thin vine edges. Continue the surrounding jungle leaves only where they already overlap the bridge's outer edge. The gorge must be plain enough that a clear plastic ramp above it reads clearly: no planks, no ropes, no path, no bridge, no lane, no stripes.

Keep unchanged, pixel for pixel where possible: the sandstone brick column on the far left (x 45-115), the orbit channel and its chevron border, the Sun Gate, the sun disc, the stairways, the camp fire clearing, the three carved stone channels, the jungle, the night sky corners and the plunger lane.

Avoid: text, letters, numbers, arrows, round lamps, any new object.

Image 1 is the picture to edit; keep its size, framing, colours and every part except the bridge.
```
