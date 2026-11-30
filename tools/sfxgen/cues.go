package main

import "math"

// Scene is a mix buffer; parts are added at a time offset with a relative
// gain in dB. Part helpers return peak-normalised buffers, so the gains read
// as "how loud is this part next to the loudest one".
type Scene struct {
	c   *Ctx
	buf []float64
}

func (c *Ctx) NewScene(dur float64) *Scene { return &Scene{c: c, buf: make([]float64, c.N(dur))} }

func (s *Scene) Add(at float64, x []float64, db float64) { MixAt(s.buf, x, s.c.N(at), DB(db)) }

// Room adds the cabinet reverb of everything mixed so far at the given level.
func (s *Scene) Room(rt60, db float64) {
	wet := Reverb(s.buf, s.c.Fs, rt60, 0.35)
	MixAt(s.buf, wet, 0, DB(db))
}

func (s *Scene) Out() []float64 { return s.buf }

// ---- part helpers -----------------------------------------------------------

// Strike excites a modal body with a contact pulse of the given duration.
// Frequencies and amplitudes get a small seeded jitter so two strikes of the
// same body within a cue are not sample-identical, as with real hardware.
func (c *Ctx) Strike(dur, contact float64, modes ...Mode) []float64 {
	js := make([]Mode, len(modes))
	for i, m := range modes {
		js[i] = Mode{F: m.F * (1 + 0.006*c.R.Bi()), T60: m.T60, A: m.A * (1 + 0.08*c.R.Bi())}
	}
	return Norm(Modal(HannPulse(c.N(contact)), c.N(dur), c.Fs, js))
}

// NoiseClick is a decaying noise burst through a band-pass: the electrical
// and mechanical "tick" of a contact or solenoid plunger.
func (c *Ctx) NoiseClick(dur, fc, q, t60 float64) []float64 {
	n := c.N(dur)
	x := Mul(c.Noise(n), ExpDecay(n, c.Fs, t60))
	return Norm(SVF(x, c.Fs, Const(fc), q, BandPassNorm))
}

// HPClick is a decaying high-passed noise burst: a very bright snap.
func (c *Ctx) HPClick(dur, fc, t60 float64) []float64 {
	n := c.N(dur)
	x := Mul(c.Noise(n), ExpDecay(n, c.Fs, t60))
	return Norm(HP(HP(x, c.Fs, fc, 0.7), c.Fs, fc, 0.7))
}

// Band is noise through a band-pass whose centre moves exponentially from f0
// to f1 over the buffer.
func (c *Ctx) Band(dur, f0, f1, q float64) []float64 {
	n := c.N(dur)
	return Norm(SVF(c.Noise(n), c.Fs, ExpSweep(n, f0, f1), q, BandPassNorm))
}

// Roll is the amplitude pattern of a rolling ball: a periodic bump at the
// rotation rate (moving from r0 to r1 Hz) plus random surface texture.
func (c *Ctx) Roll(n int, r0, r1 float64) []float64 {
	e := make([]float64, n)
	tex := c.SmoothNoise(n, 60)
	ph := 0.0
	rate := ExpSweep(n, r0, r1)
	for i := range e {
		e[i] = 0.55 + 0.3*math.Sin(ph) + 0.25*tex[i]
		ph += 2 * math.Pi * rate[i] / c.Fs
	}
	return e
}

// Hum is a saturated mains buzz of a relay or coil with frequency moving from
// f0 to f1, rich in odd and even harmonics, with contact chatter on top.
func (c *Ctx) Hum(dur, f0, f1, drive float64) []float64 {
	n := c.N(dur)
	freq := ExpSweep(n, f0, f1)
	y := make([]float64, n)
	chatter := BP(c.Noise(n), c.Fs, 2600, 1.2)
	ph := 0.0
	for i := range y {
		s := math.Sin(ph) + 0.5*math.Sin(2*ph+0.3) + 0.2*math.Sin(3*ph+1.1)
		v := math.Tanh(drive * s)
		// The armature slaps its stop near each force maximum.
		if math.Abs(math.Sin(ph)) > 0.93 {
			v += 0.6 * chatter[i]
		}
		y[i] = v
		ph += 2 * math.Pi * freq[i] / c.Fs
	}
	return Norm(y)
}

