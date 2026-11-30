// inscheck checks playfield art that claims to cover a rectangle of the table:
//
//	inscheck <layout.json> <art.png> <x0> <y0> <x1> <y1> [-max-sigma 6]
//
// It prints the real canvas size and the implied px/mm in x and y (WARN when they differ by more
// than 2 %), then for every insert keep-clear zone (outline grown by 2 mm) that lies inside the
// rectangle: mean L*, sigma L* and the mean gradient magnitude of L* (L* per px) inside the zone. The
// engine draws inserts on top, so the art under them must be calm. Exits 1 if any zone's sigma L*
// exceeds -max-sigma.
package main

import (
	"fmt"
	"image"
	"image/color"
	"image/png"
	"math"
	"os"
	"strconv"
)

func lin(c float64) float64 {
	c /= 255
	if c <= 0.04045 {
		return c / 12.92
	}
	return math.Pow((c+0.055)/1.055, 2.4)
}

func labF(t float64) float64 {
	if t > 216.0/24389 {
		return math.Cbrt(t)
	}
	return (24389.0/27*t + 16) / 116
}

// lstar is CIELAB L* (D65) of an sRGB colour.
func lstar(r, g, b float64) float64 {
	y := 0.2126*lin(r) + 0.7152*lin(g) + 0.0722*lin(b)
	return 116*labF(y) - 16
}

// ZoneStat is the measurement of one keep-clear zone.
type ZoneStat struct {
	ID            string
	N             int
	MeanL, SigmaL float64
	MeanGrad      float64
	CentrePx      [2]float64
}

// Report is the whole check.
type Report struct {
	W, H       int
	PxPerMmX   float64
	PxPerMmY   float64
	Anisotropy float64
	Zones      []ZoneStat
}

// Check measures img against the layout for the rectangle x0..x1, y0..y1 (mm).
func Check(l *Layout, img image.Image, x0, y0, x1, y1 float64) Report {
	b := img.Bounds()
	w, h := b.Dx(), b.Dy()
	r := Report{W: w, H: h, PxPerMmX: float64(w) / (x1 - x0), PxPerMmY: float64(h) / (y1 - y0)}
	r.Anisotropy = r.PxPerMmX/r.PxPerMmY - 1

	L := make([]float64, w*h)
	for py := 0; py < h; py++ {
		for px := 0; px < w; px++ {
			c := color.NRGBAModel.Convert(img.At(b.Min.X+px, b.Min.Y+py)).(color.NRGBA)
			L[py*w+px] = lstar(float64(c.R), float64(c.G), float64(c.B))
		}
	}
	at := func(px, py int) float64 {
		px = max(0, min(w-1, px))
		py = max(0, min(h-1, py))
		return L[py*w+px]
	}
	for _, z := range l.InsertZones() {
		zx0, zy0, zx1, zy1 := z.Bounds()
		if zx0 < x0 || zx1 > x1 || zy0 < y0 || zy1 > y1 {
			continue // not (fully) inside the rectangle this art covers
		}
		s := ZoneStat{ID: z.ID}
		s.CentrePx = [2]float64{(z.Center[0] - x0) * r.PxPerMmX, (y1 - z.Center[1]) * r.PxPerMmY}
		if !z.Circle {
			cx, cy := (zx0+zx1)/2, (zy0+zy1)/2
			s.CentrePx = [2]float64{(cx - x0) * r.PxPerMmX, (y1 - cy) * r.PxPerMmY}
		}
		px0 := int(math.Floor((zx0 - x0) * r.PxPerMmX))
		px1 := int(math.Ceil((zx1 - x0) * r.PxPerMmX))
		py0 := int(math.Floor((y1 - zy1) * r.PxPerMmY))
		py1 := int(math.Ceil((y1 - zy0) * r.PxPerMmY))
		var sum, sum2, grad float64
		for py := max(0, py0); py <= min(h-1, py1); py++ {
			for px := max(0, px0); px <= min(w-1, px1); px++ {
				p := P{x0 + (float64(px)+0.5)/r.PxPerMmX, y1 - (float64(py)+0.5)/r.PxPerMmY}
				if !z.Contains(p) {
					continue
				}
				v := L[py*w+px]
				sum += v
				sum2 += v * v
				gx := (at(px+1, py) - at(px-1, py)) / 2
				gy := (at(px, py+1) - at(px, py-1)) / 2
				grad += math.Hypot(gx, gy)
				s.N++
			}
		}
		if s.N > 0 {
			n := float64(s.N)
			s.MeanL = sum / n
			s.SigmaL = math.Sqrt(math.Max(0, sum2/n-s.MeanL*s.MeanL))
			s.MeanGrad = grad / n
		}
		r.Zones = append(r.Zones, s)
	}
	return r
}

