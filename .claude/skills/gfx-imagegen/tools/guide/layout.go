package main

// layout.go reads table/layout.json (written by tools/export-layout.ts) and builds the keep-clear
// shapes. The same file is copied into inscheck; keep the two copies identical.

import (
	"encoding/json"
	"fmt"
	"math"
	"os"
)

// P is a point in table mm (x right, y up-table).
type P [2]float64

// Target is one drop target of a bank.
type Target struct {
	ID     string `json:"id"`
	Center P      `json:"center"`
}

// Elem holds every geometry field any element kind uses; unused fields stay zero.
type Elem struct {
	ID         string     `json:"id"`
	Kind       string     `json:"kind"`
	Layer      int        `json:"layer"`
	Pts        []P        `json:"pts"`
	Closed     bool       `json:"closed"`
	Center     *P         `json:"center"`
	Radius     float64    `json:"radius"`
	A0         float64    `json:"a0"`
	A1         float64    `json:"a1"`
	Pivot      *P         `json:"pivot"`
	Length     float64    `json:"length"`
	BaseRadius float64    `json:"baseRadius"`
	TipRadius  float64    `json:"tipRadius"`
	RestDeg    float64    `json:"restDeg"`
	Action     string     `json:"action"`
	A          *P         `json:"a"`
	B          *P         `json:"b"`
	C          *P         `json:"c"`
	Width      float64    `json:"width"`
	NormalDeg  float64    `json:"normalDeg"`
	Targets    []Target   `json:"targets"`
	Shape      string     `json:"shape"`
	Size       [2]float64 `json:"size"`
	RotDeg     float64    `json:"rotDeg"`
	Lamp       string     `json:"lamp"`
	Path       []P        `json:"path"`
	HalfWidth  float64    `json:"halfWidth"`
	Outline    []P        `json:"outline"`
}

// Layout is the exported table.
type Layout struct {
	Name          string  `json:"name"`
	LayoutVersion int     `json:"layoutVersion"`
	Width         float64 `json:"width"`
	Height        float64 `json:"height"`
	Elements      []Elem  `json:"elements"`
}

func loadLayout(path string) (*Layout, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	var l Layout
	if err := json.Unmarshal(data, &l); err != nil {
		return nil, fmt.Errorf("%s: %w", path, err)
	}
	if l.Width <= 0 || l.Height <= 0 {
		return nil, fmt.Errorf("%s: no table width/height", path)
	}
	return &l, nil
}

const d2r = math.Pi / 180

func polar(c P, r, deg float64) P {
	return P{c[0] + r*math.Cos(deg*d2r), c[1] + r*math.Sin(deg*d2r)}
}

// distSeg is the distance from p to the segment a-b.
func distSeg(p, a, b P) float64 {
	dx, dy := b[0]-a[0], b[1]-a[1]
	l2 := dx*dx + dy*dy
	t := 0.0
	if l2 > 0 {
		t = ((p[0]-a[0])*dx + (p[1]-a[1])*dy) / l2
		t = math.Max(0, math.Min(1, t))
	}
	return math.Hypot(p[0]-a[0]-t*dx, p[1]-a[1]-t*dy)
}

func distPolyline(p P, pts []P, closed bool) float64 {
	d := math.Inf(1)
	for i := 0; i+1 < len(pts); i++ {
		d = math.Min(d, distSeg(p, pts[i], pts[i+1]))
	}
	if closed && len(pts) > 2 {
		d = math.Min(d, distSeg(p, pts[len(pts)-1], pts[0]))
	}
	if len(pts) == 1 {
		d = math.Hypot(p[0]-pts[0][0], p[1]-pts[0][1])
	}
	return d
}

func inPolygon(p P, poly []P) bool {
	in := false
	for i, j := 0, len(poly)-1; i < len(poly); j, i = i, i+1 {
		a, b := poly[i], poly[j]
		if (a[1] > p[1]) != (b[1] > p[1]) && p[0] < (b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0] {
			in = !in
		}
	}
	return in
}

// Zone is a keep-clear area: inside Poly (or within R of Center for circles), grown by Pad mm.
type Zone struct {
	ID     string
	Circle bool
	Center P
	R      float64
	Poly   []P
	Pad    float64
}