// Creak is stick-slip friction: an irregular impulse train whose rate moves
// from r0 to r1 Hz, driving a Karplus-Strong spring at f0.
func (c *Ctx) Creak(dur, r0, r1, f0, t60 float64) []float64 {
	n := c.N(dur)
	exc := make([]float64, n)
	t := 0.0
	for {
		i := c.N(t)
		if i >= n {
			break
		}
		exc[i] = c.R.Range(0.4, 1)
		rate := r0 * math.Pow(r1/r0, t/dur)
		t += (1 + 0.25*c.R.Bi()) / rate
	}
	y := Karplus(exc, n, c.Fs, f0, t60, 0.15)
	// The impulses are broadband; a real spring creak has little above 3 kHz.
	return Norm(LP(HP(y, c.Fs, 250, 0.7), c.Fs, 2800, 0.7))
}

// ---- recipes ------------------------------------------------------------------

func sfxCues() []Cue {
	return []Cue{
		{"sfx.flipper.up", 0.140, flipperUp},
		{"sfx.flipper.down", 0.110, flipperDown},
		{"sfx.plunger.pull", 0.400, plungerPull},
		{"sfx.plunger.release", 0.220, plungerRelease},
		{"sfx.sling", 0.120, sling},
		{"sfx.bumper", 0.160, bumper},
		{"sfx.drop.down", 0.110, dropDown},
		{"sfx.drop.reset", 0.200, dropReset},
		{"sfx.standup", 0.090, standup},
		{"sfx.rollover", 0.040, rollover},
		{"sfx.spinner", 0.070, spinner},
		{"sfx.saucer.in", 0.350, saucerIn},
		{"sfx.saucer.kick", 0.150, saucerKick},
		{"sfx.ramp.enter", 0.450, rampEnter},
		{"sfx.gate", 0.100, gate},
		{"sfx.ball.wall", 0.070, ballWall},
		{"sfx.ball.rubber", 0.080, ballRubber},
		{"sfx.ball.metal", 0.250, ballMetal},
		{"sfx.ball.ball", 0.060, ballBall},
		{"sfx.kickback", 0.180, kickback},
		{"sfx.drain", 0.600, drain},
		{"sfx.trough", 0.300, trough},
		{"sfx.knocker", 0.350, knocker},
		{"sfx.tilt.warn", 0.220, tiltWarn},
		{"sfx.tilt", 0.900, tilt},
		{"sfx.vault.open", 1.400, vaultOpen},
		{"sfx.bonus.tick", 0.110, bonusTick},
	}
}

// Solenoid plunger slamming in: a short click from the plunger hitting its
// stop, the coil frame and playfield thumping underneath it.
func flipperUp(c *Ctx, dur float64) []float64 {
	s := c.NewScene(dur)
	s.Add(0, c.NoiseClick(0.02, 2500, 1.5, 0.002), -7)
	s.Add(0, c.Strike(dur, 0.006, M(85, 0.090, 1), M(140, 0.075, 0.7), M(220, 0.060, 0.5)), 0)
	// The bat reaches its end-of-stroke stop 22 ms in.
	s.Add(0.022, c.Strike(0.08, 0.0012, M(410, 0.025, 0.6), M(590, 0.025, 0.5), M(760, 0.022, 0.4), M(890, 0.020, 0.3)), -3)
	s.Add(0.022, c.NoiseClick(0.01, 1800, 2, 0.002), -16)
	s.Room(0.15, -20)
	return SoftClip(Norm(s.Out()), 1.4)
}

