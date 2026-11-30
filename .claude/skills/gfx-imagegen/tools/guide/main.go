// guide renders the layout-guide image for a rectangle of the table, the attachment that tells the
// image generator where the playfield art must leave room:
//
//	guide <layout.json> <out.png> <x0> <y0> <x1> <y1> <pxPerMm>
//
// x0 y0 x1 y1 are table mm (y up-table); the image is (x1-x0)*pxPerMm by (y1-y0)*pxPerMm with image
// y down, so the flippers end up at the bottom. White ground; black 2 px outlines of every collider
// (walls, arcs, posts, bumpers, slings, standups, drop targets, gates, spinners, saucers, flippers at
// rest; ramp walls too); mid-grey filled keep-clear shapes for every insert (outline grown by 2 mm),
// saucer and the drain gap; light-grey hatching under ramps, wire rails and plastics; red L-shaped
// crop marks in the four corners.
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

var (
	white   = color.RGBA{255, 255, 255, 255}
	black   = color.RGBA{0, 0, 0, 255}
	keep    = color.RGBA{128, 128, 128, 255}
	hatchC  = color.RGBA{185, 185, 185, 255}
	cropRed = color.RGBA{230, 0, 0, 255}
)

// wireHalfWidth is the half width of the strip hatched under a wire rail (mm).
const wireHalfWidth = 8.0

// Canvas maps table mm to image pixels.
type Canvas struct {
	img            *image.RGBA
	x0, y0, x1, y1 float64
	ppm            float64
}

func newCanvas(x0, y0, x1, y1, ppm float64) *Canvas {
	w := int(math.Round((x1 - x0) * ppm))
	h := int(math.Round((y1 - y0) * ppm))
	img := image.NewRGBA(image.Rect(0, 0, w, h))
	for i := 0; i < len(img.Pix); i += 4 {
		img.Pix[i], img.Pix[i+1], img.Pix[i+2], img.Pix[i+3] = 255, 255, 255, 255
	}
	return &Canvas{img: img, x0: x0, y0: y0, x1: x1, y1: y1, ppm: ppm}
}

// mm is the table point at the centre of pixel (px, py).
func (c *Canvas) mm(px, py int) P {
	return P{c.x0 + (float64(px)+0.5)/c.ppm, c.y1 - (float64(py)+0.5)/c.ppm}
}

// each calls f for every pixel whose centre lies in the mm box (grown by one pixel).
func (c *Canvas) each(bx0, by0, bx1, by1 float64, f func(px, py int, p P)) {
	g := 1 / c.ppm
	px0 := int(math.Floor((bx0 - g - c.x0) * c.ppm))
	px1 := int(math.Ceil((bx1 + g - c.x0) * c.ppm))
	py0 := int(math.Floor((c.y1 - by1 - g) * c.ppm))
	py1 := int(math.Ceil((c.y1 - by0 + g) * c.ppm))
	b := c.img.Bounds()
	px0, py0 = max(px0, b.Min.X), max(py0, b.Min.Y)
	px1, py1 = min(px1, b.Max.X-1), min(py1, b.Max.Y-1)
	for py := py0; py <= py1; py++ {
		for px := px0; px <= px1; px++ {
			f(px, py, c.mm(px, py))
		}
	}
}

// stroke sets pixels whose distance to a curve (dist in mm) is at most one pixel: a 2 px line.
func (c *Canvas) stroke(bx0, by0, bx1, by1 float64, dist func(P) float64) {
	c.each(bx0, by0, bx1, by1, func(px, py int, p P) {
		if dist(p)*c.ppm <= 1.0 {
			c.img.SetRGBA(px, py, black)
		}
	})
}

func (c *Canvas) polyline(pts []P, closed bool) {
	if len(pts) == 0 {
		return
	}
	x0, y0, x1, y1 := ptsBounds(pts)
	c.stroke(x0, y0, x1, y1, func(p P) float64 { return distPolyline(p, pts, closed) })
}

