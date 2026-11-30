package main

import (
	"image/color"
	"os"
	"path/filepath"
	"testing"
)

const tiny = `{
  "name": "tiny", "layoutVersion": 3, "width": 100, "height": 100,
  "elements": [
    {"id": "w", "kind": "wall", "pts": [[10, 10], [10, 90]], "material": "wood"},
    {"id": "p", "kind": "post", "center": [80, 80], "radius": 5, "material": "rubber"},
    {"id": "i", "kind": "insert", "center": [50, 50], "shape": "circle", "size": [10, 10], "rotDeg": 0, "color": "#fff", "lamp": "lamp.x"},
    {"id": "r", "kind": "rampSurface", "layer": 1, "path": [[30, 20], [30, 40]], "heights": [0, 20], "halfWidth": 6}
  ]
}`

func TestRenderTiny(t *testing.T) {
	path := filepath.Join(t.TempDir(), "layout.json")
	if err := os.WriteFile(path, []byte(tiny), 0o644); err != nil {
		t.Fatal(err)
	}
	l, err := loadLayout(path)
	if err != nil {
		t.Fatal(err)
	}
	img := Render(l, 0, 0, 100, 100, 2)
	if b := img.Bounds(); b.Dx() != 200 || b.Dy() != 200 {
		t.Fatalf("size %v, want 200x200", b)
	}
	at := func(xmm, ymm float64) color.RGBA {
		// pixel whose centre is at table (xmm, ymm); image y runs down.
		return img.RGBAAt(int(xmm*2), int((100-ymm)*2))
	}
	cases := []struct {
		name string
		x, y float64
		want color.RGBA
	}{
		{"wall", 10, 50, black},
		{"post outline right side (upper half of the image)", 85, 80, black},
		{"inside post", 80, 80, white},
		{"insert centre", 50, 50, keep},
		{"insert grown by 2 mm", 56.5, 50, keep},
		{"outside insert pad", 58, 50, white},
		{"empty ground", 70, 30, white},
		{"mirror of the post is empty", 85, 20, white},
	}
	for _, c := range cases {
		if got := at(c.x, c.y); got != c.want {
			t.Errorf("%s at (%g,%g): got %v, want %v", c.name, c.x, c.y, got, c.want)
		}
	}
	if got := img.RGBAAt(1, 1); got != cropRed {
		t.Errorf("top-left crop mark: got %v", got)
	}
	if got := img.RGBAAt(198, 198); got != cropRed {
		t.Errorf("bottom-right crop mark: got %v", got)
	}
	hatched := 0
	for py := int((100 - 38) * 2); py < int((100-22)*2); py++ {
		for px := int(26 * 2); px < int(34*2); px++ {
			if img.RGBAAt(px, py) == hatchC {
				hatched++
			}
		}
	}
	if hatched == 0 {
		t.Error("no hatching under the ramp")
	}
}

func TestDrainZoneBetweenFlipperTips(t *testing.T) {
	l := &Layout{Width: 100, Height: 100, Elements: []Elem{
		{ID: "d", Kind: "drain", A: &P{0, 5}, B: &P{100, 5}},
		{ID: "fl", Kind: "flipper", Pivot: &P{20, 30}, Length: 20, RestDeg: 0, Action: "flipL"},
		{ID: "fr", Kind: "flipper", Pivot: &P{80, 30}, Length: 20, RestDeg: 180, Action: "flipR"},
	}}
	z, ok := l.DrainZone()
	if !ok {
		t.Fatal("no drain zone")
	}
	if !z.Contains(P{50, 15}) || z.Contains(P{10, 15}) || z.Contains(P{50, 40}) {
		t.Errorf("drain zone %v wrong", z.Poly)
	}
}