func flipperDown(c *Ctx, dur float64) []float64 {
	s := c.NewScene(dur)
	s.Add(0, c.Strike(0.08, 0.0018, M(330, 0.028, 0.6), M(470, 0.025, 0.5), M(620, 0.022, 0.4)), 0)
	s.Add(0, c.Strike(dur, 0.006, M(100, 0.050, 1), M(165, 0.040, 0.6)), -6)
	// The return spring rings briefly as the bat comes to rest.
	exc := Mul(c.Noise(c.N(0.004)), Const(0.5))
	spring := Norm(Karplus(exc, c.N(dur), c.Fs, 690, 0.09, 0.25))
	s.Add(0.003, Mul(spring, c.Roll(len(spring), 45, 30)), -17)
	s.Room(0.13, -24)
	return s.Out()
}

// Spring stretching: the coils rub (rising band of noise) and creak.
func plungerPull(c *Ctx, dur float64) []float64 {
	s := c.NewScene(dur)
	n := c.N(dur)
	rub := Mul(c.Band(dur, 350, 1900, 3), ADSR(n, c.Fs, 0.06, 0.1, 0.8, 0.06, dur-0.07))
	s.Add(0, Mul(rub, c.SmoothNoise(n, 25)), -4)
	creak := Mul(c.Creak(dur, 30, 75, 380, 0.12), ADSR(n, c.Fs, 0.03, 0.1, 0.9, 0.05, dur-0.06))
	s.Add(0, creak, -2)
	s.Add(0, c.NoiseClick(0.02, 1200, 1.5, 0.004), -14)
	return s.Out()
}

func plungerRelease(c *Ctx, dur float64) []float64 {
	s := c.NewScene(dur)
	s.Add(0, c.NoiseClick(0.02, 4000, 2, 0.003), -4)
	exc := c.Noise(c.N(0.0055))
	twang := Norm(Karplus(exc, c.N(dur), c.Fs, 180, 0.24, 0.55))
	s.Add(0.001, twang, -4)
	s.Add(0, c.Strike(dur, 0.007, M(70, 0.16, 1), M(118, 0.12, 0.6)), 0)
	// Rod tip striking the steel ball.
	s.Add(0.008, c.Strike(0.06, 0.0003, M(2400, 0.03, 0.6), M(3900, 0.03, 0.5), M(5600, 0.025, 0.4)), -7)
	s.Room(0.15, -22)
	return s.Out()
}

func sling(c *Ctx, dur float64) []float64 {
	s := c.NewScene(dur)
	s.Add(0, c.NoiseClick(0.015, 3500, 1.4, 0.002), -3)
	s.Add(0, c.Strike(dur, 0.004, M(110, 0.055, 1), M(180, 0.050, 0.7), M(290, 0.045, 0.5)), 0)
	// Rubber slap: soft, low-passed, short.
	n := c.N(0.06)
	slap := Norm(LP(Mul(c.Noise(n), AttackDecay(n, c.Fs, 0.002, 0.02)), c.Fs, 900, 0.8))
	s.Add(0.004, slap, -5)
	s.Add(0.004, c.Strike(0.06, 0.004, M(240, 0.03, 1), M(380, 0.02, 0.5)), -8)
	s.Add(0.014, c.Strike(0.05, 0.0008, M(700, 0.02, 0.6), M(1100, 0.02, 0.5), M(1650, 0.018, 0.4)), -6)
	s.Room(0.15, -22)
	return SoftClip(Norm(s.Out()), 1.5)
}

func bumper(c *Ctx, dur float64) []float64 {
	s := c.NewScene(dur)
	s.Add(0, c.NoiseClick(0.015, 2200, 1.3, 0.002), -8)
	s.Add(0, c.Strike(dur, 0.006, M(75, 0.08, 1), M(120, 0.075, 0.7), M(190, 0.065, 0.5)), 0)
	// The ring is a thin steel annulus: strongly inharmonic modes.
	s.Add(0.003, c.Strike(dur, 0.0004, M(520, 0.08, 0.7), M(1340, 0.07, 0.6), M(2210, 0.06, 0.5), M(3480, 0.05, 0.4)), -3)
	s.Add(0.002, c.Strike(dur, 0.012, M(55, 0.12, 1), M(95, 0.10, 0.5)), -6)
	s.Room(0.2, -16)
	return SoftClip(Norm(s.Out()), 1.6)
}