func (c *Canvas) circle(ctr P, r float64) {
	c.stroke(ctr[0]-r, ctr[1]-r, ctr[0]+r, ctr[1]+r, func(p P) float64 {
		return math.Abs(math.Hypot(p[0]-ctr[0], p[1]-ctr[1]) - r)
	})
}

// flipper outlines the tapered capsule from pivot (baseRadius) to tip (tipRadius).
func (c *Canvas) flipper(e Elem) {
	a, b := *e.Pivot, flipperTip(e)
	r := math.Max(e.BaseRadius, e.TipRadius)
	x0, y0, x1, y1 := ptsBounds([]P{a, b})
	c.stroke(x0-r, y0-r, x1+r, y1+r, func(p P) float64 {
		dx, dy := b[0]-a[0], b[1]-a[1]
		t := ((p[0]-a[0])*dx + (p[1]-a[1])*dy) / (dx*dx + dy*dy)
		t = math.Max(0, math.Min(1, t))
		rad := e.BaseRadius + (e.TipRadius-e.BaseRadius)*t
		return math.Abs(math.Hypot(p[0]-a[0]-t*dx, p[1]-a[1]-t*dy) - rad)
	})
}

func (c *Canvas) fill(z Zone, col color.RGBA) {
	x0, y0, x1, y1 := z.Bounds()
	c.each(x0, y0, x1, y1, func(px, py int, p P) {
		if z.Contains(p) {
			c.img.SetRGBA(px, py, col)
		}
	})
}

// hatch draws diagonal light-grey lines (2 px every 8 px) where inside is true.
func (c *Canvas) hatch(bx0, by0, bx1, by1 float64, inside func(P) bool) {
	c.each(bx0, by0, bx1, by1, func(px, py int, p P) {
		if (px+py)%8 < 2 && inside(p) {
			c.img.SetRGBA(px, py, hatchC)
		}
	})
}

func (c *Canvas) cropMarks() {
	b := c.img.Bounds()
	arm := max(8, min(b.Dx(), b.Dy())/25)
	th := max(2, arm/6)
	set := func(x, y int) {
		if image.Pt(x, y).In(b) {
			c.img.SetRGBA(x, y, cropRed)
		}
	}
	for _, cx := range []int{0, b.Dx() - 1} {
		for _, cy := range []int{0, b.Dy() - 1} {
			sx, sy := 1, 1
			if cx > 0 {
				sx = -1
			}
			if cy > 0 {
				sy = -1
			}
			for i := 0; i < arm; i++ {
				for j := 0; j < th; j++ {
					set(cx+sx*i, cy+sy*j)
					set(cx+sx*j, cy+sy*i)
				}
			}
		}
	}
}

func ptsBounds(pts []P) (x0, y0, x1, y1 float64) {
	x0, y0, x1, y1 = math.Inf(1), math.Inf(1), math.Inf(-1), math.Inf(-1)
	for _, q := range pts {
		x0, y0 = math.Min(x0, q[0]), math.Min(y0, q[1])
		x1, y1 = math.Max(x1, q[0]), math.Max(y1, q[1])
	}
	return
}

func arcPts(e Elem) []P {
	n := max(2, int(math.Ceil((e.A1-e.A0)/1.5)))
	pts := make([]P, 0, n+1)
	for i := 0; i <= n; i++ {
		pts = append(pts, polar(*e.Center, e.Radius, e.A0+(e.A1-e.A0)*float64(i)/float64(n)))
	}
	return pts
}

// faceSeg is a target face of width w centred at c, perpendicular to normalDeg.
func faceSeg(c P, w, normalDeg float64) []P {
	return []P{polar(c, w/2, normalDeg+90), polar(c, w/2, normalDeg-90)}
}

