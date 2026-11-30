// cutsheet splits a transparent sheet (toys, decals) into its items:
//
//	cutsheet <sheet.png> <outDir> [-alpha 32] [-min-area 400]
//
// Pixels with alpha below -alpha are haze and become fully transparent. The rest is split into
// 8-connected components; components under -min-area pixels are dropped as specks. Each item is
// written tight-cropped as <outDir>/item-NN.png in reading order (rows top to bottom, then left to
// right; an item joins a row when its vertical centre lies inside the row's span), keeping only its
// own pixels. Prints index, bbox (x y w h) and area per item.
package main

import (
	"fmt"
	"image"
	"image/color"
	"image/png"
	"os"
	"path/filepath"
	"sort"
	"strconv"
)

// Item is one connected component.
type Item struct {
	Label int
	Box   image.Rectangle
	Area  int
}

// Cut labels img and returns the kept items in reading order plus the label map (w*h, 0 = none).
func Cut(img *image.NRGBA, alpha uint8, minArea int) ([]Item, []int) {
	b := img.Bounds()
	w, h := b.Dx(), b.Dy()
	labels := make([]int, w*h)
	solid := func(x, y int) bool { return img.NRGBAAt(b.Min.X+x, b.Min.Y+y).A >= alpha }
	var items []Item
	next := 0
	stack := make([]int, 0, 1024)
	for y := 0; y < h; y++ {
		for x := 0; x < w; x++ {
			if labels[y*w+x] != 0 || !solid(x, y) {
				continue
			}
			next++
			it := Item{Label: next, Box: image.Rect(x, y, x+1, y+1)}
			labels[y*w+x] = next
			stack = append(stack[:0], y*w+x)
			for len(stack) > 0 {
				i := stack[len(stack)-1]
				stack = stack[:len(stack)-1]
				cx, cy := i%w, i/w
				it.Area++
				it.Box = it.Box.Union(image.Rect(cx, cy, cx+1, cy+1))
				for dy := -1; dy <= 1; dy++ {
					for dx := -1; dx <= 1; dx++ {
						nx, ny := cx+dx, cy+dy
						if nx < 0 || ny < 0 || nx >= w || ny >= h || labels[ny*w+nx] != 0 || !solid(nx, ny) {
							continue
						}
						labels[ny*w+nx] = next
						stack = append(stack, ny*w+nx)
					}
				}
			}
			if it.Area >= minArea {
				items = append(items, it)
			}
		}
	}
	return readingOrder(items), labels
}

func readingOrder(items []Item) []Item {
	sort.Slice(items, func(i, j int) bool { return items[i].Box.Min.Y < items[j].Box.Min.Y })
	var rows [][]Item
	var rowMin, rowMax int
	for _, it := range items {
		cy := (it.Box.Min.Y + it.Box.Max.Y) / 2
		if len(rows) > 0 && cy >= rowMin && cy < rowMax {
			rows[len(rows)-1] = append(rows[len(rows)-1], it)
			rowMax = max(rowMax, it.Box.Max.Y)
			continue
		}
		rows = append(rows, []Item{it})
		rowMin, rowMax = it.Box.Min.Y, it.Box.Max.Y
	}
	out := make([]Item, 0, len(items))
	for _, r := range rows {
		sort.Slice(r, func(i, j int) bool { return r[i].Box.Min.X < r[j].Box.Min.X })
		out = append(out, r...)
	}
	return out
}

// Extract returns the item's own pixels, tight-cropped, everything else transparent.
func Extract(img *image.NRGBA, labels []int, it Item) *image.NRGBA {
	b := img.Bounds()
	w := b.Dx()
	out := image.NewNRGBA(image.Rect(0, 0, it.Box.Dx(), it.Box.Dy()))
	for y := it.Box.Min.Y; y < it.Box.Max.Y; y++ {
		for x := it.Box.Min.X; x < it.Box.Max.X; x++ {
			if labels[y*w+x] == it.Label {
				out.SetNRGBA(x-it.Box.Min.X, y-it.Box.Min.Y, img.NRGBAAt(b.Min.X+x, b.Min.Y+y))
			}
		}
	}
	return out
}

func main() {
	alpha, minArea := 32, 400
	var pos []string
	args := os.Args[1:]
	for i := 0; i < len(args); i++ {
		switch args[i] {
		case "-alpha", "-min-area":
			if i+1 >= len(args) {
				usage()
			}
			v, err := strconv.Atoi(args[i+1])
			if err != nil || v < 0 {
				usage()
			}
			if args[i] == "-alpha" {
				alpha = min(v, 255)
			} else {
				minArea = v
			}
			i++
		default:
			pos = append(pos, args[i])
		}
	}
	if len(pos) != 2 {
		usage()
	}
	f, err := os.Open(pos[0])
	if err != nil {
		fail(err)
	}
	src, err := png.Decode(f)
	f.Close()
	if err != nil {
		fail(fmt.Errorf("%s: %w", pos[0], err))
	}
	sb := src.Bounds()
	img := image.NewNRGBA(image.Rect(0, 0, sb.Dx(), sb.Dy()))
	opaque := true
	for y := 0; y < sb.Dy(); y++ {
		for x := 0; x < sb.Dx(); x++ {
			c := color.NRGBAModel.Convert(src.At(sb.Min.X+x, sb.Min.Y+y)).(color.NRGBA)
			if c.A < 255 {
				opaque = false
			}
			img.SetNRGBA(x, y, c)
		}
	}
	if opaque {
		fmt.Fprintln(os.Stderr, "WARN the sheet has no transparency; it will come out as one item")
	}
	items, labels := Cut(img, uint8(alpha), minArea)
	if err := os.MkdirAll(pos[1], 0o755); err != nil {
		fail(err)
	}
	fmt.Printf("%-5s %6s %6s %6s %6s %8s  %s\n", "index", "x", "y", "w", "h", "area", "file")
	for i, it := range items {
		name := filepath.Join(pos[1], fmt.Sprintf("item-%02d.png", i+1))
		o, err := os.Create(name)
		if err == nil {
			err = png.Encode(o, Extract(img, labels, it))
			if cerr := o.Close(); err == nil {
				err = cerr
			}
		}
		if err != nil {
			fail(err)
		}
		fmt.Printf("%-5d %6d %6d %6d %6d %8d  %s\n", i+1, it.Box.Min.X, it.Box.Min.Y, it.Box.Dx(), it.Box.Dy(), it.Area, name)
	}
	fmt.Printf("%d items (alpha >= %d, area >= %d px)\n", len(items), alpha, minArea)
}

func usage() {
	fmt.Fprintln(os.Stderr, "usage: cutsheet <sheet.png> <outDir> [-alpha 32] [-min-area 400]")
	os.Exit(2)
}

func fail(err error) {
	fmt.Fprintln(os.Stderr, "cutsheet:", err)
	os.Exit(1)
}