func dropDown(c *Ctx, dur float64) []float64 {
	s := c.NewScene(dur)
	s.Add(0, c.Strike(0.06, 0.0004, M(1250, 0.015, 0.7), M(1900, 0.015, 0.6), M(2600, 0.014, 0.5), M(3000, 0.012, 0.4)), 0)
	s.Add(0.012, c.Strike(dur, 0.004, M(180, 0.06, 1), M(290, 0.045, 0.6), M(450, 0.035, 0.4)), -2)
	s.Room(0.13, -22)
	return s.Out()
}

func dropReset(c *Ctx, dur float64) []float64 {
	s := c.NewScene(dur)
	s.Add(0, c.NoiseClick(0.02, 2000, 1.3, 0.003), -9)
	s.Add(0, c.Strike(dur, 0.007, M(70, 0.10, 1), M(110, 0.09, 0.7), M(175, 0.07, 0.5)), 0)
	for i, t := range []float64{0.008, 0.019, 0.033} {
		f := 1 + 0.06*float64(i-1)
		s.Add(t, c.Strike(0.06, 0.0004, M(1300*f, 0.015, 0.7), M(2000*f, 0.015, 0.6), M(2750*f, 0.013, 0.5)), -3-float64(i))
	}
	s.Room(0.18, -20)
	return s.Out()
}

func standup(c *Ctx, dur float64) []float64 {
	s := c.NewScene(dur)
	s.Add(0, c.Strike(dur, 0.0012, M(900, 0.030, 0.8), M(1600, 0.022, 0.6), M(2300, 0.020, 0.4), M(3100, 0.018, 0.3)), 0)
	s.Add(0, c.Strike(dur, 0.005, M(210, 0.085, 1)), -9)
	// Leaf switch chatter: the blades bounce for a few milliseconds.
	n := c.N(0.012)
	sq := Mul(SoftClip(Osc(n, c.Fs, Const(300), 0), 4), AttackDecay(n, c.Fs, 0.0005, 0.012))
	gate := c.SmoothNoise(n, 900)
	for i := range sq {
		if gate[i] < -0.1 {
			sq[i] *= 0.15
		}
	}
	s.Add(0.002, BP(sq, c.Fs, 1200, 0.5), -8)
	return s.Out()
}

func rollover(c *Ctx, dur float64) []float64 {
	s := c.NewScene(dur)
	s.Add(0, c.Strike(dur, 0.0002, M(3200, 0.008, 0.7), M(4300, 0.008, 0.6), M(5100, 0.008, 0.5), M(6000, 0.007, 0.4)), 0)
	// The wire actuator keeps ringing faintly after the tick.
	s.Add(0, c.Strike(dur, 0.0003, M(2200, 0.045, 1)), -16)
	s.Add(0, c.Strike(dur, 0.002, M(900, 0.015, 1)), -14)
	return s.Out()
}

func spinner(c *Ctx, dur float64) []float64 {
	s := c.NewScene(dur)
	s.Add(0, c.Strike(dur, 0.0005, M(1800, 0.025, 0.7), M(2900, 0.022, 0.6), M(4100, 0.018, 0.4)), 0)
	n := c.N(dur)
	whirr := Mul(c.Band(dur, 650, 420, 4), AttackDecay(n, c.Fs, 0.01, 1.3*dur))
	s.Add(0, Mul(whirr, c.Roll(n, 70, 55)), -12)
	return s.Out()
}

