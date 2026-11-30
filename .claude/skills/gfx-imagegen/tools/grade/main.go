// grade moves an image's colour to targets in CIELAB instead of re-prompting for a colour drift:
//
//	grade <in.png> <out.png> -L <target mean L*> [-a <a*>] [-b <b*>] [-contrast <factor>]
//
// Means are taken over opaque pixels (alpha >= 128). Every pixel with alpha > 0 gets
// L' = L*target + (L - mean L*) * contrast, and a*, b* shifted by (target - mean) when -a/-b are
// given; alpha is kept. Because clipping to sRGB moves the means, the offsets are corrected
// iteratively until the output means are within 0.1 of the targets (at most 12 passes). Prints the
// means before and after.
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

const (
	xn, zn = 0.95047, 1.08883
	eps    = 216.0 / 24389
	kappa  = 24389.0 / 27
)

func lin(c float64) float64 {
	c /= 255
	if c <= 0.04045 {
		return c / 12.92
	}
	return math.Pow((c+0.055)/1.055, 2.4)
}

func gam(v float64) float64 {
	if v <= 0.0031308 {
		v *= 12.92
	} else {
		v = 1.055*math.Pow(v, 1/2.4) - 0.055
	}
	return math.Max(0, math.Min(255, v*255))
}

func f(t float64) float64 {
	if t > eps {
		return math.Cbrt(t)
	}
	return (kappa*t + 16) / 116
}

func finv(t float64) float64 {
	if t3 := t * t * t; t3 > eps {
		return t3
	}
	return (116*t - 16) / kappa
}

// Lab is CIELAB (D65) of an sRGB colour (0..255 channels).
func Lab(r, g, b float64) (float64, float64, float64) {
	R, G, B := lin(r), lin(g), lin(b)
	x := (0.4124*R + 0.3576*G + 0.1805*B) / xn
	y := 0.2126*R + 0.7152*G + 0.0722*B
	z := (0.0193*R + 0.1192*G + 0.9505*B) / zn
	fx, fy, fz := f(x), f(y), f(z)
	return 116*fy - 16, 500 * (fx - fy), 200 * (fy - fz)
}

// RGB is the inverse of Lab, clipped to 0..255.
func RGB(L, a, b float64) (float64, float64, float64) {
	fy := (L + 16) / 116
	fx, fz := fy+a/500, fy-b/200
	x, y, z := finv(fx)*xn, finv(fy), finv(fz)*zn
	R := 3.2406*x - 1.5372*y - 0.4986*z
	G := -0.9689*x + 1.8758*y + 0.0415*z
	B := 0.0557*x - 0.2040*y + 1.0570*z
	return gam(R), gam(G), gam(B)
}

// Opts are the grading targets; nil means "keep".
type Opts struct {
	L        float64
	A, B     *float64
	Contrast float64
}

// Means returns the mean L*, a*, b* of pixels with alpha >= 128 and their count.
func Means(img *image.NRGBA) (l, a, b float64, n int) {
	for i := 0; i < len(img.Pix); i += 4 {
		if img.Pix[i+3] < 128 {
			continue
		}
		L, A, B := Lab(float64(img.Pix[i]), float64(img.Pix[i+1]), float64(img.Pix[i+2]))
		l, a, b, n = l+L, a+A, b+B, n+1
	}
	if n > 0 {
		l, a, b = l/float64(n), a/float64(n), b/float64(n)
	}
	return
}

