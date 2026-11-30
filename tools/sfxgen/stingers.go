package main

import "math"

// Pitches of D Phrygian dominant (D Eb F# G A Bb C) as MIDI note numbers.
const (
	D2  = 38
	A2  = 45
	Bb2 = 46
	D3  = 50
	Eb3 = 51
	Fs3 = 54
	G3  = 55
	A3  = 57
	Bb3 = 58
	C4  = 60
	D4  = 62
	Eb4 = 63
	Fs4 = 66
	G4  = 67
	A4  = 69
	Bb4 = 70
	C5  = 72
	D5  = 74
	Eb5 = 75
	Fs5 = 78
	G5  = 79
	A5  = 81
	D6  = 86
)

func stingerCues() []Cue {
	return []Cue{
		{"sting.skill", 0.7, stingSkill},
		{"sting.mission.start", 1.4, stingMissionStart},
		{"sting.mission.done", 1.6, stingMissionDone},
		{"sting.mission.fail", 1.2, stingMissionFail},
		{"sting.lock", 0.8, stingLock},
		{"sting.multiball", 2.0, stingMultiball},
		{"sting.jackpot", 0.9, stingJackpot},
		{"sting.super", 1.8, stingSuper},
		{"sting.extraball", 1.0, stingExtraball},
		{"sting.gameover", 2.2, stingGameover},
		{"sting.hiscore", 2.8, stingHiscore},
	}
}

// ---- instruments --------------------------------------------------------------

// Brass is three detuned band-limited sawtooth voices through a low-pass whose
// cutoff follows the amplitude, as in a real horn where louder means brighter.
// The pitch scoops up into the note and a slow vibrato fades in.
func (c *Ctx) Brass(f, dur, vel float64) []float64 {
	const rel = 0.14
	n := c.N(dur + rel)
	fs := c.Fs
	amp := ADSR(n, fs, 0.018+0.02*(1-vel), 0.15, 0.7, rel, dur)
	osc := make([]float64, n)
	vibPh := c.R.Float() * 2 * math.Pi
	for _, cents := range []float64{-7, 0, 6} {
		ph := c.R.Float()
		for i := range osc {
			t := float64(i) / fs
			dev := cents - 35*math.Exp(-t/0.02)
			if t > 0.12 {
				dev += 10 * math.Min(1, (t-0.12)/0.2) * math.Sin(2*math.Pi*5.3*t+vibPh)
			}
			dt := f * math.Pow(2, dev/1200) / fs
			osc[i] += 2*ph - 1 - polyBLEP(ph, dt)
			ph += dt
			if ph >= 1 {
				ph--
			}
		}
	}
	fc := make([]float64, n)
	for i := range fc {
		fc[i] = f * (1.2 + 7*vel*math.Pow(amp[i], 1.5))
	}
	y := SVF(osc, fs, fc, 0.9, LowPass)
	breath := Mul(BP(c.Noise(n), fs, math.Min(3*f, 0.4*fs), 2), AttackDecay(n, fs, 0.005, 0.06))
	MixAt(y, breath, 0, 0.15)
	return Scale(Mul(y, amp), vel/3)
}

// Timpani is a pitched membrane: modes at 1, 1.5, 1.99 and 2.44 × f0 struck by
// a felt mallet, plus the mallet's noisy attack.
func (c *Ctx) Timpani(f0, vel float64) []float64 {
	n := c.N(1.6)
	modes := []Mode{M(f0, 1.4, 1), M(1.5*f0, 1.0, 0.55), M(1.99*f0, 0.8, 0.4), M(2.44*f0, 0.6, 0.25)}
	y := Norm(Modal(HannPulse(c.N(0.004)), n, c.Fs, modes))
	na := c.N(0.08)
	att := Norm(LP(Mul(c.Noise(na), ExpDecay(na, c.Fs, 0.03)), c.Fs, 1500, 0.7))
	MixAt(y, att, 0, 0.25)
	return Scale(y, vel)
}

// Bell is a struck bell with the usual hum, prime, minor third, fifth and
// nominal partials, the higher ones dying first.
func (c *Ctx) Bell(f, vel float64) []float64 {
	n := c.N(1.5)
	r := []Mode{M(0.5*f, 1.4, 0.35), M(f, 1.1, 1), M(1.2*f, 0.9, 0.5), M(1.5*f, 0.7, 0.35),
		M(2*f, 0.6, 0.5), M(2.51*f, 0.4, 0.25), M(3.01*f, 0.3, 0.2), M(4.2*f, 0.2, 0.12)}
	return Scale(Norm(Modal(HannPulse(c.N(0.0006)), n, c.Fs, r)), vel)
}