func saucerIn(c *Ctx, dur float64) []float64 {
	s := c.NewScene(dur)
	s.Add(0, c.Strike(dur, 0.0015, M(240, 0.09, 1), M(410, 0.08, 0.7), M(980, 0.20, 0.35), M(1700, 0.12, 0.3)), 0)
	// A ball settling in a cup bounces with restitution e: both the gap and
	// the impact strength shrink geometrically.
	gap, amp, t := 0.065, -5.0, 0.0
	for range 5 {
		t += gap
		s.Add(t, c.Strike(0.15, 0.0006, M(1100, 0.05, 0.7), M(2300, 0.04, 0.5), M(3400, 0.03, 0.3), M(980, 0.10, 0.4)), amp)
		gap *= 0.7
		amp -= 3.5
	}
	n := c.N(0.12)
	roll := Mul(c.Band(0.12, 900, 700, 5), Mul(AttackDecay(n, c.Fs, 0.02, 0.12), c.Roll(n, 35, 20)))
	s.Add(t, roll, -20)
	s.Room(0.18, -18)
	return s.Out()
}

func saucerKick(c *Ctx, dur float64) []float64 {
	s := c.NewScene(dur)
	s.Add(0, c.NoiseClick(0.015, 2000, 1.3, 0.002), -8)
	s.Add(0, c.Strike(dur, 0.007, M(70, 0.08, 1), M(115, 0.07, 0.7), M(180, 0.06, 0.5)), 0)
	// Ball scraping out over the cup lip: noise exciting the cup modes.
	n := c.N(0.1)
	scrape := Mul(c.Band(0.1, 2500, 1500, 4), AttackDecay(n, c.Fs, 0.01, 0.08))
	cup := Norm(Modal(scrape, n, c.Fs, []Mode{M(980, 0.06, 1), M(1700, 0.05, 0.7), M(2600, 0.04, 0.4)}))
	s.Add(0.015, scrape, -9)
	s.Add(0.015, cup, -9)
	s.Room(0.15, -20)
	return s.Out()
}

func rampEnter(c *Ctx, dur float64) []float64 {
	s := c.NewScene(dur)
	n := c.N(dur)
	env := ADSR(n, c.Fs, 0.08, 0.15, 0.75, 0.12, dur-0.13)
	rumble := Mul(c.Band(dur, 250, 900, 2.5), env)
	rumble = Mul(rumble, c.Roll(n, 18, 28))
	// The hollow ramp sheet resonates under the rolling ball.
	hollow := Norm(Modal(rumble, n, c.Fs, []Mode{M(320, 0.08, 1), M(540, 0.07, 0.7), M(860, 0.05, 0.5)}))
	s.Add(0, rumble, -2)
	s.Add(0, hollow, -4)
	s.Add(0, c.Strike(0.08, 0.002, M(600, 0.03, 1), M(1200, 0.02, 0.5)), -10)
	return s.Out()
}

func gate(c *Ctx, dur float64) []float64 {
	s := c.NewScene(dur)
	tick := func() []float64 {
		return LP(c.Strike(0.06, 0.0004, M(2600, 0.02, 0.7), M(3700, 0.02, 0.5), M(5200, 0.015, 0.3)), c.Fs, 4500, 0.7)
	}
	s.Add(0, tick(), 0)
	s.Add(0.035, tick(), -4)
	s.Add(0, c.Strike(dur, 0.0005, M(1400, 0.07, 1)), -18)
	s.Add(0.035, c.Strike(dur, 0.0005, M(1430, 0.07, 1)), -20)
	return s.Out()
}

func ballWall(c *Ctx, dur float64) []float64 {
	s := c.NewScene(dur)
	s.Add(0, c.Strike(dur, 0.001, M(310, 0.030, 1), M(470, 0.030, 0.8), M(620, 0.028, 0.6), M(700, 0.026, 0.4)), 0)
	s.Add(0, c.Strike(dur, 0.002, M(180, 0.06, 1)), -9)
	s.Add(0, c.NoiseClick(0.01, 2000, 1.5, 0.0015), -16)
	return s.Out()
}

func ballRubber(c *Ctx, dur float64) []float64 {
	s := c.NewScene(dur)
	// A rubber contact lasts several milliseconds, which removes the highs.
	s.Add(0, c.Strike(dur, 0.007, M(120, 0.060, 1), M(190, 0.055, 0.6), M(260, 0.050, 0.4)), 0)
	n := c.N(0.03)
	s.Add(0, Norm(LP(Mul(c.Noise(n), AttackDecay(n, c.Fs, 0.003, 0.02)), c.Fs, 500, 0.7)), -12)
	return LP(s.Out(), c.Fs, 1000, 0.7)
}

