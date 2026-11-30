# Prompt kit

One entry per asset. Assemble a prompt with
`.claude/skills/gfx-imagegen/scripts/assemble.sh <kind> <ID> "<attachment line>"`: it pastes the
[style.md](style.md) Preamble and the kind's section, then the ```text block of the entry
**verbatim**, then the attachment line. Each entry's **Attach** note says what to attach and what the
attachment line should tell the generator to take from each image. To change an entry for one try,
write the edited text to a file and pass the file instead of the ID.

Rules that every entry follows (they come from earlier generations; see the skill's "Lessons"):

- Scale twice: millimetres to pixels, and the subject's size as a fraction of the canvas.
- Say LANDSCAPE or PORTRAIT and the aspect; the generator drifts toward other sizes.
- Colour targets as RGB with lit and shaded values (palette in style.md).
- A concrete Avoid line; add to it when a try shows a new fault.
- Coordinates for the playfield are pixels of that half's canvas, x from the left edge, y from the top
  edge. Table mm to canvas px: x_px = x_mm × 1.992; y_px = (top_mm − y_mm) × 1.992, top_mm = 771 for
  PF1 and 1067 for PF2.

## Playfield

The table is 514 × 1067 mm. It is painted as two 2:3 portrait halves that overlap by 475 mm
(y 296–771), generated against layout guides (`just layout` → `build/art/guide-lower.png`,
`build/art/guide-upper.png`, 1028 × 1542 at 2 px/mm), then joined with
`bin/stitch lower.png upper.png out.png <overlap px> <feather px>` (overlap 946 px at 1024 wide).
Check every try with `bin/inscheck table/layout.json <try.png> 0 0 514 771` (PF1) or
`… 0 296 514 1067` (PF2): no insert zone may exceed σL\* 6. Inserts, lettering, lamps and arrows are
never painted: the engine draws them. The story runs bottom to top: Marta's map at the flippers turns
into the land itself, across the river and the jungle to the Sun Vault.

**PF1 Playfield, lower half.** Kind `playfield`. 1024×1536 opaque, table y 0–771.
Attach: image 1 `build/art/guide-lower.png` (the layout guide: take every position from it; do not
paint its outlines, grey shapes, hatching or red corner marks).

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
```

**PF2 Playfield, upper half.** Kind `playfield`. 1024×1536 opaque, table y 296–1067.
Attach: image 1 `build/art/guide-upper.png` (positions); image 2 the picked PF1 (continuity: its top
946 px are the same strip of table as the bottom 946 px of this canvas; match colours, shapes and
positions there exactly; take nothing else from it).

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
```

## Backglass

**BG1 Backglass.** Kind `backglass`. 1536×1024 opaque.
Attach: none for the first try; from the second try the best previous try only to keep its palette.

```text
Asset: the backglass, one LANDSCAPE canvas 1536x1024 pixels (aspect 3:2, wider than tall), opaque,
full bleed. Night scene in a jungle river basin, 1934.
- Top band, y 0-230 (the upper 22 percent): calm night sky in night indigo (base RGB 30,28,64, lit
  60,56,112 near the glow, shaded 16,14,36 at the top edge) with a few small stars and nothing else;
  a title is added there in code.
- Right of centre, x 700-1300, y 260-900: the Sun Vault of Tamar-Ke, a stepped sandstone pyramid
  (base RGB 196,150,96, lit 226,188,134, shaded 138,96,58) about 600 px wide and 520 px tall, rising
  out of dense jungle (base RGB 28,92,62, lit 64,138,84, shaded 14,52,38). On its upper face a great
  golden sun disc of concentric rings and stepped rays, about 230 px across, glowing in sun gold (base
  RGB 236,176,48, lit 255,214,110, shaded 176,112,24) with an airbrushed glow that lights the steps
  and the canopy around it.
- Left third, x 120-560, y 330-1024: Marta Quill on a rocky cliff edge in the foreground, three-quarter
  view from behind and to the side, about 640 px tall from boots to cap: brown leather flying cap with
  goggles pushed up, jungle-green flight jacket with brass buttons, khaki trousers, lace-up boots, a
  leather map case on a strap. She looks through a brass theodolite on a wooden tripod toward the
  vault. Her face, in profile, is calm and focused.
- Upper middle, x 560-860, y 240-420: a red mail biplane (base RGB 196,44,36, lit 232,84,62, shaded
  128,24,22) banking toward the vault, about 280 px wingtip to wingtip, its wings lit gold from below.
- Bottom, y 880-1024: the dark river reflecting the golden glow in deep teal (RGB 16,60,72).
Light comes from the sun disc and the moon at the upper left.
Avoid: text or letters anywhere in the painting, a fedora, a whip, a pistol or any gun, a skull, a
rolling boulder, real Maya, Aztec or Egyptian glyphs, any existing film poster composition.
```

## Plastics

**PL1 Plastics sheet.** Kind `plastics`. 1536×1024 opaque.
Attach: the picked BG1, only for palette and the look of Marta and the biplane.

```text
Asset: a sheet of six pinball plastic panels, one LANDSCAPE canvas 1536x1024 pixels (aspect 3:2),
opaque, in a grid of 3 columns by 2 rows of 512x512 px cells. Each cell holds one panel that fills the
cell up to a 16 px margin, with a heavy black key line around its rounded-corner edge and its own
background colour; the margins are flat key-line black RGB 18,16,20. Each panel's subject fills about
70 percent of the panel.
Row 1, left to right: (1) a rope suspension bridge over a misty gorge, wooden planks, sagging ropes,
jungle on both sides, background deep teal RGB 16,60,72; (2) an open wooden crate of dig tools (pick,
shovel, brushes) with a lit hurricane lantern glowing sun gold RGB 236,176,48 on top, background
terracotta RGB 188,84,44; (3) the nose of the red biplane head-on with its spinning propeller blur
and radial engine, biplane red RGB 196,44,36 (lit 232,84,62, shaded 128,24,22), background sky night
indigo RGB 30,28,64.
Row 2: (4) the golden sun disc of concentric rings and stepped rays carved in sandstone, background
sandstone RGB 196,150,96, the disc sun gold (lit 255,214,110, shaded 176,112,24); (5) big jungle leaves
with a red-and-gold parrot made of simple geometric shapes, background jungle green RGB 28,92,62;
(6) a rolled parchment map (RGB 232,214,170) half open with a brass compass lying on it, background
deep teal.
Avoid: text, letters, numbers on the map or the compass dial, a fedora, a whip, a gun, a skull, real
glyphs.
```

**TY1 Toys sheet.** Kind `plastics`. 1536×1024 RGBA with alpha.
Attach: the picked BG1 or PL1, only for palette.

```text
Asset: three cut-out toy faces for the playfield, one LANDSCAPE canvas 1536x1024 pixels (aspect 3:2)
on true alpha transparency, in three equal columns of 512 px; each item centred in its column and
about 400 px tall, with at least 40 px of fully transparent space around it.
(1) The sun disc face of the vault toy: a round stone disc of concentric rings and sixteen stepped rays
with a calm geometric face in the centre, sun gold (base RGB 236,176,48, lit 255,214,110, shaded
176,112,24) on a sandstone rim (RGB 196,150,96), seen straight on.
(2) A cut-out of the red biplane seen from above, wings spread, about 460 px wingtip to wingtip and
360 px nose to tail, biplane red (base RGB 196,44,36, lit 232,84,62, shaded 128,24,22) with cream
struts.
(3) An idol of Tamar-Ke: a small standing stone figure made of stacked stepped blocks with a sun disc
for a head, sandstone with gold inlay, front view, about 400 px tall and 220 px wide.
Alpha zero outside each object, no ground plate, no halo, no checkerboard, no cast shadow, no glow
outside the object.
Avoid: text, a skull, real-world deity or glyph, any gun.
```

## Cabinet

**CB1 Cabinet side.** Kind `cabinet`. 1536×1024 opaque.
Attach: the picked BG1 for palette and motifs.

```text
Asset: the cabinet side panel, one LANDSCAPE canvas 1536x1024 pixels (aspect 3:2), opaque, full bleed.
The panel is a long wedge in reality; paint the art as a flat rectangle: code crops the wedge, so keep
the main subject in the left two thirds and inside y 200-900.
A huge stepped sun disc in sun gold (base RGB 236,176,48, lit 255,214,110, shaded 176,112,24), about
700 px across, centred at x 520, y 560, its stepped rays reaching toward the edges; across it the red
biplane (RGB 196,44,36) in silhouette with a long airbrushed contrail. Behind: night indigo sky (RGB
30,28,64) above a jungle green skyline (RGB 28,92,62). Along the bottom 120 px a band of Tamar-Ke
stepped frets in sandstone (RGB 196,150,96) and terracotta (RGB 188,84,44). Generous calm areas; at
most six colours.
Avoid: text, logos, figures of people, a skull, real glyphs.
```

**CB2 Cabinet front.** Kind `cabinet`. 1536×1024 opaque.
Attach: the picked CB1 for palette and the fret band.

```text
Asset: the cabinet front panel below the coin door, one LANDSCAPE canvas 1536x1024 pixels (aspect
3:2), opaque, full bleed, symmetric about the vertical centre line x 768.
A central rectangle x 568-968, y 300-900 stays plain dark wood brown (RGB 60,38,26) for the coin door
drawn in code. Around it: a symmetric pattern of Tamar-Ke stepped frets and chevron bands in temple
sandstone (base RGB 196,150,96, lit 226,188,134, shaded 138,96,58) and terracotta (base RGB 188,84,44,
shaded 124,50,26) on night indigo (RGB 30,28,64), with a sun disc half rising above the plain
rectangle at the top centre, about 360 px across, in sun gold (RGB 236,176,48).
Avoid: text, figures, real glyphs, any asymmetry.
```

**AP1 Apron.** Kind `cabinet`. 1536×1024 opaque.
Attach: the picked PF1 for palette (the apron sits below its flipper zone).

```text
Asset: the apron, the strip of painted metal below the flippers, one LANDSCAPE canvas 1536x1024 pixels
(aspect 3:2), opaque, full bleed. In the game it is cropped to a strip 1536x330 px, so put everything
inside y 340-670 and keep the rest a calm continuation.
Left third: a parchment card (RGB 232,214,170) at x 60-480, y 380-630, empty, with a thin brown border
(score cards are drawn in code). Right third: a matching empty parchment card at x 1056-1476. Centre:
a stepped sun disc in sun gold (RGB 236,176,48, shaded 176,112,24), about 240 px across, between two
chevron bands, on a deep teal ground (RGB 16,60,72, shaded 8,34,44).
Avoid: text, numbers, rules printed on the cards, screws, figures.
```

## Decals

**BC1 Bumper cap.** Kind `decal`. 1024×1024 RGBA with alpha.
Attach: the picked TY1, only for the sun-face style.

```text
Asset: one round pop-bumper cap decal, a SQUARE canvas 1024x1024 pixels (aspect 1:1) on true alpha
transparency. A single disc 900 px across centred at (512,512): a calm geometric sun face of Tamar-Ke
(two almond eyes, a straight nose, a small mouth, all built from stepped shapes) inside a ring of
sixteen stepped rays, sun gold (base RGB 236,176,48, lit 255,214,110, shaded 176,112,24) on terracotta
(RGB 188,84,44), heavy black key line around the disc and the features. Light from the upper left. It
must read at 7 cm across. Alpha zero outside the disc, no halo, no ground plate, no checkerboard, no
cast shadow.
Avoid: text, a skull face, real deity faces, a frightening expression.
```

**DC1 Decal sheet.** Kind `decal`. 1536×1024 RGBA with alpha.
Attach: the picked PL1 for palette.

```text
Asset: a sheet of eight small decals, one LANDSCAPE canvas 1536x1024 pixels (aspect 3:2) on true alpha
transparency, in a grid of 4 columns by 2 rows of 384x512 px cells; each item centred in its cell and
filling about 70 percent of it, with at least 40 px of transparent space around it.
Row 1: three standup-target faces, tall rounded rectangles 220 px wide and 340 px tall, each a flat
emblem with no letters: (1) a crossed pick and shovel, (2) a hurricane lantern, (3) a trowel over a
dig trench; on parchment (RGB 232,214,170) with a terracotta border (RGB 188,84,44). (4) a drop-target
face, a rounded rectangle 260 px wide and 200 px tall, a sandstone block (RGB 196,150,96) carved with
a stepped sun ray.
Row 2: (5) and (6) two more drop-target faces in the same style with a stepped fret and a chevron;
(7) the spinner front, a flat rectangle 300 px wide and 140 px tall with the red biplane seen from the
side in biplane red (RGB 196,44,36) on sun gold (RGB 236,176,48); (8) the spinner back, the same
rectangle with a stepped sun disc on deep teal (RGB 16,60,72).
Heavy black key line around every item, two-step cel shading, at most four colours per item. Alpha
zero outside each item, no halo, no ground plate, no checkerboard, no cast shadow.
Avoid: letters D, I or G or any text, numbers, real glyphs.
```

## Logo

**LG1 Logo lettering.** Kind `decal`. 1536×1024 RGBA with alpha. The only asset with text. After four
failed tries (misspelt, extra letters, wobbly baselines), stop and set the title in code instead.
Attach: the picked BG1 for palette.

```text
Asset: the game's title lettering, one LANDSCAPE canvas 1536x1024 pixels (aspect 3:2) on true alpha
transparency. Exactly three words on two lines, spelled exactly:
line 1: LOST SUN
line 2: EXPEDITION
Bold chunky 1930s adventure display capitals with stepped, slightly flared serifs inspired by carved
sandstone, every letter the same height per line; line 1 letters about 230 px tall, line 2 letters
about 170 px tall; both lines centred on x 768, the block spanning about 1300 px wide. Fill: sun gold
(base RGB 236,176,48, lit 255,214,110 on the upper half of each letter, shaded 176,112,24 on the lower
half), a 10 px terracotta inline (RGB 188,84,44), and a heavy 16 px key-line black outline (RGB
18,16,20). Behind the O of LOST a small stepped sun disc of the same gold. Straight horizontal
baselines. Alpha zero outside the lettering, no halo, no ground plate, no checkerboard, no cast shadow.
Avoid: any other words, letters or punctuation, misspellings, a subtitle, a fedora, a whip, any
existing film or pinball logo style.
```
