package main

import (
	"math"
	"slices"
	"testing"
)

const fsTest = 32000.0

func sine(f float64, n int) []float64 { return Osc(n, fsTest, Const(f), 0) }

// steadyGainDB compares output and input RMS after the filter has settled.
func steadyGainDB(in, out []float64) float64 {
	skip := len(in) / 2
	return 20 * math.Log10(RMS(out[skip:])/RMS(in[skip:]))
}

func TestSVFLowPass(t *testing.T) {
	n := int(fsTest) / 2
	hi := sine(4000, n)
	if g := steadyGainDB(hi, LP(hi, fsTest, 500, 0.7071)); g > -20 {
		t.Errorf("4 kHz through 500 Hz low-pass: %.1f dB, want < -20 dB", g)
	}
	lo := sine(100, n)
	if g := steadyGainDB(lo, LP(lo, fsTest, 500, 0.7071)); math.Abs(g) > 1 {
		t.Errorf("100 Hz through 500 Hz low-pass: %.2f dB, want within ±1 dB", g)
	}
}

func TestSVFHighAndBand(t *testing.T) {
	n := int(fsTest) / 2
	lo := sine(100, n)
	if g := steadyGainDB(lo, HP(lo, fsTest, 2000, 0.7071)); g > -40 {
		t.Errorf("100 Hz through 2 kHz high-pass: %.1f dB, want < -40 dB", g)
	}
	mid := sine(1000, n)
	if g := steadyGainDB(mid, BP(mid, fsTest, 1000, 4)); math.Abs(g) > 0.5 {
		t.Errorf("normalised band-pass at centre: %.2f dB, want 0", g)
	}
}

// measureT60 fits the decay between -10 and -40 dB of a peak envelope taken
// over 3 ms windows (longer than one period at 440 Hz) with a 0.25 ms hop.
func measureT60(x []float64, fs float64) float64 {
	win, hop := int(0.003*fs), int(0.00025*fs)
	var env []float64
	for i := 0; i+win <= len(x); i += hop {
		env = append(env, Peak(x[i:i+win]))
	}
	top := slices.Max(env)
	t10, t40 := -1.0, -1.0
	for i, e := range env {
		db := 20 * math.Log10(e/top)
		if t10 < 0 && db < -10 {
			t10 = float64(i*hop) / fs
		}
		if t40 < 0 && db < -40 {
			t40 = float64(i*hop) / fs
			break
		}
	}
	return 2 * (t40 - t10)
}

func TestModalT60(t *testing.T) {
	for _, want := range []float64{0.05, 0.3, 1.2} {
		y := Modal([]float64{1}, int(2*want*fsTest), fsTest, []Mode{M(440, want, 1)})
		if got := measureT60(y, fsTest); math.Abs(got-want)/want > 0.15 {
			t.Errorf("T60 %.3f s, want %.3f s ±15%%", got, want)
		}
	}
}

func TestModalAmplitude(t *testing.T) {
	y := Modal([]float64{1}, 2000, fsTest, []Mode{M(1000, 10, 0.5)})
	if p := Peak(y); math.Abs(p-0.5) > 0.01 {
		t.Errorf("impulse response peak %.3f, want 0.5", p)
	}
}

func TestNoise(t *testing.T) {
	a := NewCtx("sfx.test", fsTest).Noise(100000)
	b := NewCtx("sfx.test", fsTest).Noise(100000)
	if !slices.Equal(a, b) {
		t.Fatal("same seed gave different noise")
	}
	mean := 0.0
	for _, v := range a {
		mean += v
	}
	mean /= float64(len(a))
	if math.Abs(mean) > 0.01 {
		t.Errorf("noise mean %.4f, want ~0", mean)
	}
	if r := RMS(a); math.Abs(r-1/math.Sqrt(3)) > 0.01 {
		t.Errorf("noise RMS %.4f, want %.4f (uniform)", r, 1/math.Sqrt(3))
	}
	c := NewCtx("sfx.other", fsTest).Noise(1000)
	if slices.Equal(a[:1000], c) {
		t.Error("different seeds gave identical noise")
	}
}

func TestKarplusPitch(t *testing.T) {
	// Count positive zero crossings of a ringing string to check its tuning.
	f0 := 220.0
	n := int(fsTest)
	exc := NewCtx("ks", fsTest).Noise(int(fsTest / f0))
	y := LP(Karplus(exc, n, fsTest, f0, 2, 0.2), fsTest, 400, 0.7)
	cross := 0
	for i := n / 4; i < n; i++ {
		if y[i-1] <= 0 && y[i] > 0 {
			cross++
		}
	}
	if got := float64(cross) / 0.75; math.Abs(got-f0)/f0 > 0.02 {
		t.Errorf("string pitch %.1f Hz, want %.1f Hz ±2%%", got, f0)
	}
}

func TestReverbDecays(t *testing.T) {
	x := make([]float64, int(fsTest))
	x[0] = 1
	y := Reverb(x, fsTest, 0.2, 0.3)
	early := RMS(y[:int(0.05*fsTest)])
	late := RMS(y[int(0.4*fsTest):int(0.45*fsTest)])
	if late > early*DB(-40) {
		t.Errorf("reverb tail at 0.4 s only %.1f dB below the start", 20*math.Log10(late/early))
	}
}