// Gong is a large plate: dense inharmonic modes in slightly detuned pairs
// (which beat), hit with a soft beater.
func (c *Ctx) Gong(f0, vel float64) []float64 {
	n := c.N(2.2)
	var modes []Mode
	for i, r := range []float64{1, 1.47, 1.96, 2.38, 2.81, 3.36, 4.1, 5.2, 6.3, 7.7} {
		t60 := 2.6 / (1 + 0.35*float64(i))
		a := 1 / (1 + 0.25*float64(i))
		modes = append(modes, M(f0*r, t60, a), M(f0*r*1.004, t60*0.9, 0.7*a))
	}
	y := Norm(Modal(HannPulse(c.N(0.012)), n, c.Fs, modes))
	return Scale(y, vel)
}

// ---- score helpers ------------------------------------------------------------

type score struct{ *Scene }

func (c *Ctx) score(dur float64) score { return score{c.NewScene(dur)} }

func (s score) brass(t float64, m, dur, vel float64) {
	MixAt(s.buf, s.c.Brass(MidiHz(m), dur, vel), s.c.N(t), 1)
}

func (s score) chord(t float64, ms []float64, dur, vel float64) {
	for _, m := range ms {
		s.brass(t, m, dur, vel/math.Sqrt(float64(len(ms))))
	}
}

func (s score) timp(t float64, m, vel float64) {
	MixAt(s.buf, s.c.Timpani(MidiHz(m), vel), s.c.N(t), 0.9)
}

func (s score) bell(t float64, m, vel float64) {
	MixAt(s.buf, s.c.Bell(MidiHz(m), vel), s.c.N(t), 0.35)
}

func (s score) gong(t float64, m, vel float64) {
	MixAt(s.buf, s.c.Gong(MidiHz(m), vel), s.c.N(t), 0.6)
}

// run plays a melody of (pitch, start) pairs, each note held until the next.
func (s score) run(ms, ts []float64, lastDur, vel float64) {
	for i, m := range ms {
		d := lastDur
		if i+1 < len(ts) {
			d = (ts[i+1] - ts[i]) * 0.9
		}
		s.brass(ts[i], m, d, vel)
	}
}

func (s score) done() []float64 {
	s.Room(0.25, -7)
	return SoftClip(Norm(s.Out()), 1.2)
}

// ---- stingers -----------------------------------------------------------------

func stingSkill(c *Ctx, dur float64) []float64 {
	s := c.score(dur)
	s.run([]float64{D4, Fs4, A4, D5}, []float64{0, 0.07, 0.14, 0.21}, 0.3, 0.8)
	s.bell(0.21, D5, 0.6)
	return s.done()
}

func stingMissionStart(c *Ctx, dur float64) []float64 {
	s := c.score(dur)
	s.timp(0, A2, 0.6)
	s.timp(0.1, A2, 0.7)
	s.timp(0.2, D3, 1)
	s.run([]float64{D4, A4, G4, A4, D5}, []float64{0.2, 0.38, 0.53, 0.63, 0.78}, 0.45, 0.9)
	s.brass(0.78, Fs4, 0.45, 0.5)
	s.brass(0.78, A3, 0.45, 0.5)
	s.timp(0.78, D3, 0.9)
	return s.done()
}

// bII to I is the characteristic cadence of the Phrygian dominant mode.
func stingMissionDone(c *Ctx, dur float64) []float64 {
	s := c.score(dur)
	s.chord(0, []float64{Eb4, G4, Bb4}, 0.42, 0.8)
	s.brass(0, G5, 0.42, 0.55)
	s.timp(0, Bb2, 0.6)
	s.chord(0.48, []float64{D3, D4, Fs4, A4}, 0.85, 0.9)
	s.brass(0.48, G5, 0.25, 0.6) // 4-3 suspension resolving to the major third
	s.brass(0.75, Fs5, 0.58, 0.6)
	s.timp(0.48, D3, 1)
	s.bell(0.48, D5, 0.6)
	return s.done()
}

func stingMissionFail(c *Ctx, dur float64) []float64 {
	s := c.score(dur)
	s.brass(0, Eb4, 0.4, 0.6)
	s.brass(0, Bb3, 0.4, 0.45)
	s.brass(0.42, D4, 0.55, 0.45)
	s.brass(0.42, A3, 0.55, 0.35)
	s.gong(0.42, D2, 0.9)
	return s.done()
}

