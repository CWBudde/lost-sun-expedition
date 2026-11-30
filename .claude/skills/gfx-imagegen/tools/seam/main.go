package main

// seam <in.png>: mean luma and mean absolute neighbour step per column and row at the wrap edges (x=0
// steps to x=w-1) vs. the interior; a tileable image shows edge steps close to the interior ones.
import (
	"fmt"
	"image/png"
	"math"
	"os"
)

func main() {
	f, _ := os.Open(os.Args[1])
	im, err := png.Decode(f)
	if err != nil {
		panic(err)
	}
	b := im.Bounds()
	w, h := b.Dx(), b.Dy()
	lum := func(x, y int) float64 {
		r, g, bb, _ := im.At(b.Min.X+(x%w+w)%w, b.Min.Y+(y%h+h)%h).RGBA()
		return 0.299*float64(r>>8) + 0.587*float64(g>>8) + 0.114*float64(bb>>8)
	}
	col := func(x int) (m, step float64) {
		for y := range h {
			m += lum(x, y)
			step += math.Abs(lum(x, y) - lum(x-1, y))
		}
		return m / float64(h), step / float64(h)
	}
	row := func(y int) (m, step float64) {
		for x := range w {
			m += lum(x, y)
			step += math.Abs(lum(x, y) - lum(x, y-1))
		}
		return m / float64(w), step / float64(w)
	}
	fmt.Println("columns (x: mean, step to x-1)")
	for _, x := range []int{w - 6, w - 4, w - 2, w - 1, 0, 1, 2, 4, 6, w / 4, w / 2, 3 * w / 4} {
		m, s := col(x)
		fmt.Printf("  %4d %.1f %.2f\n", x, m, s)
	}
	fmt.Println("rows")
	for _, y := range []int{h - 3, h - 2, h - 1, 0, 1, 2, 3, h / 4, h / 2, 3 * h / 4} {
		m, s := row(y)
		fmt.Printf("  %4d %.1f %.2f\n", y, m, s)
	}
}
