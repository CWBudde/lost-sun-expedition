package main

import (
	"image"
	"image/color"
	"math"
	"testing"
)

func layoutOneInsert() *Layout {
	c := P{50, 50}
	c2 := P{50, 150} // outside the checked rectangle: must be skipped
	return &Layout{Width: 100, Height: 200, Elements: []Elem{
		{ID: "in", Kind: "insert", Center: &c, Shape: "circle", Size: [2]float64{10, 10}},
		{ID: "out", Kind: "insert", Center: &c2, Shape: "circle", Size: [2]float64{10, 10}},
	}}
}

func flat(w, h int, v uint8) *image.NRGBA {
	img := image.NewNRGBA(image.Rect(0, 0, w, h))
	for i := 0; i < len(img.Pix); i += 4 {
		img.Pix[i], img.Pix[i+1], img.Pix[i+2], img.Pix[i+3] = v, v, v, 255
	}
	return img
}

func TestFlatArtIsCalm(t *testing.T) {
	r := Check(layoutOneInsert(), flat(200, 200, 128), 0, 0, 100, 100)
	if r.W != 200 || r.H != 200 || r.PxPerMmX != 2 || r.PxPerMmY != 2 || r.Anisotropy != 0 {
		t.Fatalf("scale: %+v", r)
	}
	if len(r.Zones) != 1 || r.Zones[0].ID != "in" {
		t.Fatalf("zones: %+v", r.Zones)
	}
	z := r.Zones[0]
	// Circle of radius 7 mm (5 + 2 pad) at 2 px/mm: about pi*14^2 = 616 px.
	if z.N < 550 || z.N > 680 {
		t.Errorf("zone pixel count %d", z.N)
	}
	if z.SigmaL > 1e-3 || z.MeanGrad > 1e-9 {
		t.Errorf("flat art: sigma %g grad %g", z.SigmaL, z.MeanGrad)
	}
	if math.Abs(z.MeanL-lstar(128, 128, 128)) > 1e-9 {
		t.Errorf("mean L* %g", z.MeanL)
	}
	if z.CentrePx != [2]float64{100, 100} {
		t.Errorf("centre px %v", z.CentrePx)
	}
}

func TestBusyArtUnderInsertIsFlagged(t *testing.T) {
	img := flat(200, 200, 128)
	for y := 0; y < 200; y++ {
		for x := 0; x < 200; x++ {
			if (x/2+y/2)%2 == 0 {
				img.SetNRGBA(x, y, color.NRGBA{30, 30, 30, 255})
			}
		}
	}
	z := Check(layoutOneInsert(), img, 0, 0, 100, 100).Zones[0]
	if z.SigmaL < 6 || z.MeanGrad < 1 {
		t.Errorf("checkerboard: sigma %g grad %g, want busy", z.SigmaL, z.MeanGrad)
	}
}

func TestAnisotropy(t *testing.T) {
	r := Check(layoutOneInsert(), flat(200, 220, 128), 0, 0, 100, 100)
	if math.Abs(r.Anisotropy-(2.0/2.2-1)) > 1e-9 {
		t.Errorf("anisotropy %g", r.Anisotropy)
	}
}