func stingLock(c *Ctx, dur float64) []float64 {
	s := c.score(dur)
	s.brass(0, D3, 0.16, 1)
	s.brass(0, D4, 0.16, 0.6)
	s.timp(0, D3, 1)
	s.brass(0.24, A2, 0.32, 1)
	s.brass(0.24, A3, 0.32, 0.6)
	s.timp(0.24, A2, 1)
	return s.done()
}

func stingMultiball(c *Ctx, dur float64) []float64 {
	s := c.score(dur)
	ms := []float64{D3, Eb3, Fs3, G3, A3, Bb3, C4, D4, Eb4, Fs4, G4, A4}
	ts := make([]float64, len(ms))
	t, step := 0.0, 0.15
	for i := range ms {
		ts[i] = t
		t += step
		step *= 0.86 // accelerando
	}
	s.run(ms, ts, 0.06, 0.75)
	for i := 0; i < len(ts); i += 2 {
		s.timp(ts[i], D3, 0.35+0.04*float64(i))
	}
	s.chord(t, []float64{D3, A3, D4, Fs4, A4, C5, D5}, dur-t-0.2, 1)
	s.timp(t, D3, 1)
	s.gong(t, D2, 0.7)
	return s.done()
}

func stingJackpot(c *Ctx, dur float64) []float64 {
	s := c.score(dur)
	for i, m := range []float64{A4, D5, Fs5} {
		t := 0.12 * float64(i)
		d := 0.08
		if i == 2 {
			d = 0.45
		}
		s.brass(t, m, d, 0.9)
		s.bell(t, m, 0.8)
	}
	s.brass(0.24, D4, 0.45, 0.6)
	return s.done()
}

func stingSuper(c *Ctx, dur float64) []float64 {
	s := c.score(dur)
	s.run([]float64{D4, D5, A4, A5}, []float64{0, 0.13, 0.26, 0.39}, 0.1, 0.9)
	s.bell(0.13, D5, 0.6)
	s.bell(0.39, A5, 0.6)
	s.timp(0, D3, 0.7)
	s.timp(0.26, A2, 0.7)
	s.chord(0.55, []float64{D3, A3, D4, Fs4, A4, D5, Fs5}, 0.95, 1)
	s.timp(0.55, D3, 1)
	s.gong(0.55, D2, 0.9)
	s.bell(0.55, D6, 0.5)
	return s.done()
}

func stingExtraball(c *Ctx, dur float64) []float64 {
	s := c.score(dur)
	ms := []float64{D5, Fs5, A5, D6, A5, Fs5, G5, Fs5, D5}
	ts := make([]float64, len(ms))
	for i := range ts {
		ts[i] = 0.08 * float64(i)
	}
	for i, m := range ms {
		d := 0.055
		if i == len(ms)-1 {
			d = 0.25
		}
		s.brass(ts[i], m, d, 0.6)
	}
	s.bell(ts[3], D6, 0.5)
	s.bell(ts[len(ts)-1], D5, 0.5)
	return s.done()
}

func stingGameover(c *Ctx, dur float64) []float64 {
	s := c.score(dur)
	ms := []float64{A4, G4, Fs4, Eb4, D4}
	ts := []float64{0, 0.32, 0.64, 0.96, 1.28}
	s.run(ms, ts, 0.65, 0.6)
	s.run([]float64{D4, Bb3, A3, G3, D3}, ts, 0.65, 0.4)
	s.brass(1.28, D2+12, 0.65, 0.5)
	s.timp(1.28, D3, 0.8)
	s.gong(1.28, D2, 0.5)
	return s.done()
}

func stingHiscore(c *Ctx, dur float64) []float64 {
	s := c.score(dur)
	// Phrase one: a rising call.
	s.timp(0, A2, 0.6)
	s.run([]float64{D4, Fs4, A4, D5}, []float64{0.05, 0.15, 0.25, 0.35}, 0.45, 0.85)
	s.brass(0.35, A4, 0.45, 0.45)
	s.timp(0.35, D3, 0.9)
	// Phrase two: a falling answer that turns back up to the tonic chord.
	s.run([]float64{Eb5, D5, C5, Bb4, A4, Bb4, C5}, []float64{0.95, 1.07, 1.19, 1.31, 1.43, 1.55, 1.67}, 0.1, 0.8)
	s.timp(1.43, A2, 0.6)
	s.chord(1.8, []float64{D3, A3, D4, Fs4, A4, D5}, 0.75, 1)
	s.brass(1.8, Fs5, 0.75, 0.6)
	s.timp(1.8, D3, 1)
	s.bell(1.8, D5, 0.6)
	s.gong(1.8, D2, 0.6)
	return s.done()
}
