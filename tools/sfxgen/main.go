// Command sfxgen synthesises every sound cue of the pinball game as a WAV
// file. All sounds are computed; the noise is seeded from the cue id, so the
// same build always writes bit-identical files.
package main

import (
	"flag"
	"fmt"
	"math"
	"os"
	"path/filepath"
)

const (
	peakDB    = -3.0  // output peak level in dBFS
	trimDB    = -70.0 // trailing samples below this (re peak) are dropped
	preRoll   = 0.001 // seconds of silence before the onset, under the fade-in
	fadeIn    = 0.002
	minFade   = 0.004
	maxFade   = 0.060
	fadeShare = 0.15 // fade-out length as a share of the file, clamped above
)

// Cue is one rendered sound: its id, target duration and recipe.
type Cue struct {
	ID  string
	Dur float64 // target length in seconds
	Fn  func(c *Ctx, dur float64) []float64
}

// AllCues lists every cue in the order of the CueId union in src/core/ids.ts.
func AllCues() []Cue { return append(sfxCues(), stingerCues()...) }

// FindCue returns the cue with the given id.
func FindCue(id string) (Cue, bool) {
	for _, c := range AllCues() {
		if c.ID == id {
			return c, true
		}
	}
	return Cue{}, false
}

// Render runs a cue's recipe and finishes it: peak-normalised, trailing
// silence trimmed, faded in and out to exact zero.
func Render(cue Cue, rate int) []float64 {
	fs := float64(rate)
	x := cue.Fn(NewCtx(cue.ID, fs), cue.Dur)
	return finish(x, fs)
}

func finish(x []float64, fs float64) []float64 {
	Norm(x)
	last := -1
	thr := DB(trimDB)
	for i := len(x) - 1; i >= 0; i-- {
		if math.Abs(x[i]) > thr {
			last = i
			break
		}
	}
	pre := int(math.Round(preRoll * fs))
	y := make([]float64, pre+last+1)
	copy(y[pre:], x[:last+1])

	n := len(y)
	nIn := int(math.Round(fadeIn * fs))
	for i := 0; i < nIn && i < n; i++ {
		y[i] *= 0.5 - 0.5*math.Cos(math.Pi*float64(i)/float64(nIn))
	}
	fadeSec := math.Min(math.Max(fadeShare*float64(n)/fs, minFade), maxFade)
	nOut := int(math.Round(fadeSec * fs))
	if nOut > n-1 {
		nOut = n - 1
	}
	for k := 0; k < nOut; k++ {
		// k counts back from the last sample, which gets gain exactly 0.
		y[n-1-k] *= 0.5 - 0.5*math.Cos(math.Pi*float64(k)/float64(nOut))
	}
	if n > 0 {
		y[0], y[n-1] = 0, 0
	}
	return Normalize(y, peakDB)
}

func dbfs(v float64) float64 {
	if v <= 0 {
		return math.Inf(-1)
	}
	return 20 * math.Log10(v)
}

func main() {
	out := flag.String("out", "", "output directory for <cue id>.wav files")
	only := flag.String("only", "", "render only this cue id")
	rate := flag.Int("rate", 32000, "sample rate in Hz")
	list := flag.Bool("list", false, "print the cue ids and exit")
	flag.Parse()

	if *list {
		for _, c := range AllCues() {
			fmt.Println(c.ID)
		}
		return
	}
	if *out == "" {
		fmt.Fprintln(os.Stderr, "sfxgen: -out is required")
		flag.Usage()
		os.Exit(2)
	}
	cues := AllCues()
	if *only != "" {
		c, ok := FindCue(*only)
		if !ok {
			fmt.Fprintf(os.Stderr, "sfxgen: unknown cue %q (see -list)\n", *only)
			os.Exit(2)
		}
		cues = []Cue{c}
	}
	if err := os.MkdirAll(*out, 0o755); err != nil {
		fmt.Fprintln(os.Stderr, "sfxgen:", err)
		os.Exit(1)
	}
	for _, c := range cues {
		pcm := Quantize(Render(c, *rate))
		path := filepath.Join(*out, c.ID+".wav")
		if err := os.WriteFile(path, EncodeWAV(pcm, *rate), 0o644); err != nil {
			fmt.Fprintln(os.Stderr, "sfxgen:", err)
			os.Exit(1)
		}
		f := make([]float64, len(pcm))
		for i, s := range pcm {
			f[i] = float64(s) / 32767
		}
		fmt.Printf("%-22s %5d ms  peak %6.2f dBFS  rms %6.2f dBFS\n",
			c.ID, len(pcm)*1000 / *rate, dbfs(Peak(f)), dbfs(RMS(f)))
	}
}
