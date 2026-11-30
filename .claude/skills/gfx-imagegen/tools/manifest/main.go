// manifest maintains art/manifest.json, the pinned list of installed art masters.
//
//	manifest info <file.png>
//	    prints "sha256 width height" of a PNG.
//	manifest add <manifest.json> <file.png> -asset <name> -file <repo-relative path>
//	        -source <gen-dir/group/id> [-layout-json table/layout.json | -layout <N>] [-installed YYYY-MM-DD]
//	    appends an entry with the PNG's sha256 and size; refuses a file that is already listed.
//	manifest list <manifest.json>
//	    prints one tab-separated line per entry: asset, file, size, layoutVersion, source, sha256.
//	manifest verify <manifest.json> <repo root>
//	    re-hashes every listed file; exits 1 on a missing file or a changed sha256.
package main

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"image/png"
	"os"
	"path/filepath"
	"regexp"
	"time"
)

// Entry is one installed master.
type Entry struct {
	Asset         string `json:"asset"`
	File          string `json:"file"`
	SHA256        string `json:"sha256"`
	Width         int    `json:"width"`
	Height        int    `json:"height"`
	LayoutVersion int    `json:"layoutVersion"`
	Source        string `json:"source"`
	Installed     string `json:"installed"`
}

// Manifest is the whole file.
type Manifest struct {
	SchemaVersion int     `json:"schema_version"`
	Masters       []Entry `json:"masters"`
}

func pngInfo(path string) (sum string, w, h int, err error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return "", 0, 0, err
	}
	cfg, err := png.DecodeConfig(bytes.NewReader(data))
	if err != nil {
		return "", 0, 0, fmt.Errorf("%s: %w", path, err)
	}
	s := sha256.Sum256(data)
	return hex.EncodeToString(s[:]), cfg.Width, cfg.Height, nil
}

func load(path string) (*Manifest, error) {
	data, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) {
		return &Manifest{SchemaVersion: 1, Masters: []Entry{}}, nil
	}
	if err != nil {
		return nil, err
	}
	var m Manifest
	dec := json.NewDecoder(bytes.NewReader(data))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&m); err != nil {
		return nil, fmt.Errorf("%s: %w", path, err)
	}
	if m.SchemaVersion != 1 {
		return nil, fmt.Errorf("%s: schema_version %d, want 1", path, m.SchemaVersion)
	}
	if m.Masters == nil {
		m.Masters = []Entry{}
	}
	return &m, nil
}

func save(path string, m *Manifest) error {
	data, err := json.MarshalIndent(m, "", "  ")
	if err != nil {
		return err
	}
	data = append(data, '\n')
	tmp := path + ".tmp"
	if err := os.WriteFile(tmp, data, 0o644); err != nil {
		return err
	}
	return os.Rename(tmp, path)
}

func layoutVersion(path string) (int, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return 0, err
	}
	var l struct {
		LayoutVersion *int `json:"layoutVersion"`
	}
	if err := json.Unmarshal(data, &l); err != nil {
		return 0, fmt.Errorf("%s: %w", path, err)
	}
	if l.LayoutVersion == nil {
		return 0, fmt.Errorf("%s: no layoutVersion", path)
	}
	return *l.LayoutVersion, nil
}

var (
	assetRe = regexp.MustCompile(`^[a-z0-9]+(-[a-z0-9]+)*$`)
	dateRe  = regexp.MustCompile(`^\d{4}-\d{2}-\d{2}$`)
)

func add(args []string) error {
	if len(args) < 2 {
		return errors.New("usage: manifest add <manifest.json> <file.png> -asset … -file … -source …")
	}
	manPath, pngPath := args[0], args[1]
	fs := flag.NewFlagSet("add", flag.ContinueOnError)
	asset := fs.String("asset", "", "asset name")
	file := fs.String("file", "", "repo-relative path of the master")
	source := fs.String("source", "", "<gen-dir>/<group>/<id>")
	layoutJSON := fs.String("layout-json", "", "layout.json to take layoutVersion from")
	layout := fs.Int("layout", -1, "layoutVersion (instead of -layout-json)")
	installed := fs.String("installed", time.Now().Format("2006-01-02"), "install date")
	if err := fs.Parse(args[2:]); err != nil {
		return err
	}
	if !assetRe.MatchString(*asset) {
		return fmt.Errorf("asset %q must be lower-case words joined by '-'", *asset)
	}
	if *file == "" || filepath.IsAbs(*file) {
		return errors.New("-file must be a repo-relative path")
	}
	if *source == "" {
		return errors.New("-source is required")
	}
	if !dateRe.MatchString(*installed) {
		return fmt.Errorf("-installed %q is not YYYY-MM-DD", *installed)
	}
	lv := *layout
	if *layoutJSON != "" {
		v, err := layoutVersion(*layoutJSON)
		if err != nil {
			return err
		}
		lv = v
	}
	if lv < 0 {
		return errors.New("give -layout-json or -layout")
	}
	sum, w, h, err := pngInfo(pngPath)
	if err != nil {
		return err
	}
	m, err := load(manPath)
	if err != nil {
		return err
	}
	for _, e := range m.Masters {
		if e.File == *file {
			return fmt.Errorf("%s is already in %s", *file, manPath)
		}
	}
	e := Entry{Asset: *asset, File: *file, SHA256: sum, Width: w, Height: h, LayoutVersion: lv, Source: *source, Installed: *installed}
	m.Masters = append(m.Masters, e)
	if err := save(manPath, m); err != nil {
		return err
	}
	fmt.Printf("added %s %dx%d sha256 %s layout %d\n", e.File, w, h, sum, lv)
	return nil
}

func run(args []string) error {
	if len(args) < 1 {
		return errors.New("usage: manifest info|add|list|verify …")
	}
	switch args[0] {
	case "info":
		if len(args) != 2 {
			return errors.New("usage: manifest info <file.png>")
		}
		sum, w, h, err := pngInfo(args[1])
		if err != nil {
			return err
		}
		fmt.Println(sum, w, h)
	case "add":
		return add(args[1:])
	case "list":
		if len(args) != 2 {
			return errors.New("usage: manifest list <manifest.json>")
		}
		m, err := load(args[1])
		if err != nil {
			return err
		}
		for _, e := range m.Masters {
			fmt.Printf("%s\t%s\t%dx%d\tlayout %d\t%s\t%s\n", e.Asset, e.File, e.Width, e.Height, e.LayoutVersion, e.Source, e.SHA256)
		}
	case "verify":
		if len(args) != 3 {
			return errors.New("usage: manifest verify <manifest.json> <repo root>")
		}
		m, err := load(args[1])
		if err != nil {
			return err
		}
		bad := 0
		for _, e := range m.Masters {
			sum, _, _, err := pngInfo(filepath.Join(args[2], e.File))
			switch {
			case err != nil:
				fmt.Printf("MISSING %s: %v\n", e.File, err)
				bad++
			case sum != e.SHA256:
				fmt.Printf("CHANGED %s: sha256 %s, pinned %s\n", e.File, sum, e.SHA256)
				bad++
			}
		}
		if bad > 0 {
			return fmt.Errorf("%d of %d masters fail", bad, len(m.Masters))
		}
		fmt.Printf("%d masters ok\n", len(m.Masters))
	default:
		return fmt.Errorf("unknown command %q", args[0])
	}
	return nil
}

func main() {
	if err := run(os.Args[1:]); err != nil {
		fmt.Fprintln(os.Stderr, "manifest:", err)
		os.Exit(1)
	}
}