// Contains reports whether table point p lies in the zone.
func (z Zone) Contains(p P) bool {
	if z.Circle {
		return math.Hypot(p[0]-z.Center[0], p[1]-z.Center[1]) <= z.R+z.Pad
	}
	return inPolygon(p, z.Poly) || distPolyline(p, z.Poly, true) <= z.Pad
}

// Bounds is the zone's bounding box in mm.
func (z Zone) Bounds() (x0, y0, x1, y1 float64) {
	if z.Circle {
		r := z.R + z.Pad
		return z.Center[0] - r, z.Center[1] - r, z.Center[0] + r, z.Center[1] + r
	}
	x0, y0, x1, y1 = math.Inf(1), math.Inf(1), math.Inf(-1), math.Inf(-1)
	for _, q := range z.Poly {
		x0, y0 = math.Min(x0, q[0]), math.Min(y0, q[1])
		x1, y1 = math.Max(x1, q[0]), math.Max(y1, q[1])
	}
	return x0 - z.Pad, y0 - z.Pad, x1 + z.Pad, y1 + z.Pad
}

// InsertPad is how far the art must stay clear around an insert's outline (mm).
const InsertPad = 2.0

// insertZone mirrors the insert outlines the engine draws (src/debug/drawTable.ts insertShape):
// circles of diameter size[0]; stars, rects and arrows as polygons along rotDeg.
func insertZone(e Elem) Zone {
	c := P{}
	if e.Center != nil {
		c = *e.Center
	}
	w, l := e.Size[0], e.Size[1]
	z := Zone{ID: e.ID, Center: c, Pad: InsertPad}
	var local []P
	switch e.Shape {
	case "star":
		for i := 0; i < 10; i++ {
			r := w / 5
			if i%2 == 0 {
				r = w / 2
			}
			a := float64(i) * math.Pi / 5
			local = append(local, P{math.Cos(a) * r, math.Sin(a) * r})
		}
	case "rect":
		local = []P{{-l / 2, -w / 2}, {l / 2, -w / 2}, {l / 2, w / 2}, {-l / 2, w / 2}}
	case "arrow":
		local = []P{{l / 2, 0}, {-l / 2, w / 2}, {-l / 4, 0}, {-l / 2, -w / 2}}
	default:
		z.Circle = true
		z.R = w / 2
		return z
	}
	co, si := math.Cos(e.RotDeg*d2r), math.Sin(e.RotDeg*d2r)
	for _, q := range local {
		z.Poly = append(z.Poly, P{c[0] + q[0]*co - q[1]*si, c[1] + q[0]*si + q[1]*co})
	}
	return z
}

// InsertZones returns the keep-clear zone of every insert.
func (l *Layout) InsertZones() []Zone {
	var zs []Zone
	for _, e := range l.Elements {
		if e.Kind == "insert" {
			zs = append(zs, insertZone(e))
		}
	}
	return zs
}

// flipperTip is the tip centre of a flipper at rest.
func flipperTip(e Elem) P {
	return polar(*e.Pivot, e.Length, e.RestDeg)
}

// DrainZone is the gap between the flipper tips at rest down to the drain line. Without a flipper
// pair it is a 20 mm band above the drain.
func (l *Layout) DrainZone() (Zone, bool) {
	var drain *Elem
	var left, right *Elem
	for i := range l.Elements {
		e := &l.Elements[i]
		switch {
		case e.Kind == "drain" && e.A != nil && e.B != nil:
			drain = e
		case e.Kind == "flipper" && e.Pivot != nil && e.Action == "flipL":
			left = e
		case e.Kind == "flipper" && e.Pivot != nil && e.Action == "flipR":
			right = e
		}
	}
	if drain == nil {
		return Zone{}, false
	}
	a, b := *drain.A, *drain.B
	if left == nil || right == nil {
		return Zone{ID: drain.ID, Poly: []P{a, b, {b[0], b[1] + 20}, {a[0], a[1] + 20}}}, true
	}
	lt, rt := flipperTip(*left), flipperTip(*right)
	y := math.Min(a[1], b[1])
	return Zone{ID: drain.ID, Poly: []P{{lt[0], y}, {rt[0], y}, rt, lt}}, true
}
