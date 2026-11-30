package main

import (
	"math"
	"os"
	"regexp"
	"slices"
	"strings"
	"sync"
	"testing"
)

const testRate = 32000

var (
	renderOnce sync.Once
	rendered   map[string][]float64
)

func renderAll(t *testing.T) map[string][]float64 {
	t.Helper()
	renderOnce.Do(func() {
		rendered = map[string][]float64{}
		for _, c := range AllCues() {
			rendered[c.ID] = Render(c, testRate)
		}
	})
	return rendered
}

func tsCueIDs(t *testing.T) []string {
	t.Helper()
	src, err := os.ReadFile("../../src/core/ids.ts")
	if err != nil {
		t.Fatal(err)
	}
	block := regexp.MustCompile(`(?s)export type CueId\s*=(.*?);`).FindSubmatch(src)
	if block == nil {
		t.Fatal("CueId union not found in src/core/ids.ts")
	}
	var ids []string
	for _, m := range regexp.MustCompile(`'([^']+)'`).FindAllSubmatch(block[1], -1) {
		ids = append(ids, string(m[1]))
	}
	return ids
}

func TestCueListMatchesTypeScript(t *testing.T) {
	ts := tsCueIDs(t)
	var gos []string
	for _, c := range AllCues() {
		gos = append(gos, c.ID)
	}
	a, b := slices.Clone(ts), slices.Clone(gos)
	slices.Sort(a)
	slices.Sort(b)
	if !slices.Equal(a, b) {
		for _, id := range a {
			if !slices.Contains(b, id) {
				t.Errorf("cue %q is in CueId but has no Go recipe", id)
			}
		}
		for _, id := range b {
			if !slices.Contains(a, id) {
				t.Errorf("Go cue %q is not in the CueId union", id)
			}
		}
	}
	if len(slices.Compact(b)) != len(gos) {
		t.Error("duplicate cue id in the Go list")
	}
}

func TestCuesRenderCleanly(t *testing.T) {
	all := renderAll(t)
	for _, c := range AllCues() {
		t.Run(c.ID, func(t *testing.T) {
			x := all[c.ID]
			for i, v := range x {
				if math.IsNaN(v) || math.IsInf(v, 0) {
					t.Fatalf("sample %d is %v", i, v)
				}
			}
			pcm := Quantize(x)
			peak := 0.0
			for _, s := range pcm {
				peak = math.Max(peak, math.Abs(float64(s))/32767)
			}
			if d := math.Abs(dbfs(peak) - peakDB); d > 0.05 {
				t.Errorf("peak %.3f dBFS, want %.1f ±0.05", dbfs(peak), peakDB)
			}
			if pcm[0] != 0 || pcm[len(pcm)-1] != 0 {
				t.Errorf("first/last sample = %d/%d, want 0/0", pcm[0], pcm[len(pcm)-1])
			}
			got := float64(len(x)) / testRate
			if got < 0.75*c.Dur || got > 1.25*c.Dur {
				t.Errorf("duration %.0f ms, target %.0f ms ±25%%", got*1000, c.Dur*1000)
			}
		})
	}
}

func TestRenderIsDeterministic(t *testing.T) {
	all := renderAll(t)
	for _, c := range AllCues() {
		if !slices.Equal(Render(c, testRate), all[c.ID]) {
			t.Errorf("%s: second render differs", c.ID)
		}
	}
}

// energyAbove returns the share of signal energy above fc, from a plain DFT.
func energyAbove(x []float64, fs, fc float64) float64 {
	n := len(x)
	var total, above float64
	for k := 0; k <= n/2; k++ {
		var re, im float64
		w := 2 * math.Pi * float64(k) / float64(n)
		for i, v := range x {
			re += v * math.Cos(w*float64(i))
			im -= v * math.Sin(w*float64(i))
		}
		e := re*re + im*im
		if k > 0 && k < n-k {
			e *= 2 // the mirrored negative-frequency bin
		}
		total += e
		if float64(k)*fs/float64(n) > fc {
			above += e
		}
	}
	return above / total
}

func TestSpectralSanity(t *testing.T) {
	all := renderAll(t)
	if r := energyAbove(all["sfx.ball.rubber"], testRate, 2000); r >= 0.10 {
		t.Errorf("sfx.ball.rubber: %.1f%% of energy above 2 kHz, want < 10%%", 100*r)
	}
	if r := energyAbove(all["sfx.ball.ball"], testRate, 3000); r <= 0.50 {
		t.Errorf("sfx.ball.ball: %.1f%% of energy above 3 kHz, want > 50%%", 100*r)
	}
	knock := RMS(all["sfx.knocker"])
	for id, x := range all {
		if strings.HasPrefix(id, "sfx.") && id != "sfx.knocker" && RMS(x) >= knock {
			t.Errorf("%s RMS %.2f dBFS >= knocker %.2f dBFS", id, dbfs(RMS(x)), dbfs(knock))
		}
	}
}
