// stitch joins the two playfield halves into one image:
//
//	stitch <lower.png> <upper.png> <out.png> <overlapPx> <featherPx>
//
// Both inputs are first resampled (bilinear) to the lower half's width, keeping their aspect. The
// upper half goes on top (image y runs down, the table's +y runs up); its last overlapPx rows cover
// the same strip of table as the first overlapPx rows of the lower half (overlapPx counts pixels at
// the common width). Inside the overlap a linear cross-fade featherPx tall, centred in the overlap,
// blends from the upper to the lower half. The output is overlapPx shorter than the two heights
// added.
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

func load(path string) (*image.NRGBA, error) {
	f, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	src, err := png.Decode(f)
	if err != nil {
		return nil, fmt.Errorf("%s: %w", path, err)
	}
	b := src.Bounds()
	dst := image.NewNRGBA(image.Rect(0, 0, b.Dx(), b.Dy()))
	for y := 0; y < b.Dy(); y++ {
		for x := 0; x < b.Dx(); x++ {
			dst.SetNRGBA(x, y, color.NRGBAModel.Convert(src.At(b.Min.X+x, b.Min.Y+y)).(color.NRGBA))
		}
	}
	return dst, nil
}

// resize resamples src bilinearly to w x h (pixel centres aligned).
func resize(src *image.NRGBA, w, h int) *image.NRGBA {
	sw, sh := src.Bounds().Dx(), src.Bounds().Dy()
	if sw == w && sh == h {
		return src
	}
	dst := image.NewNRGBA(image.Rect(0, 0, w, h))
	sx, sy := float64(sw)/float64(w), float64(sh)/float64(h)
	for y := 0; y < h; y++ {
		fy := math.Max(0, math.Min(float64(sh-1), (float64(y)+0.5)*sy-0.5))
		y0 := int(fy)
		y1 := min(y0+1, sh-1)
		ty := fy - float64(y0)
		for x := 0; x < w; x++ {
			fx := math.Max(0, math.Min(float64(sw-1), (float64(x)+0.5)*sx-0.5))
			x0 := int(fx)
			x1 := min(x0+1, sw-1)
			tx := fx - float64(x0)
			i00, i10 := src.PixOffset(x0, y0), src.PixOffset(x1, y0)
			i01, i11 := src.PixOffset(x0, y1), src.PixOffset(x1, y1)
			o := dst.PixOffset(x, y)
			for c := 0; c < 4; c++ {
				top := float64(src.Pix[i00+c])*(1-tx) + float64(src.Pix[i10+c])*tx
				bot := float64(src.Pix[i01+c])*(1-tx) + float64(src.Pix[i11+c])*tx
				dst.Pix[o+c] = uint8(math.Round(top*(1-ty) + bot*ty))
			}
		}
	}
	return dst
}

func toWidth(src *image.NRGBA, w int) *image.NRGBA {
	b := src.Bounds()
	h := int(math.Round(float64(b.Dy()) * float64(w) / float64(b.Dx())))
	return resize(src, w, h)
}

// Stitch joins lower and upper (see the package comment).
func Stitch(lower, upper *image.NRGBA, overlap, feather int) (*image.NRGBA, error) {
	w := lower.Bounds().Dx()
	upper = toWidth(upper, w)
	hu, hl := upper.Bounds().Dy(), lower.Bounds().Dy()
	if overlap < 0 || overlap > min(hu, hl) {
		return nil, fmt.Errorf("overlap %d px outside 0..%d", overlap, min(hu, hl))
	}
	if feather < 0 || feather > overlap {
		return nil, fmt.Errorf("feather %d px outside 0..overlap (%d)", feather, overlap)
	}
	h := hu + hl - overlap
	out := image.NewNRGBA(image.Rect(0, 0, w, h))
	lowerTop := hu - overlap // output row of the lower half's first row
	centre := float64(lowerTop) + float64(overlap)/2
	for y := 0; y < h; y++ {
		// weight of the lower half at the centre of output row y
		t := 0.0
		switch {
		case y >= hu:
			t = 1
		case y < lowerTop:
			t = 0
		case feather == 0:
			if float64(y)+0.5 >= centre {
				t = 1
			}
		default:
			t = math.Max(0, math.Min(1, (float64(y)+0.5-(centre-float64(feather)/2))/float64(feather)))
		}
		for x := 0; x < w; x++ {
			o := out.PixOffset(x, y)
			for c := 0; c < 4; c++ {
				var u, l float64
				if t < 1 {
					u = float64(upper.Pix[upper.PixOffset(x, y)+c])
				}
				if t > 0 {
					l = float64(lower.Pix[lower.PixOffset(x, y-lowerTop)+c])
				}
				out.Pix[o+c] = uint8(math.Round(u*(1-t) + l*t))
			}
		}
	}
	return out, nil
}

func main() {
	if len(os.Args) != 6 {
		fmt.Fprintln(os.Stderr, "usage: stitch <lower.png> <upper.png> <out.png> <overlapPx> <featherPx>")
		os.Exit(2)
	}
	overlap, err1 := strconv.Atoi(os.Args[4])
	feather, err2 := strconv.Atoi(os.Args[5])
	if err1 != nil || err2 != nil {
		fmt.Fprintln(os.Stderr, "stitch: overlapPx and featherPx must be integers")
		os.Exit(2)
	}
	lower, err := load(os.Args[1])
	if err != nil {
		fmt.Fprintln(os.Stderr, "stitch:", err)
		os.Exit(1)
	}
	upper, err := load(os.Args[2])
	if err != nil {
		fmt.Fprintln(os.Stderr, "stitch:", err)
		os.Exit(1)
	}
	out, err := Stitch(lower, upper, overlap, feather)
	if err != nil {
		fmt.Fprintln(os.Stderr, "stitch:", err)
		os.Exit(1)
	}
	o, err := os.Create(os.Args[3])
	if err == nil {
		err = png.Encode(o, out)
		if cerr := o.Close(); err == nil {
			err = cerr
		}
	}
	if err != nil {
		fmt.Fprintln(os.Stderr, "stitch:", err)
		os.Exit(1)
	}
	ub := upper.Bounds()
	fmt.Printf("%s %dx%d (lower %dx%d, upper %dx%d resampled to width %d, overlap %d, feather %d)\n",
		os.Args[3], out.Bounds().Dx(), out.Bounds().Dy(), lower.Bounds().Dx(), lower.Bounds().Dy(),
		ub.Dx(), ub.Dy(), lower.Bounds().Dx(), overlap, feather)
}
