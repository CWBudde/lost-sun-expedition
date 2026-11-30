package main

import (
	"encoding/binary"
	"testing"
)

func TestWAVHeader(t *testing.T) {
	pcm := []int16{0, 1000, -1000, 32767, -32768, 0}
	b := EncodeWAV(pcm, 32000)
	le := binary.LittleEndian
	str := func(off int) string { return string(b[off : off+4]) }

	if len(b) != 44+2*len(pcm) {
		t.Fatalf("file length %d, want %d", len(b), 44+2*len(pcm))
	}
	checks := []struct {
		name      string
		got, want uint32
	}{
		{"RIFF size", le.Uint32(b[4:]), uint32(len(b) - 8)},
		{"fmt size", le.Uint32(b[16:]), 16},
		{"format", uint32(le.Uint16(b[20:])), 1},
		{"channels", uint32(le.Uint16(b[22:])), 1},
		{"sample rate", le.Uint32(b[24:]), 32000},
		{"byte rate", le.Uint32(b[28:]), 64000},
		{"block align", uint32(le.Uint16(b[32:])), 2},
		{"bits", uint32(le.Uint16(b[34:])), 16},
		{"data size", le.Uint32(b[40:]), uint32(2 * len(pcm))},
	}
	for _, c := range checks {
		if c.got != c.want {
			t.Errorf("%s = %d, want %d", c.name, c.got, c.want)
		}
	}
	for off, want := range map[int]string{0: "RIFF", 8: "WAVE", 12: "fmt ", 36: "data"} {
		if str(off) != want {
			t.Errorf("chunk id at %d = %q, want %q", off, str(off), want)
		}
	}
	for i, s := range pcm {
		if got := int16(le.Uint16(b[44+2*i:])); got != s {
			t.Errorf("sample %d = %d, want %d", i, got, s)
		}
	}
}

func TestQuantizeClips(t *testing.T) {
	got := Quantize([]float64{0, 0.5, -0.5, 2, -2})
	want := []int16{0, 16384, -16384, 32767, -32768}
	for i := range want {
		if got[i] != want[i] {
			t.Errorf("Quantize[%d] = %d, want %d", i, got[i], want[i])
		}
	}
}