// Grade applies o to img and returns the result.
func Grade(img *image.NRGBA, o Opts) (*image.NRGBA, error) {
	ml, ma, mb, n := Means(img)
	if n == 0 {
		return nil, fmt.Errorf("no opaque pixels")
	}
	type px struct{ l, a, b float64 }
	src := make([]px, len(img.Pix)/4)
	for i := range src {
		p := img.Pix[i*4 : i*4+3]
		L, A, B := Lab(float64(p[0]), float64(p[1]), float64(p[2]))
		src[i] = px{L, A, B}
	}
	da, db := 0.0, 0.0
	if o.A != nil {
		da = *o.A - ma
	}
	if o.B != nil {
		db = *o.B - mb
	}
	out := image.NewNRGBA(img.Bounds())
	offset := o.L
	for pass := 0; pass < 12; pass++ {
		for i, s := range src {
			al := img.Pix[i*4+3]
			if al == 0 {
				continue
			}
			L := math.Max(0, math.Min(100, offset+(s.l-ml)*o.Contrast))
			r, g, b := RGB(L, s.a+da, s.b+db)
			copy(out.Pix[i*4:i*4+4], []uint8{uint8(math.Round(r)), uint8(math.Round(g)), uint8(math.Round(b)), al})
		}
		gl, ga, gb, _ := Means(out)
		done := math.Abs(gl-o.L) < 0.1
		offset += o.L - gl
		if o.A != nil {
			done = done && math.Abs(ga-*o.A) < 0.1
			da += *o.A - ga
		}
		if o.B != nil {
			done = done && math.Abs(gb-*o.B) < 0.1
			db += *o.B - gb
		}
		if done {
			break
		}
	}
	return out, nil
}

func main() {
	var pos []string
	o := Opts{L: math.NaN(), Contrast: 1}
	args := os.Args[1:]
	for i := 0; i < len(args); i++ {
		switch args[i] {
		case "-L", "-a", "-b", "-contrast":
			if i+1 >= len(args) {
				usage()
			}
			v, err := strconv.ParseFloat(args[i+1], 64)
			if err != nil {
				usage()
			}
			switch args[i] {
			case "-L":
				o.L = v
			case "-a":
				o.A = &v
			case "-b":
				o.B = &v
			case "-contrast":
				o.Contrast = v
			}
			i++
		default:
			pos = append(pos, args[i])
		}
	}
	if len(pos) != 2 || math.IsNaN(o.L) || o.L < 0 || o.L > 100 || o.Contrast <= 0 {
		usage()
	}
	fi, err := os.Open(pos[0])
	if err != nil {
		fail(err)
	}
	src, err := png.Decode(fi)
	fi.Close()
	if err != nil {
		fail(fmt.Errorf("%s: %w", pos[0], err))
	}
	b := src.Bounds()
	img := image.NewNRGBA(image.Rect(0, 0, b.Dx(), b.Dy()))
	for y := 0; y < b.Dy(); y++ {
		for x := 0; x < b.Dx(); x++ {
			img.SetNRGBA(x, y, color.NRGBAModel.Convert(src.At(b.Min.X+x, b.Min.Y+y)).(color.NRGBA))
		}
	}
	l0, a0, b0, _ := Means(img)
	out, err := Grade(img, o)
	if err != nil {
		fail(err)
	}
	fo, err := os.Create(pos[1])
	if err == nil {
		err = png.Encode(fo, out)
		if cerr := fo.Close(); err == nil {
			err = cerr
		}
	}
	if err != nil {
		fail(err)
	}
	l1, a1, b1, _ := Means(out)
	fmt.Printf("before L* %.2f a* %.2f b* %.2f\nafter  L* %.2f a* %.2f b* %.2f (contrast %g) -> %s\n",
		l0, a0, b0, l1, a1, b1, o.Contrast, pos[1])
	if math.Abs(l1-o.L) > 0.5 || (o.A != nil && math.Abs(a1-*o.A) > 0.5) || (o.B != nil && math.Abs(b1-*o.B) > 0.5) {
		fmt.Println("WARN a target is out of sRGB gamut for this image (clipped); lower the contrast or the chroma")
	}
}

func usage() {
	fmt.Fprintln(os.Stderr, "usage: grade <in.png> <out.png> -L <target mean L*> [-a <a*>] [-b <b*>] [-contrast <factor>]")
	os.Exit(2)
}

func fail(err error) {
	fmt.Fprintln(os.Stderr, "grade:", err)
	os.Exit(1)
}
