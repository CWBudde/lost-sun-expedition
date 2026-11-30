package main

import "math"

// Rng is a xorshift64* generator seeded through splitmix64. It is written out
// here instead of using math/rand so the sequence is fixed forever and the
// rendered files stay bit-identical across Go releases.
type Rng struct{ s uint64 }

// NewRng returns a generator for the given seed; equal seeds give equal streams.
func NewRng(seed uint64) *Rng {
	z := seed + 0x9E3779B97F4A7C15
	z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9
	z = (z ^ (z >> 27)) * 0x94D049BB133111EB
	z ^= z >> 31
	if z == 0 {
		z = 0x2545F4914F6CDD1D // xorshift must never hold the all-zero state
	}
	return &Rng{s: z}
}

// Uint64 returns the next 64 random bits.
func (r *Rng) Uint64() uint64 {
	x := r.s
	x ^= x >> 12
	x ^= x << 25
	x ^= x >> 27
	r.s = x
	return x * 0x2545F4914F6CDD1D
}

// Float returns a uniform value in [0, 1).
func (r *Rng) Float() float64 { return float64(r.Uint64()>>11) / (1 << 53) }

// Bi returns a uniform value in [-1, 1).
func (r *Rng) Bi() float64 { return 2*r.Float() - 1 }

// Range returns a uniform value in [a, b).
func (r *Rng) Range(a, b float64) float64 { return a + (b-a)*r.Float() }

// SeedFor hashes a cue id (FNV-1a, 64 bit) into a noise seed.
func SeedFor(name string) uint64 {
	h := uint64(14695981039346656037)
	for i := 0; i < len(name); i++ {
		h ^= uint64(name[i])
		h *= 1099511628211
	}
	return h
}

// Ctx carries the sample rate and the per-cue noise source.
type Ctx struct {
	Fs float64
	R  *Rng
}

// NewCtx creates a context whose noise is seeded from the cue id.
func NewCtx(id string, fs float64) *Ctx { return &Ctx{Fs: fs, R: NewRng(SeedFor(id))} }

// N converts seconds to a sample count.
func (c *Ctx) N(sec float64) int {
	if sec <= 0 {
		return 0
	}
	return int(math.Round(sec * c.Fs))
}

// Noise returns n samples of uniform white noise in [-1, 1).
func (c *Ctx) Noise(n int) []float64 {
	x := make([]float64, n)
	for i := range x {
		x[i] = c.R.Bi()
	}
	return x
}

// SmoothNoise is white noise low-passed twice and scaled to peak 1: a slow
// random control signal for flutter, roll and grit modulation.
func (c *Ctx) SmoothNoise(n int, fc float64) []float64 {
	x := c.Noise(n)
	x = OnePoleLP(x, c.Fs, fc)
	x = OnePoleLP(x, c.Fs, fc)
	return Norm(x)
}

// ---- envelopes ------------------------------------------------------------

// ExpDecay is exp decay reaching -60 dB after t60 seconds.
func ExpDecay(n int, fs, t60 float64) []float64 {
	e := make([]float64, n)
	k := math.Log(1000) / (t60 * fs)
	for i := range e {
		e[i] = math.Exp(-k * float64(i))
	}
	return e
}

// AttackDecay is a linear attack followed by an exponential decay.
func AttackDecay(n int, fs, attack, t60 float64) []float64 {
	e := make([]float64, n)
	na := attack * fs
	k := math.Log(1000) / (t60 * fs)
	for i := range e {
		fi := float64(i)
		if fi < na {
			e[i] = fi / na
		} else {
			e[i] = math.Exp(-k * (fi - na))
		}
	}
	return e
}

// ADSR builds a linear-attack, exponential decay/release envelope. The
// release starts at gate seconds; release is the time to fall by 60 dB.
func ADSR(n int, fs, a, d, s, release, gate float64) []float64 {
	e := make([]float64, n)
	kd := math.Log(1000) / (math.Max(d, 1e-4) * fs)
	kr := math.Log(1000) / (math.Max(release, 1e-4) * fs)
	na, ng := a*fs, gate*fs
	level := 0.0
	var atGate float64
	for i := range e {
		fi := float64(i)
		switch {
		case fi < na:
			level = fi / na
		case fi < ng:
			level = s + (1-s)*math.Exp(-kd*(fi-na))
		default:
			if atGate == 0 {
				atGate = math.Max(level, 1e-9)
			}
			level = atGate * math.Exp(-kr*(fi-ng))
		}
		e[i] = level
	}
	return e
}

// ExpSweep returns n values moving exponentially from v0 to v1.
func ExpSweep(n int, v0, v1 float64) []float64 {
	s := make([]float64, n)
	for i := range s {
		t := float64(i) / math.Max(float64(n-1), 1)
		s[i] = v0 * math.Pow(v1/v0, t)
	}
	return s
}

// Const returns a one-element control signal, which filters treat as constant.
func Const(v float64) []float64 { return []float64{v} }

