package main

import (
	"image"
	"image/png"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestAddListVerify(t *testing.T) {
	dir := t.TempDir()
	pngPath := filepath.Join(dir, "art", "masters", "playfield-lower-v1.png")
	if err := os.MkdirAll(filepath.Dir(pngPath), 0o755); err != nil {
		t.Fatal(err)
	}
	f, err := os.Create(pngPath)
	if err != nil {
		t.Fatal(err)
	}
	if err := png.Encode(f, image.NewNRGBA(image.Rect(0, 0, 12, 18))); err != nil {
		t.Fatal(err)
	}
	f.Close()
	layout := filepath.Join(dir, "layout.json")
	if err := os.WriteFile(layout, []byte(`{"name":"t","layoutVersion":7,"width":1,"height":1,"elements":[]}`), 0o644); err != nil {
		t.Fatal(err)
	}
	man := filepath.Join(dir, "manifest.json")
	if err := os.WriteFile(man, []byte(`{ "schema_version": 1, "masters": [] }`), 0o644); err != nil {
		t.Fatal(err)
	}
	add := []string{"add", man, pngPath, "-asset", "playfield-lower", "-file", "art/masters/playfield-lower-v1.png",
		"-source", "gen-2026-12-01/pf1/pf1-03", "-layout-json", layout, "-installed", "2026-12-01"}
	if err := run(add); err != nil {
		t.Fatal(err)
	}
	if err := run(add); err == nil || !strings.Contains(err.Error(), "already") {
		t.Errorf("duplicate add: %v", err)
	}
	m, err := load(man)
	if err != nil {
		t.Fatal(err)
	}
	if len(m.Masters) != 1 {
		t.Fatalf("%d entries", len(m.Masters))
	}
	e := m.Masters[0]
	if e.Width != 12 || e.Height != 18 || e.LayoutVersion != 7 || len(e.SHA256) != 64 || e.Installed != "2026-12-01" {
		t.Errorf("entry %+v", e)
	}
	if err := run([]string{"verify", man, dir}); err != nil {
		t.Errorf("verify: %v", err)
	}
	if err := os.WriteFile(pngPath, []byte("changed"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := run([]string{"verify", man, dir}); err == nil {
		t.Error("verify accepted a changed file")
	}
}
