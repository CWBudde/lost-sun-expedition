package main

import (
	"image"
	"image/color"
	"testing"
)

func fillRect(img *image.NRGBA, r image.Rectangle, c color.NRGBA) {
	for y := r.Min.Y; y < r.Max.Y; y++ {
		for x := r.Min.X; x < r.Max.X; x++ {
			img.SetNRGBA(x, y, c)
		}
	}
}

func TestCutSyntheticSheet(t *testing.T) {
	img := image.NewNRGBA(image.Rect(0, 0, 200, 120))
	// Haze over the whole sheet (alpha 20) must not glue the items together.
	fillRect(img, img.Bounds(), color.NRGBA{200, 200, 200, 20})
	red := color.NRGBA{255, 0, 0, 255}
	fillRect(img, image.Rect(120, 10, 160, 40), red)   // row 1, right (starts higher)
	fillRect(img, image.Rect(10, 15, 50, 45), red)     // row 1, left
	fillRect(img, image.Rect(60, 70, 100, 110), red)   // row 2
	fillRect(img, image.Rect(180, 100, 184, 104), red) // speck, 16 px
	items, labels := Cut(img, 32, 100)
	if len(items) != 3 {
		t.Fatalf("got %d items, want 3: %+v", len(items), items)
	}
	want := []image.Rectangle{
		image.Rect(10, 15, 50, 45),
		image.Rect(120, 10, 160, 40),
		image.Rect(60, 70, 100, 110),
	}
	for i, it := range items {
		if it.Box != want[i] {
			t.Errorf("item %d box %v, want %v", i+1, it.Box, want[i])
		}
		if it.Area != it.Box.Dx()*it.Box.Dy() {
			t.Errorf("item %d area %d", i+1, it.Area)
		}
	}
	out := Extract(img, labels, items[0])
	if out.Bounds().Dx() != 40 || out.Bounds().Dy() != 30 {
		t.Errorf("extract size %v", out.Bounds())
	}
	if out.NRGBAAt(0, 0) != red {
		t.Errorf("extract pixel %v", out.NRGBAAt(0, 0))
	}
}

func TestExtractDropsNeighbourPixelsInBox(t *testing.T) {
	img := image.NewNRGBA(image.Rect(0, 0, 60, 60))
	c := color.NRGBA{0, 0, 255, 255}
	// An L shape whose box contains a separate small square.
	fillRect(img, image.Rect(0, 0, 50, 10), c)
	fillRect(img, image.Rect(0, 0, 10, 50), c)
	fillRect(img, image.Rect(30, 30, 45, 45), c)
	items, labels := Cut(img, 32, 50)
	if len(items) != 2 {
		t.Fatalf("got %d items", len(items))
	}
	out := Extract(img, labels, items[0])
	if a := out.NRGBAAt(35, 35).A; a != 0 {
		t.Errorf("neighbour square leaked into the L item (alpha %d)", a)
	}
}