func main() {
	maxSigma := 6.0
	var pos []string
	args := os.Args[1:]
	for i := 0; i < len(args); i++ {
		if args[i] == "-max-sigma" || args[i] == "--max-sigma" {
			if i+1 >= len(args) {
				usage()
			}
			v, err := strconv.ParseFloat(args[i+1], 64)
			if err != nil {
				usage()
			}
			maxSigma = v
			i++
			continue
		}
		pos = append(pos, args[i])
	}
	if len(pos) != 6 {
		usage()
	}
	var v [4]float64
	for i := range v {
		f, err := strconv.ParseFloat(pos[2+i], 64)
		if err != nil {
			usage()
		}
		v[i] = f
	}
	if v[2] <= v[0] || v[3] <= v[1] {
		fmt.Fprintln(os.Stderr, "inscheck: need x1>x0 and y1>y0")
		os.Exit(2)
	}
	l, err := loadLayout(pos[0])
	if err != nil {
		fmt.Fprintln(os.Stderr, "inscheck:", err)
		os.Exit(2)
	}
	f, err := os.Open(pos[1])
	if err != nil {
		fmt.Fprintln(os.Stderr, "inscheck:", err)
		os.Exit(2)
	}
	img, err := png.Decode(f)
	f.Close()
	if err != nil {
		fmt.Fprintln(os.Stderr, "inscheck:", pos[1], err)
		os.Exit(2)
	}
	r := Check(l, img, v[0], v[1], v[2], v[3])
	fmt.Printf("canvas %dx%d for x %g..%g y %g..%g mm: %.4f px/mm in x, %.4f px/mm in y (%+.2f %%)\n",
		r.W, r.H, v[0], v[2], v[1], v[3], r.PxPerMmX, r.PxPerMmY, 100*r.Anisotropy)
	if math.Abs(r.Anisotropy) > 0.02 {
		fmt.Printf("WARN anisotropic: x and y scales differ by %.1f %% (over 2 %%); the canvas aspect drifted\n", 100*math.Abs(r.Anisotropy))
	}
	fmt.Printf("%-22s %10s %5s %7s %7s %7s  %s\n", "insert", "centre px", "n", "L*", "sL*", "grad", "")
	bad := 0
	for _, z := range r.Zones {
		flag := ""
		if z.SigmaL > maxSigma {
			flag = fmt.Sprintf("BUSY (sL* > %g)", maxSigma)
			bad++
		}
		fmt.Printf("%-22s %4.0f,%-5.0f %5d %7.1f %7.2f %7.2f  %s\n", z.ID, z.CentrePx[0], z.CentrePx[1], z.N, z.MeanL, z.SigmaL, z.MeanGrad, flag)
	}
	fmt.Printf("%d insert zones inside the rectangle, %d busy\n", len(r.Zones), bad)
	if bad > 0 {
		os.Exit(1)
	}
}

func usage() {
	fmt.Fprintln(os.Stderr, "usage: inscheck <layout.json> <art.png> <x0> <y0> <x1> <y1> [-max-sigma 6]")
	os.Exit(2)
}
