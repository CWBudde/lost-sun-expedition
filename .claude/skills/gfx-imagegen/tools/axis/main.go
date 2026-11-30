// axis <in.png> [pxPerLogical]: principal axis of alpha>=128, its angle, extent along and across,
// alpha haze (0<a<32) fraction, and the mean RGB of the solid part.
package main

import (
	"fmt"
	"image/png"
	"math"
	"os"
	"strconv"
)

func main() {
	f, _ := os.Open(os.Args[1])
	im, err := png.Decode(f)
	if err != nil {
		panic(err)
	}
	b := im.Bounds()
	scale := float64(b.Dx()) / 96
	if len(os.Args) > 2 {
		scale, _ = strconv.ParseFloat(os.Args[2], 64)
	}
	var n, sx, sy, sxx, syy, sxy, haze, zero, sr, sg, sb float64
	type pt struct{ x, y float64 }
	var pts []pt
	for y := b.Min.Y; y < b.Max.Y; y++ {
		for x := b.Min.X; x < b.Max.X; x++ {
			r, g, bb, a := im.At(x, y).RGBA()
			a8 := a >> 8
			switch {
			case a8 == 0:
				zero++
			case a8 < 32:
				haze++
			}
			if a8 >= 128 {
				fx, fy := float64(x), float64(y)
				n++
				sx += fx
				sy += fy
				sxx += fx * fx
				syy += fy * fy
				sxy += fx * fy
				pts = append(pts, pt{fx, fy})
				sr += float64(r>>8) * 255 / float64(a8)
				sg += float64(g>>8) * 255 / float64(a8)
				sb += float64(bb>>8) * 255 / float64(a8)
			}
		}
	}
	mx, my := sx/n, sy/n
	cxx, cyy, cxy := sxx/n-mx*mx, syy/n-my*my, sxy/n-mx*my
	th := 0.5 * math.Atan2(2*cxy, cxx-cyy)
	ux, uy := math.Cos(th), math.Sin(th)
	lo, hi, clo, chi := math.Inf(1), math.Inf(-1), math.Inf(1), math.Inf(-1)
	for _, p := range pts {
		u := (p.x-mx)*ux + (p.y-my)*uy
		v := -(p.x-mx)*uy + (p.y-my)*ux
		lo, hi = math.Min(lo, u), math.Max(hi, u)
		clo, chi = math.Min(clo, v), math.Max(chi, v)
	}
	// angle measured as screen degrees from horizontal, counter-clockwise positive (y up)
	deg := -th * 180 / math.Pi
	total := float64(b.Dx() * b.Dy())
	fmt.Printf("%dx%d centre (%.0f,%.0f) axis %.1f° along %.0f px (%.1f logical) across %.0f px (%.1f logical) solid %.1f%% zero %.1f%% haze %.2f%% rgb %.0f,%.0f,%.0f\n",
		b.Dx(), b.Dy(), mx, my, deg, hi-lo, (hi-lo)/scale, chi-clo, (chi-clo)/scale, 100*n/total, 100*zero/total, 100*haze/total, sr/n, sg/n, sb/n)
}
