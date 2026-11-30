package main

// tile <in.png> <out.png> <nx> <ny> <scale-down>: repeats a period nx×ny and halves it scale-down times.
import (
	"image"
	"image/color"
	"image/png"
	"os"
	"strconv"
)

func main() {
	f, _ := os.Open(os.Args[1])
	src, err := png.Decode(f)
	if err != nil {
		panic(err)
	}
	nx, _ := strconv.Atoi(os.Args[3])
	ny, _ := strconv.Atoi(os.Args[4])
	s, _ := strconv.Atoi(os.Args[5])
	b := src.Bounds()
	w, h := b.Dx()*nx/s, b.Dy()*ny/s
	out := image.NewNRGBA(image.Rect(0, 0, w, h))
	for y := range h {
		for x := range w {
			var r, g, bb uint32
			for j := range s {
				for i := range s {
					c := color.NRGBAModel.Convert(src.At(b.Min.X+(x*s+i)%b.Dx(), b.Min.Y+(y*s+j)%b.Dy())).(color.NRGBA)
					r, g, bb = r+uint32(c.R), g+uint32(c.G), bb+uint32(c.B)
				}
			}
			n := uint32(s * s)
			out.SetNRGBA(x, y, color.NRGBA{uint8(r / n), uint8(g / n), uint8(bb / n), 255})
		}
	}
	o, _ := os.Create(os.Args[2])
	defer o.Close()
	png.Encode(o, out)
}
