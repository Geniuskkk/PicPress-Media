package video

import (
	"context"
	"encoding/json"
	"math"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
)

func ffmpegBin() string {
	if v := os.Getenv("FFMPEG_PATH"); v != "" {
		return v
	}
	return "ffmpeg"
}
func ffprobeBin() string {
	if v := os.Getenv("FFPROBE_PATH"); v != "" {
		return v
	}
	return "ffprobe"
}
func ratio(s string) float64 {
	pieces := strings.FieldsFunc(s, func(r rune) bool { return r == '/' || r == ':' })
	if len(pieces) == 0 {
		return 0
	}
	a, _ := strconv.ParseFloat(pieces[0], 64)
	if len(pieces) == 2 {
		b, _ := strconv.ParseFloat(pieces[1], 64)
		if b <= 0 {
			return 0
		}
		a /= b
	}
	if math.IsNaN(a) || math.IsInf(a, 0) {
		return 0
	}
	return a
}

type probeStream struct {
	Index       int               `json:"index"`
	Type        string            `json:"codec_type"`
	Codec       string            `json:"codec_name"`
	CodecTag    string            `json:"codec_tag_string"`
	Width       int               `json:"width"`
	Height      int               `json:"height"`
	SAR         string            `json:"sample_aspect_ratio"`
	FPS         string            `json:"avg_frame_rate"`
	Rate        string            `json:"r_frame_rate"`
	Bitrate     string            `json:"bit_rate"`
	Duration    string            `json:"duration"`
	Transfer    string            `json:"color_transfer"`
	Primaries   string            `json:"color_primaries"`
	Channels    int               `json:"channels"`
	Tags        map[string]string `json:"tags"`
	Disposition struct {
		Default  int `json:"default"`
		Attached int `json:"attached_pic"`
	} `json:"disposition"`
	SideData []struct {
		Type     string  `json:"side_data_type"`
		Rotation float64 `json:"rotation"`
	} `json:"side_data_list"`
}

func validateFile(path string) (os.FileInfo, error) {
	return validateMediaFile(path, true)
}
func validateMediaFile(path string, enforceInputLimit bool) (os.FileInfo, error) {
	st, err := os.Stat(path)
	if err != nil {
		return nil, fault("fileUnavailable", err)
	}
	if !st.Mode().IsRegular() || st.Size() == 0 {
		return nil, fault("invalidVideo", nil)
	}
	if enforceInputLimit && st.Size() > MaxInputBytes {
		return nil, fault("fileTooLarge", nil)
	}
	return st, nil
}
func Probe(ctx context.Context, path, name string) (Info, error) {
	return probe(ctx, path, name, true)
}
func probe(ctx context.Context, path, name string, enforceInputLimit bool) (Info, error) {
	st, err := validateMediaFile(path, enforceInputLimit)
	if err != nil {
		return Info{}, err
	}
	cmd := exec.CommandContext(ctx, ffprobeBin(), "-v", "error", "-probesize", "10485760", "-show_streams", "-show_format", "-of", "json", path)
	var out boundedBuffer
	out.limit = 4 << 20
	cmd.Stdout = &out
	var stderr boundedBuffer
	stderr.limit = 8192
	cmd.Stderr = &stderr
	if err := cmd.Run(); err != nil {
		if ctx.Err() != nil {
			return Info{}, ctx.Err()
		}
		return Info{}, fault("probeFailed", err)
	}
	var data struct {
		Streams []probeStream `json:"streams"`
		Format  struct {
			Duration string `json:"duration"`
		} `json:"format"`
	}
	if json.Unmarshal(out.Bytes(), &data) != nil {
		return Info{}, fault("probeFailed", nil)
	}
	info := Info{Name: filepath.Base(name), Size: st.Size(), Duration: ratio(data.Format.Duration), Audio: []AudioTrack{}}
	videoIndex := -1
	for index, s := range data.Streams {
		switch s.Type {
		case "video":
			if s.Disposition.Attached == 0 {
				if videoIndex == -1 || s.Disposition.Default != 0 && data.Streams[videoIndex].Disposition.Default == 0 {
					videoIndex = index
				}
				info.ExtraVideoCount++
			}
		case "audio":
			rate, _ := strconv.ParseInt(s.Bitrate, 10, 64)
			info.Audio = append(info.Audio, AudioTrack{Index: s.Index, Codec: s.Codec, Language: s.Tags["language"], Title: s.Tags["title"], Channels: s.Channels, Bitrate: rate, Default: s.Disposition.Default != 0})
		case "subtitle":
			info.SubtitleCount++
		}
	}
	if videoIndex < 0 {
		return Info{}, fault("invalidVideo", nil)
	}
	s := data.Streams[videoIndex]
	info.ExtraVideoCount--
	info.VideoIndex = s.Index
	info.VideoCodec = s.Codec
	info.VideoBitrate, _ = strconv.ParseInt(s.Bitrate, 10, 64)
	info.FrameRate = s.FPS
	info.FPS = ratio(s.FPS)
	if info.FPS <= 0 {
		info.FrameRate = s.Rate
		info.FPS = ratio(s.Rate)
	}
	if info.Duration <= 0 {
		info.Duration = ratio(s.Duration)
	}
	if info.Duration <= 0 || info.Duration > 1e9 {
		return Info{}, fault("invalidDuration", nil)
	}
	rotation := ratio(s.Tags["rotate"])
	for _, side := range s.SideData {
		if strings.Contains(strings.ToLower(side.Type), "display matrix") {
			rotation = side.Rotation
		}
		if strings.Contains(strings.ToLower(side.Type), "dovi") || strings.Contains(strings.ToLower(side.Type), "dolby") {
			info.HDR = "dolby-vision"
		}
	}
	if info.HDR == "" {
		switch s.Transfer {
		case "smpte2084":
			info.HDR = "pq"
		case "arib-std-b67":
			info.HDR = "hlg"
		default:
			if s.Primaries == "bt2020" && (s.Transfer == "unknown" || s.Transfer == "") {
				info.HDR = "unknown"
			}
		}
	}
	if strings.HasPrefix(s.CodecTag, "dv") {
		info.HDR = "dolby-vision"
	}
	info.Rotation = ((int(math.Round(rotation)) % 360) + 360) % 360
	sar := ratio(s.SAR)
	if sar <= 0 {
		sar = 1
	}
	info.Width = int(math.Round(float64(s.Width) * sar))
	info.Height = s.Height
	if info.Rotation == 90 || info.Rotation == 270 {
		info.Width, info.Height = info.Height, info.Width
	}
	if info.Width < 2 || info.Height < 2 {
		return Info{}, fault("invalidVideo", nil)
	}
	return info, nil
}
