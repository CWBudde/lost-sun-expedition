package main

import (
	"encoding/binary"
	"math"
)

// Quantize converts [-1, 1] floats to 16-bit PCM with rounding and clipping.
func Quantize(x []float64) []int16 {
	pcm := make([]int16, len(x))
	for i, v := range x {
		s := math.Round(v * 32767)
		pcm[i] = int16(math.Max(-32768, math.Min(32767, s)))
	}
	return pcm
}

// EncodeWAV returns a canonical 44-byte-header RIFF/WAVE file holding mono
// 16-bit PCM at the given rate.
func EncodeWAV(pcm []int16, rate int) []byte {
	const channels, bits = 1, 16
	dataLen := len(pcm) * 2
	b := make([]byte, 44+dataLen)
	le := binary.LittleEndian
	copy(b[0:], "RIFF")
	le.PutUint32(b[4:], uint32(36+dataLen))
	copy(b[8:], "WAVE")
	copy(b[12:], "fmt ")
	le.PutUint32(b[16:], 16)
	le.PutUint16(b[20:], 1) // PCM
	le.PutUint16(b[22:], channels)
	le.PutUint32(b[24:], uint32(rate))
	le.PutUint32(b[28:], uint32(rate*channels*bits/8))
	le.PutUint16(b[32:], channels*bits/8)
	le.PutUint16(b[34:], bits)
	copy(b[36:], "data")
	le.PutUint32(b[40:], uint32(dataLen))
	for i, s := range pcm {
		le.PutUint16(b[44+2*i:], uint16(s))
	}
	return b
}