func at(ctrl []float64, i int) float64 {
	if len(ctrl) == 1 {
		return ctrl[0]
	}
	if i < len(ctrl) {
		return ctrl[i]
	}
	return ctrl[len(ctrl)-1]
}

// ---- filters --------------------------------------------------------------

// FilterMode selects the state-variable filter output.
type FilterMode int

const (
	LowPass FilterMode = iota
	BandPass
	HighPass
	// BandPassNorm is the band-pass scaled to unity gain at the centre.
	BandPassNorm
)

// SVF is a topology-preserving (trapezoidal) state-variable filter. fc may be
// a single value or one cutoff per sample; the structure stays stable while
// the cutoff moves, which a direct-form biquad would not.
func SVF(x []float64, fs float64, fc []float64, q float64, mode FilterMode) []float64 {
	y := make([]float64, len(x))
	k := 1 / q
	var ic1, ic2 float64
	for i, v0 := range x {
		f := math.Min(math.Max(at(fc, i), 1), 0.45*fs)
		g := math.Tan(math.Pi * f / fs)
		a1 := 1 / (1 + g*(g+k))
		a2 := g * a1
		a3 := g * a2
		v3 := v0 - ic2
		v1 := a1*ic1 + a2*v3
		v2 := ic2 + a2*ic1 + a3*v3
		ic1 = 2*v1 - ic1
		ic2 = 2*v2 - ic2
		switch mode {
		case LowPass:
			y[i] = v2
		case BandPass:
			y[i] = v1
		case HighPass:
			y[i] = v0 - k*v1 - v2
		case BandPassNorm:
			y[i] = k * v1
		}
	}
	return y
}

// LP, HP and BP are constant-cutoff shorthands for SVF.
func LP(x []float64, fs, fc, q float64) []float64 { return SVF(x, fs, Const(fc), q, LowPass) }
func HP(x []float64, fs, fc, q float64) []float64 { return SVF(x, fs, Const(fc), q, HighPass) }
func BP(x []float64, fs, fc, q float64) []float64 { return SVF(x, fs, Const(fc), q, BandPassNorm) }

// OnePoleLP is a 6 dB/octave low-pass.
func OnePoleLP(x []float64, fs, fc float64) []float64 {
	a := math.Exp(-2 * math.Pi * fc / fs)
	y := make([]float64, len(x))
	s := 0.0
	for i, v := range x {
		s = (1-a)*v + a*s
		y[i] = s
	}
	return y
}

// DCBlock removes DC with a first-order high-pass around 15 Hz.
func DCBlock(x []float64, fs float64) []float64 {
	r := math.Exp(-2 * math.Pi * 15 / fs)
	y := make([]float64, len(x))
	var x1, y1 float64
	for i, v := range x {
		y1 = v - x1 + r*y1
		x1 = v
		y[i] = y1
	}
	return y
}

// ---- resonators -----------------------------------------------------------

// Mode is one damped sinusoid of a modal resonator.
type Mode struct{ F, T60, A float64 }

// M is shorthand for a Mode literal.
func M(f, t60, a float64) Mode { return Mode{F: f, T60: t60, A: a} }

// Modal drives a bank of two-pole resonators with exc and returns n samples.
// Each resonator's impulse response is A·r^n·sin((n+1)ω): a unit impulse
// yields the listed amplitudes, a longer excitation (mallet contact) rolls
// off the high modes the way a real soft contact does.
func Modal(exc []float64, n int, fs float64, modes []Mode) []float64 {
	y := make([]float64, n)
	for _, m := range modes {
		if m.F <= 0 || m.F >= 0.48*fs {
			continue
		}
		w := 2 * math.Pi * m.F / fs
		r := math.Exp(-math.Log(1000) / (m.T60 * fs))
		b1 := 2 * r * math.Cos(w)
		b2 := -r * r
		g := m.A * math.Sin(w)
		var y1, y2 float64
		for i := 0; i < n; i++ {
			x := 0.0
			if i < len(exc) {
				x = exc[i]
			}
			v := g*x + b1*y1 + b2*y2
			y2, y1 = y1, v
			y[i] += v
		}
	}
	return y
}

// HannPulse is a raised-cosine force pulse of m samples with unit area: the
// contact force of a hammer, ball or bat. Short contacts excite high modes.
func HannPulse(m int) []float64 {
	if m < 1 {
		m = 1
	}
	p := make([]float64, m)
	sum := 0.0
	for i := range p {
		p[i] = 0.5 - 0.5*math.Cos(2*math.Pi*float64(i+1)/float64(m+1))
		sum += p[i]
	}
	for i := range p {
		p[i] /= sum
	}
	return p
}

