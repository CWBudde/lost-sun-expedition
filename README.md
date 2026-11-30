# Lost Sun Expedition

An original 3D pinball table for the browser: a 1930s expedition to the Sun Vault of Tamar-Ke.
TypeScript and three.js, with a custom deterministic 2.5D physics engine (2000 steps/s), full rules
(missions, ball lock, multiball, wizard mode), a dot-matrix display, synthesised sound and music.

Play: <https://cwbudde.github.io/lost-sun-expedition/>

## Controls

| Action | Keyboard | Touch | Gamepad |
| --- | --- | --- | --- |
| Start | Enter | tap | A |
| Flippers | left / right Shift, or Z and / | left / right half of the screen | shoulder buttons or triggers |
| Plunger | Space or Enter (hold and release) | right half (hold and release) | A |
| Nudge | X, period, arrow up | swipe up | X, B, Y |
| Camera (landscape) | C | button, top right | — |

`?debug=1` adds a 2D collider view and physics sliders; `?q=low` or `?q=high` forces a quality tier;
`?cam=fixed` or `?cam=follow` picks the camera.

## Development

Needs [bun](https://bun.sh) and [just](https://github.com/casey/just).

```sh
bun install
just dev      # dev server
just check    # lint and type check
just test     # unit tests
just e2e      # browser smoke test
```

Table geometry lives in `src/table/tables/expedition.ts`; rules are described in
`docs/table-design.md`. Sound effects are rendered by `tools/sfxgen` (Go). Artwork is generated; the
prompts and the pinned masters are in `art/`.
