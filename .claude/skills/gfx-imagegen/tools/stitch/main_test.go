package main

import (
	"image"
	"image/color"
	"testing"
)

// gradient is w x h with a vertical ramp (value v(y)) and a weak horizontal one in green.
func gradient(w, h int, v func(y int) float64) *image.NRGBA {
	img := image.NewNRGBA(image.Rect(0, 0, w, h))
	for y := 0; y < h; y++ {
		for x := 0; x < w; x++ {
			img.SetNRGBA(x, y, color.NRGBA{uint8(v(y) + 0.5), uint8(x), 100, 255})
		}
	}
	return img
}

func crop(src *image.NRGBA, y0, y1 int) *image.NRGBA {
	return src.SubImage(image.Rect(0, y0, src.Bounds().Dx(), y1)).(*image.NRGBA)
}

func copyOf(src *image.NRGBA) *image.NRGBA {
	b := src.Bounds()
	dst := image.NewNRGBA(image.Rect(0, 0, b.Dx(), b.Dy()))
	for y := 0; y < b.Dy(); y++ {
		for x := 0; x < b.Dx(); x++ {
			dst.SetNRGBA(x, y, src.NRGBAAt(b.Min.X+x, b.Min.Y+y))
		}
	}
	return dst
}

func assertClose(t *testing.T, got, want *image.NRGBA) {
	t.Helper()
	if got.Bounds() != want.Bounds() {
		t.Fatalf("size %v, want %v", got.Bounds(), want.Bounds())
	}
	worst := 0
	for i := range want.Pix {
		d := int(got.Pix[i]) - int(want.Pix[i])
		if d < 0 {
			d = -d
		}
		worst = max(worst, d)
	}
	if worst > 1 {
		t.Errorf("max difference %d levels, want <= 1", worst)
	}
}

func TestStitchReproducesGradient(t *testing.T) {
	full := gradient(50, 100, func(y int) float64 { return 2 * float64(y) })
	upper := copyOf(crop(full, 0, 60))
	lower := copyOf(crop(full, 40, 100))
	got, err := Stitch(lower, upper, 20, 10)
	if err != nil {
		t.Fatal(err)
	}
	assertClose(t, got, full)
}

func TestStitchResamplesUpperToLowerWidth(t *testing.T) {
	full := gradient(50, 100, func(y int) float64 { return 2 * float64(y) })
	// The upper half delivered at twice the resolution: rows 0..59 of a 100x200 version.
	big := image.NewNRGBA(image.Rect(0, 0, 100, 120))
	for y := 0; y < 120; y++ {
		for x := 0; x < 100; x++ {
			big.SetNRGBA(x, y, color.NRGBA{uint8(y), uint8(x / 2), 100, 255})
		}
	}
	lower := copyOf(crop(full, 40, 100))
	got, err := Stitch(lower, big, 20, 20)
	if err != nil {
		t.Fatal(err)
	}
	assertClose(t, got, full)
}

func TestStitchRejectsBadOverlap(t *testing.T) {
	a := gradient(10, 10, func(int) float64 { return 0 })
	if _, err := Stitch(a, a, 11, 0); err == nil {
		t.Error("overlap larger than an image accepted")
	}
	if _, err := Stitch(a, a, 4, 5); err == nil {
		t.Error("feather larger than the overlap accepted")
	}
}
