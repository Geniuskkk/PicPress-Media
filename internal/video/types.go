// Package video owns file-backed video inputs, encoding jobs and their lifetime.
package video

import (
	"errors"
	"fmt"
	"math"
	"strings"
)

const MaxInputBytes int64 = 10_000_000_000

type Fault struct {
	Code  string
	Cause error
}

func (e *Fault) Error() string {
	if e.Cause != nil {
		return fmt.Sprintf("%s: %v", e.Code, e.Cause)
	}
	return e.Code
}
func fault(code string, err error) error { return &Fault{Code: code, Cause: err} }
func ErrorCode(err error) string {
	var e *Fault
	if errors.As(err, &e) {
		return e.Code
	}
	return "processingFailed"
}

type AudioTrack struct {
	Index    int    `json:"index"`
	Codec    string `json:"codec"`
	Language string `json:"language"`
	Title    string `json:"title"`
	Channels int    `json:"channels"`
	Bitrate  int64  `json:"bitrate"`
	Default  bool   `json:"default"`
}
type Info struct {
	Name            string       `json:"name"`
	Size            int64        `json:"size"`
	Duration        float64      `json:"duration"`
	Width           int          `json:"width"`
	Height          int          `json:"height"`
	FPS             float64      `json:"fps"`
	FrameRate       string       `json:"frameRate"`
	VideoCodec      string       `json:"videoCodec"`
	VideoBitrate    int64        `json:"videoBitrate"`
	VideoIndex      int          `json:"videoIndex"`
	Audio           []AudioTrack `json:"audio"`
	SubtitleCount   int          `json:"subtitleCount"`
	ExtraVideoCount int          `json:"extraVideoCount"`
	HDR             string       `json:"hdr"`
	Rotation        int          `json:"rotation"`
}
type Input struct {
	ID         string `json:"id"`
	Info       Info   `json:"info"`
	PreviewURL string `json:"previewUrl"`
	path       string
	ownedDir   string
}
type Params struct {
	Mode          string  `json:"mode"`
	Format        string  `json:"format"`
	Quality       int     `json:"quality"`
	MaxSizeMB     float64 `json:"maxSizeMB"`
	BitrateMbps   float64 `json:"bitrateMbps"`
	Width         int     `json:"width"`
	Height        int     `json:"height"`
	FPS           float64 `json:"fps"`
	Speed         string  `json:"speed"`
	Mute          bool    `json:"mute"`
	AudioBitrateK int     `json:"audioBitrateK"`
	AudioTrack    int     `json:"audioTrack"`
}

func DefaultParams() Params {
	return Params{Mode: "quality", Format: "mp4", Quality: 72, MaxSizeMB: 20, BitrateMbps: 2, Speed: "standard", AudioTrack: -1}
}
func (p Params) Validate(info Info) error {
	finite := func(n float64) bool { return !math.IsNaN(n) && !math.IsInf(n, 0) }
	if p.Mode != "quality" && p.Mode != "size" && p.Mode != "bitrate" {
		return fault("invalidSettings", nil)
	}
	if p.Format != "mp4" && p.Format != "mov" && p.Format != "webm" {
		return fault("invalidSettings", nil)
	}
	if p.Quality < 1 || p.Quality > 100 || !finite(p.MaxSizeMB) || !finite(p.BitrateMbps) || !finite(p.FPS) {
		return fault("invalidSettings", nil)
	}
	if p.Mode == "size" && (p.MaxSizeMB < 0.001 || p.MaxSizeMB > 10000) {
		return fault("invalidSettings", nil)
	}
	if p.Mode == "bitrate" && (p.BitrateMbps < 0.1 || p.BitrateMbps > 100) {
		return fault("invalidSettings", nil)
	}
	if p.Width < 0 || p.Height < 0 || p.Width > 32768 || p.Height > 32768 || (p.Width == 0) != (p.Height == 0) {
		return fault("invalidSettings", nil)
	}
	if p.Width == 1 || p.Height == 1 {
		return fault("invalidSettings", nil)
	}
	if p.FPS != 0 && p.FPS != 24 && p.FPS != 25 && p.FPS != 30 && p.FPS != 50 && p.FPS != 60 {
		return fault("invalidSettings", nil)
	}
	if p.FPS > 0 && (info.FPS <= 0 || p.FPS > info.FPS+0.001) {
		return fault("frameRateIncrease", nil)
	}
	if p.Speed != "fast" && p.Speed != "standard" && p.Speed != "slow" {
		return fault("invalidSettings", nil)
	}
	if p.AudioBitrateK != 0 && p.AudioBitrateK != 64 && p.AudioBitrateK != 96 && p.AudioBitrateK != 128 && p.AudioBitrateK != 192 {
		return fault("invalidSettings", nil)
	}
	if !p.Mute && len(info.Audio) > 0 && p.AudioTrack != -1 {
		valid := false
		for _, a := range info.Audio {
			valid = valid || a.Index == p.AudioTrack
		}
		if !valid {
			return fault("invalidAudioTrack", nil)
		}
	}
	if info.HDR != "" && info.HDR != "pq" && info.HDR != "hlg" {
		return fault("unsupportedHDR", nil)
	}
	return nil
}
func (p Params) audio(info Info) (AudioTrack, int) {
	if p.Mute || len(info.Audio) == 0 {
		return AudioTrack{Index: -1}, 0
	}
	selected := info.Audio[0]
	for _, a := range info.Audio {
		if a.Default {
			selected = a
			break
		}
	}
	for _, a := range info.Audio {
		if a.Index == p.AudioTrack {
			selected = a
			break
		}
	}
	rate := p.AudioBitrateK
	if rate == 0 {
		rate = 128
		if p.Mode == "size" {
			available := p.MaxSizeMB * 1e6 * 8 / info.Duration / 1000
			if available < 256 {
				rate = 64
			} else if available < 512 {
				rate = 96
			}
		}
	}
	return selected, rate
}
func outputName(name, format string) string {
	if dot := strings.LastIndex(name, "."); dot > 0 {
		name = name[:dot]
	}
	return strings.Map(func(r rune) rune {
		if r < 32 || strings.ContainsRune(`<>:"/\|?*`, r) {
			return '_'
		}
		return r
	}, name) + "_picpress." + format
}

type Snapshot struct {
	ID       string  `json:"id"`
	InputID  string  `json:"inputId"`
	State    string  `json:"state"`
	Stage    string  `json:"stage"`
	Progress float64 `json:"progress"`
	Attempt  int     `json:"attempt"`
	Elapsed  float64 `json:"elapsed"`
	Params   Params  `json:"params"`
	Result   *Result `json:"result,omitempty"`
	Error    string  `json:"error,omitempty"`
}
type Result struct {
	Info        Info   `json:"info"`
	PreviewURL  string `json:"previewUrl"`
	Name        string `json:"name"`
	TargetBytes int64  `json:"targetBytes"`
	MetTarget   bool   `json:"metTarget"`
}