// Karplus is a Karplus-Strong string or spring: a delay line of one period
// with a one-pole low-pass (damp in [0,1), higher is darker) and a loop gain
// that reaches -60 dB after t60. exc is added into the loop.
func Karplus(exc []float64, n int, fs, f0, t60, damp float64) []float64 {
	// The loop low-pass adds damp/(1-damp) samples of delay at low frequency.
	L := fs/f0 - damp/(1-damp)
	if L < 2 {
		L = 2
	}
	size := int(L) + 3
	buf := make([]float64, size)
	g := math.Pow(10, -3/(t60*f0))
	out := make([]float64, n)
	w := 0
	lp := 0.0
	for i := 0; i < n; i++ {
		rp := float64(w) - L
		for rp < 0 {
			rp += float64(size)
		}
		i0 := int(rp)
		fr := rp - float64(i0)
		i1 := (i0 + 1) % size
		d := buf[i0]*(1-fr) + buf[i1]*fr
		lp = (1-damp)*d + damp*lp
		x := 0.0
		if i < len(exc) {
			x = exc[i]
		}
		v := x + g*lp
		buf[w] = v
		out[i] = v
		w = (w + 1) % size
	}
	return out
}

// SoftClip saturates with tanh; drive 1 is gentle, 4 is hard.
func SoftClip(x []float64, drive float64) []float64 {
	y := make([]float64, len(x))
	nrm := math.Tanh(drive)
	for i, v := range x {
		y[i] = math.Tanh(drive*v) / nrm
	}
	return y
}

// Reverb is a small Schroeder reverb (six damped combs, two all-passes) tuned
// for a wooden cabinet. It returns the wet signal only, len(x) samples.
func Reverb(x []float64, fs, rt60, damp float64) []float64 {
	combMs := []float64{11.3, 13.7, 15.1, 17.9, 19.3, 22.1}
	out := make([]float64, len(x))
	for _, ms := range combMs {
		d := int(ms * fs / 1000)
		g := math.Pow(10, -3*float64(d)/(rt60*fs))
		buf := make([]float64, d)
		idx := 0
		lp := 0.0
		for i, v := range x {
			y := buf[idx]
			lp = (1-damp)*y + damp*lp
			buf[idx] = v + g*lp
			out[i] += y / float64(len(combMs))
			idx++
			if idx == d {
				idx = 0
			}
		}
	}
	for _, ms := range []float64{4.7, 1.9} {
		d := int(ms * fs / 1000)
		buf := make([]float64, d)
		idx := 0
		const g = 0.6
		for i, v := range out {
			b := buf[idx]
			s := v + g*b
			out[i] = b - g*s
			buf[idx] = s
			idx++
			if idx == d {
				idx = 0
			}
		}
	}
	return out
}

// ---- utilities ------------------------------------------------------------

// DB converts decibels to a linear gain.
func DB(db float64) float64 { return math.Pow(10, db/20) }

// Mul multiplies x by env sample-wise in place and returns x.
func Mul(x, env []float64) []float64 {
	for i := range x {
		x[i] *= at(env, i)
	}
	return x
}

// Scale multiplies x by g in place and returns x.
func Scale(x []float64, g float64) []float64 {
	for i := range x {
		x[i] *= g
	}
	return x
}

// MixAt adds g·src into dst starting at sample off, truncating at dst's end.
func MixAt(dst, src []float64, off int, g float64) {
	for i, v := range src {
		j := off + i
		if j < 0 {
			continue
		}
		if j >= len(dst) {
			return
		}
		dst[j] += g * v
	}
}

// Delay returns x shifted right by n samples (same length, zero-filled).
func Delay(x []float64, n int) []float64 {
	y := make([]float64, len(x))
	MixAt(y, x, n, 1)
	return y
}

// Peak is the largest absolute sample value.
func Peak(x []float64) float64 {
	p := 0.0
	for _, v := range x {
		p = math.Max(p, math.Abs(v))
	}
	return p
}

// RMS is the root mean square of x.
func RMS(x []float64) float64 {
	if len(x) == 0 {
		return 0
	}
	s := 0.0
	for _, v := range x {
		s += v * v
	}
	return math.Sqrt(s / float64(len(x)))
}

// Normalize scales x in place so its peak equals peakDB dBFS.
func Normalize(x []float64, peakDB float64) []float64 {
	p := Peak(x)
	if p == 0 {
		return x
	}
	return Scale(x, DB(peakDB)/p)
}

// Norm scales x in place to peak 1; recipes mix parts by relative dB.
func Norm(x []float64) []float64 { return Normalize(x, 0) }

// Osc is a phase-accumulating sine with per-sample frequency.
func Osc(n int, fs float64, freq []float64, phase float64) []float64 {
	y := make([]float64, n)
	for i := range y {
		y[i] = math.Sin(phase)
		phase += 2 * math.Pi * at(freq, i) / fs
	}
	return y
}

// polyBLEP removes most of the aliasing at a sawtooth discontinuity.
func polyBLEP(t, dt float64) float64 {
	switch {
	case t < dt:
		t /= dt
		return t + t - t*t - 1
	case t > 1-dt:
		t = (t - 1) / dt
		return t*t + t + t + 1
	}
	return 0
}

// MidiHz converts a MIDI note number to Hz (A4 = 69 = 440 Hz).
func MidiHz(m float64) float64 { return 440 * math.Pow(2, (m-69)/12) }