func ballMetal(c *Ctx, dur float64) []float64 {
	s := c.NewScene(dur)
	s.Add(0, c.Strike(dur, 0.0002, M(2100, 0.20, 0.8), M(3700, 0.17, 0.6), M(5200, 0.14, 0.5), M(7900, 0.12, 0.35)), -2)
	s.Add(0, c.Strike(0.08, 0.0012, M(400, 0.025, 1), M(650, 0.022, 0.6)), 0)
	return s.Out()
}

func ballBall(c *Ctx, dur float64) []float64 {
	s := c.NewScene(dur)
	s.Add(0, c.HPClick(0.01, 4000, 0.001), 0)
	s.Add(0, c.Strike(dur, 0.0001, M(6300, 0.055, 0.8), M(7400, 0.050, 0.7), M(8800, 0.045, 0.5)), -2)
	return HP(s.Out(), c.Fs, 1500, 0.7)
}

func kickback(c *Ctx, dur float64) []float64 {
	s := c.NewScene(dur)
	s.Add(0, c.NoiseClick(0.02, 1800, 1.2, 0.003), -8)
	s.Add(0, c.Strike(dur, 0.010, M(60, 0.12, 1), M(95, 0.11, 0.7), M(150, 0.09, 0.5)), 0)
	s.Add(0.03, c.Strike(0.1, 0.0015, M(350, 0.035, 0.7), M(520, 0.035, 0.6), M(800, 0.03, 0.4)), -5)
	s.Room(0.2, -18)
	return SoftClip(Norm(s.Out()), 1.8)
}

func drain(c *Ctx, dur float64) []float64 {
	s := c.NewScene(dur)
	roll := 0.46
	n := c.N(roll)
	env := ADSR(n, c.Fs, 0.06, 0.1, 0.8, 0.1, roll-0.04)
	rumble := Mul(Mul(c.Band(roll, 700, 180, 3), env), c.Roll(n, 30, 12))
	s.Add(0, rumble, -3)
	s.Add(0, Mul(Norm(LP(c.Noise(n), c.Fs, 200, 0.7)), env), -10)
	// Ball lands in the trough.
	s.Add(roll, c.Strike(dur, 0.0015, M(160, 0.12, 1), M(290, 0.10, 0.7), M(640, 0.09, 0.5), M(1300, 0.07, 0.35)), 0)
	s.Add(roll, c.Strike(dur, 0.008, M(70, 0.10, 1)), -6)
	s.Add(roll+0.04, c.Strike(0.1, 0.0006, M(1300, 0.04, 0.6), M(2400, 0.03, 0.4)), -12)
	s.Room(0.2, -18)
	return s.Out()
}

func trough(c *Ctx, dur float64) []float64 {
	s := c.NewScene(dur)
	s.Add(0, c.NoiseClick(0.015, 2000, 1.3, 0.002), -8)
	s.Add(0, c.Strike(dur, 0.008, M(65, 0.09, 1), M(105, 0.08, 0.7), M(170, 0.06, 0.5)), 0)
	rl := 0.22
	n := c.N(rl)
	noise := Mul(c.Band(rl, 1200, 1000, 5), Mul(ADSR(n, c.Fs, 0.02, 0.05, 0.8, 0.04, rl-0.05), c.Roll(n, 40, 30)))
	metal := Norm(Modal(noise, n, c.Fs, []Mode{M(1500, 0.06, 1), M(2600, 0.05, 0.6)}))
	s.Add(0.03, noise, -10)
	s.Add(0.03, metal, -12)
	s.Add(0.25, c.Strike(0.05, 0.0006, M(1500, 0.02, 1), M(2700, 0.015, 0.5)), -14)
	return s.Out()
}

