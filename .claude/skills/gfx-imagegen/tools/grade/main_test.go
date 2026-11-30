package main

import (
	"image"
	"image/color"
	"math"
	"testing"
)

// sample is a noisy jungle-green image with a transparent border.
func sample() *image.NRGBA {
	img := image.NewNRGBA(image.Rect(0, 0, 64, 64))
	for y := 0; y < 64; y++ {
		for x := 0; x < 64; x++ {
			if x < 4 || y < 4 {
				img.SetNRGBA(x, y, color.NRGBA{255, 0, 255, 0})
				continue
			}
			v := uint8((x*7 + y*13) % 40)
			img.SetNRGBA(x, y, color.NRGBA{28 + v, 92 + v, 62 + v/2, 255})
		}
	}
	return img
}

func TestRoundTrip(t *testing.T) {
	for _, c := range [][3]float64{{28, 92, 62}, {236, 176, 48}, {18, 16, 20}, {255, 255, 255}} {
		r, g, b := RGB(Lab(c[0], c[1], c[2]))
		if math.Abs(r-c[0]) > 0.5 || math.Abs(g-c[1]) > 0.5 || math.Abs(b-c[2]) > 0.5 {
			t.Errorf("%v -> %.2f %.2f %.2f", c, r, g, b)
		}
	}
}

func TestGradeHitsTargets(t *testing.T) {
	for _, tc := range []struct {
		name     string
		L        float64
		a, b     float64
		contrast float64
	}{
		{"lighter", 60, -20, 8, 1},
		{"darker, more contrast", 35, -30, 12, 1.3},
		{"flatter", 45, -25, 5, 0.5},
	} {
		a, b := tc.a, tc.b
		out, err := Grade(sample(), Opts{L: tc.L, A: &a, B: &b, Contrast: tc.contrast})
		if err != nil {
			t.Fatal(err)
		}
		l, ga, gb, _ := Means(out)
		if math.Abs(l-tc.L) > 0.5 || math.Abs(ga-a) > 0.5 || math.Abs(gb-b) > 0.5 {
			t.Errorf("%s: means L* %.2f a* %.2f b* %.2f, want %g %g %g", tc.name, l, ga, gb, tc.L, a, b)
		}
		if out.NRGBAAt(0, 0).A != 0 {
			t.Errorf("%s: transparent pixel changed", tc.name)
		}
	}
}

func TestContrastScalesSigma(t *testing.T) {
	sigma := func(img *image.NRGBA) float64 {
		m, _, _, n := Means(img)
		s := 0.0
		for i := 0; i < len(img.Pix); i += 4 {
			if img.Pix[i+3] >= 128 {
				L, _, _ := Lab(float64(img.Pix[i]), float64(img.Pix[i+1]), float64(img.Pix[i+2]))
				s += (L - m) * (L - m)
			}
		}
		return math.Sqrt(s / float64(n))
	}
	in := sample()
	out, err := Grade(in, Opts{L: 45, Contrast: 2})
	if err != nil {
		t.Fatal(err)
	}
	if r := sigma(out) / sigma(in); math.Abs(r-2) > 0.15 {
		t.Errorf("sigma ratio %.3f, want about 2", r)
	}
}