// Render draws the guide for the given rectangle.
func Render(l *Layout, x0, y0, x1, y1, ppm float64) *image.RGBA {
	c := newCanvas(x0, y0, x1, y1, ppm)

	// 1. Hatching under ramps, wire rails and plastics.
	for _, e := range l.Elements {
		switch e.Kind {
		case "rampSurface", "wireRail":
			hw := e.HalfWidth
			if e.Kind == "wireRail" {
				hw = wireHalfWidth
			}
			if len(e.Path) == 0 {
				continue
			}
			path := e.Path
			bx0, by0, bx1, by1 := ptsBounds(path)
			c.hatch(bx0-hw, by0-hw, bx1+hw, by1+hw, func(p P) bool { return distPolyline(p, path, false) <= hw })
		case "plastic":
			if len(e.Outline) < 3 {
				continue
			}
			poly := e.Outline
			bx0, by0, bx1, by1 := ptsBounds(poly)
			c.hatch(bx0, by0, bx1, by1, func(p P) bool { return inPolygon(p, poly) })
		}
	}

	// 2. Keep-clear fills: inserts, saucers, the drain gap.
	for _, z := range l.InsertZones() {
		c.fill(z, keep)
	}
	for _, e := range l.Elements {
		if e.Kind == "saucer" && e.Center != nil {
			c.fill(Zone{ID: e.ID, Circle: true, Center: *e.Center, R: e.Radius}, keep)
		}
	}
	if z, ok := l.DrainZone(); ok {
		c.fill(z, keep)
	}

	// 3. Collider outlines.
	for _, e := range l.Elements {
		switch e.Kind {
		case "wall":
			c.polyline(e.Pts, e.Closed)
		case "arc":
			if e.Center != nil {
				c.polyline(arcPts(e), false)
			}
		case "post", "bumper", "saucer":
			if e.Center != nil {
				c.circle(*e.Center, e.Radius)
			}
		case "sling":
			if e.A != nil && e.B != nil && e.C != nil {
				c.polyline([]P{*e.A, *e.B, *e.C}, true)
			}
		case "standup":
			if e.Center != nil {
				c.polyline(faceSeg(*e.Center, e.Width, e.NormalDeg), false)
			}
		case "dropBank":
			for _, t := range e.Targets {
				c.polyline(faceSeg(t.Center, e.Width, e.NormalDeg), false)
			}
		case "gate", "spinner":
			if e.A != nil && e.B != nil {
				c.polyline([]P{*e.A, *e.B}, false)
			}
		case "flipper":
			if e.Pivot != nil {
				c.flipper(e)
			}
		}
	}

	c.cropMarks()
	return c.img
}

func main() {
	if len(os.Args) != 8 {
		fmt.Fprintln(os.Stderr, "usage: guide <layout.json> <out.png> <x0> <y0> <x1> <y1> <pxPerMm>")
		os.Exit(2)
	}
	var v [5]float64
	for i := range v {
		f, err := strconv.ParseFloat(os.Args[3+i], 64)
		if err != nil {
			fmt.Fprintln(os.Stderr, "guide: bad number", os.Args[3+i])
			os.Exit(2)
		}
		v[i] = f
	}
	if v[2] <= v[0] || v[3] <= v[1] || v[4] <= 0 {
		fmt.Fprintln(os.Stderr, "guide: need x1>x0, y1>y0, pxPerMm>0")
		os.Exit(2)
	}
	l, err := loadLayout(os.Args[1])
	if err != nil {
		fmt.Fprintln(os.Stderr, "guide:", err)
		os.Exit(1)
	}
	img := Render(l, v[0], v[1], v[2], v[3], v[4])
	o, err := os.Create(os.Args[2])
	if err == nil {
		err = png.Encode(o, img)
		if cerr := o.Close(); err == nil {
			err = cerr
		}
	}
	if err != nil {
		fmt.Fprintln(os.Stderr, "guide:", err)
		os.Exit(1)
	}
	b := img.Bounds()
	fmt.Printf("%s %dx%d: %s v%d, x %g..%g y %g..%g mm at %g px/mm\n",
		os.Args[2], b.Dx(), b.Dy(), l.Name, l.LayoutVersion, v[0], v[2], v[1], v[3], v[4])
}