// The knocker is a hammer on the cabinet wall: an extremely short contact
// excites the whole wooden box. Saturation keeps it dense and loud.
func knocker(c *Ctx, dur float64) []float64 {
	s := c.NewScene(dur)
	s.Add(0, c.HPClick(0.02, 1500, 0.005), -4)
	s.Add(0, c.Strike(dur, 0.0003, M(180, 0.34, 1), M(310, 0.28, 0.8), M(470, 0.22, 0.7), M(950, 0.13, 0.5)), 0)
	s.Add(0, c.Strike(dur, 0.004, M(90, 0.25, 1)), -3)
	s.Room(0.22, -6)
	return SoftClip(Norm(s.Out()), 5)
}

func tiltWarn(c *Ctx, dur float64) []float64 {
	s := c.NewScene(dur)
	for _, t := range []float64{0, 0.14} {
		n := c.N(0.08)
		buzz := Mul(c.Hum(0.08, 62, 61, 1.6), ADSR(n, c.Fs, 0.004, 0.04, 0.4, 0.012, 0.07))
		// Lean on the harmonics: small speakers cannot reproduce 62 Hz.
		buzz = Norm(HP(buzz, c.Fs, 110, 0.7))
		s.Add(t, buzz, 0)
		s.Add(t, c.Strike(0.05, 0.0003, M(1800, 0.012, 1), M(2900, 0.01, 0.6)), -8)
	}
	return s.Out()
}

func tilt(c *Ctx, dur float64) []float64 {
	s := c.NewScene(dur)
	n := c.N(dur)
	buzz := Mul(c.Hum(dur, 120, 38, 2.5), ExpDecay(n, c.Fs, 0.8))
	s.Add(0, buzz, -2)
	// All relays drop out as the supply collapses.
	for i, t := range []float64{0.04, 0.07, 0.105, 0.14, 0.19} {
		s.Add(t, c.Strike(0.05, 0.0003, M(1800, 0.015, 0.8), M(2700, 0.015, 0.6), M(4200, 0.012, 0.4)), -float64(i))
		s.Add(t, c.Strike(0.05, 0.002, M(400, 0.02, 1)), -6-float64(i))
	}
	s.Room(0.2, -18)
	return s.Out()
}

func vaultOpen(c *Ctx, dur float64) []float64 {
	s := c.NewScene(dur)
	grind := 1.1
	n := c.N(grind)
	env := ADSR(n, c.Fs, 0.15, 0.2, 0.85, 0.12, grind-0.1)
	flutter := c.SmoothNoise(n, 5)
	for i := range flutter {
		flutter[i] = 0.65 + 0.35*flutter[i]
	}
	body := Mul(Mul(Norm(LP(c.Noise(n), c.Fs, 600, 0.8)), env), flutter)
	s.Add(0, body, -3)
	grit := Mul(Mul(c.Band(grind, 1500, 1100, 3), env), c.SmoothNoise(n, 40))
	s.Add(0, grit, -12)
	rum := Osc(n, c.Fs, Const(55), 0)
	r2 := Osc(n, c.Fs, Const(110), 0.7)
	for i := range rum {
		rum[i] = (rum[i] + 0.4*r2[i]) * env[i] * flutter[i]
	}
	s.Add(0, Norm(rum), -6)
	// The slab lands: soft, heavy contact into very low modes.
	s.Add(grind, c.Strike(dur, 0.015, M(42, 0.6, 1), M(65, 0.5, 0.8), M(98, 0.4, 0.6), M(140, 0.3, 0.4)), 0)
	s.Room(0.25, -12)
	return SoftClip(Norm(s.Out()), 1.3)
}

func bonusTick(c *Ctx, dur float64) []float64 {
	s := c.NewScene(dur)
	s.Add(0, c.Strike(dur, 0.0003, M(1568, 0.09, 1), M(3920, 0.09, 0.6), M(6150, 0.07, 0.35)), 0)
	s.Add(0, c.Strike(0.04, 0.001, M(700, 0.01, 1)), -14)
	return s.Out()
}
