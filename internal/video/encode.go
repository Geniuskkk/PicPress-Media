package video

import (
	"bufio"
	"bytes"
	"context"
	"fmt"
	"math"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"time"
)

type boundedBuffer struct {
	data  []byte
	limit int
}

func (b *boundedBuffer) Write(p []byte) (int, error) {
	n := len(p)
	b.data = append(b.data, p...)
	if len(b.data) > b.limit {
		b.data = b.data[len(b.data)-b.limit:]
	}
	return n, nil
}
func (b *boundedBuffer) Bytes() []byte { return b.data }
func dimensions(info Info, p Params) (int, int) {
	scale := 1.0
	if p.Width > 0 {
		scale = math.Min(1, math.Min(float64(p.Width)/float64(info.Width), float64(p.Height)/float64(info.Height)))
	}
	w := int(math.Floor(float64(info.Width)*scale/2)) * 2
	h := int(math.Floor(float64(info.Height)*scale/2)) * 2
	return max(2, w), max(2, h)
}
func buildArgs(inputPath, outputPath string, info Info, p Params, videoK int) []string {
	args := []string{"-hide_banner", "-nostdin", "-y", "-i", inputPath, "-map", fmt.Sprintf("0:%d", info.VideoIndex), "-map_metadata", "-1", "-sn", "-dn"}
	audio, audioK := p.audio(info)
	if audioK > 0 {
		args = append(args, "-map", fmt.Sprintf("0:%d", audio.Index))
	} else {
		args = append(args, "-an")
	}
	if p.Format != "webm" {
		preset := map[string]string{"fast": "veryfast", "standard": "medium", "slow": "slow"}[p.Speed]
		args = append(args, "-c:v", "libx264", "-preset", preset)
	} else {
		cpu := map[string]string{"fast": "6", "standard": "2", "slow": "0"}[p.Speed]
		args = append(args, "-c:v", "libvpx-vp9", "-deadline", "good", "-cpu-used", cpu, "-row-mt", "1")
	}
	if p.Mode == "quality" {
		args = append(args, "-crf", strconv.Itoa(40-(p.Quality-1)*22/99))
		if p.Format == "webm" {
			args = append(args, "-b:v", "0")
		}
	} else {
		args = append(args, "-b:v", fmt.Sprintf("%dk", max(1, videoK)))
		if p.Format != "webm" {
			args = append(args, "-maxrate", fmt.Sprintf("%dk", max(1, videoK)), "-bufsize", fmt.Sprintf("%dk", max(2, videoK*2)))
		}
	}
	var filters []string
	if info.HDR == "pq" || info.HDR == "hlg" {
		filters = append(filters, "zscale=t=linear:npl=100", "format=gbrpf32le", "zscale=p=bt709", "tonemap=tonemap=hable:desat=0", "zscale=t=bt709:m=bt709:r=tv")
		args = append(args, "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709", "-color_range", "tv")
	}
	w, h := dimensions(info, p)
	filters = append(filters, fmt.Sprintf("scale=%d:%d", w, h), "setsar=1")
	if p.FPS > 0 {
		filters = append(filters, "fps="+strconv.FormatFloat(p.FPS, 'f', -1, 64))
		args = append(args, "-fps_mode", "cfr")
	} else {
		args = append(args, "-fps_mode", "passthrough")
	}
	args = append(args, "-vf", strings.Join(filters, ","), "-pix_fmt", "yuv420p", "-metadata:s:v:0", "rotate=0")
	if audioK > 0 {
		codec := "aac"
		if p.Format == "webm" {
			codec = "libopus"
		}
		args = append(args, "-c:a", codec, "-b:a", fmt.Sprintf("%dk", audioK))
		if audio.Language != "" {
			args = append(args, "-metadata:s:a:0", "language="+audio.Language)
		}
	}
	if p.Format != "webm" {
		args = append(args, "-movflags", "+faststart")
	}
	return append(args, "-progress", "pipe:1", "-nostats", outputPath)
}
func supportsHDR(ctx context.Context) bool {
	cmd := exec.CommandContext(ctx, ffmpegBin(), "-hide_banner", "-filters")
	var out boundedBuffer
	out.limit = 512 * 1024
	cmd.Stdout = &out
	cmd.Stderr = &out
	if cmd.Run() != nil {
		return false
	}
	v := string(out.Bytes())
	return strings.Contains(v, " zscale ") && strings.Contains(v, " tonemap ")
}
func runCommand(ctx context.Context, args []string, duration float64, onProgress func(float64)) error {
	cmd := exec.CommandContext(ctx, ffmpegBin(), args...)
	var stderr boundedBuffer
	stderr.limit = 16384
	cmd.Stderr = &stderr
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		return fault("processingFailed", err)
	}
	if err = cmd.Start(); err != nil {
		return fault("encoderUnavailable", err)
	}
	scanner := bufio.NewScanner(stdout)
	for scanner.Scan() {
		key, value, ok := strings.Cut(scanner.Text(), "=")
		if ok && key == "out_time_us" {
			n, _ := strconv.ParseFloat(value, 64)
			onProgress(math.Max(0, math.Min(99.5, n/1e6/duration*100)))
		}
	}
	waitErr := cmd.Wait()
	if ctx.Err() != nil {
		return ctx.Err()
	}
	if waitErr != nil {
		code := "processingFailed"
		if bytes.Contains(stderr.Bytes(), []byte("No space left")) {
			code = "diskSpace"
		}
		return fault(code, fmt.Errorf("%w: %s", waitErr, stderr.Bytes()))
	}
	if scanner.Err() != nil {
		return fault("processingFailed", scanner.Err())
	}
	return nil
}
func (m *Manager) run(ctx context.Context, j *job) {
	fail := func(err error) {
		os.RemoveAll(j.dir)
		m.update(j, func(s *Snapshot) {
			s.Elapsed = time.Since(j.started).Seconds()
			s.State = "error"
			s.Error = ErrorCode(err)
			s.Stage = "error"
			if ctx.Err() != nil {
				s.State = "cancelled"
				s.Stage = "cancelled"
				s.Error = ""
			}
		})
	}
	p, info := j.snapshot.Params, j.input.Info
	if _, err := validateFile(j.input.path); err != nil {
		fail(err)
		return
	}
	if info.HDR != "" && !supportsHDR(ctx) {
		fail(fault("hdrUnavailable", nil))
		return
	}
	_, audioK := p.audio(info)
	target := int64(0)
	videoK := int(p.BitrateMbps * 1000)
	estimate := info.Size
	if p.Mode == "size" {
		target = int64(p.MaxSizeMB * 1e6)
		videoK = max(1, int(float64(target)*8*0.96/info.Duration/1000)-audioK)
		estimate = target
	} else if p.Mode == "bitrate" {
		estimate = int64((p.BitrateMbps*1e6 + float64(audioK)*1000) * info.Duration / 8)
	}
	if p.Mode == "quality" {
		estimate = min(estimate, 128<<20)
	}
	if available, err := freeSpace(j.dir); err == nil && available < estimate+(64<<20) {
		fail(fault("diskSpace", nil))
		return
	}
	attempts := 1
	if p.Mode == "size" {
		attempts = 3
	}
	bestPath := ""
	bestSize := int64(math.MaxInt64)
	for attempt := 1; attempt <= attempts; attempt++ {
		if err := ctx.Err(); err != nil {
			fail(err)
			return
		}
		stage := "encoding"
		if attempt > 1 {
			stage = "retrying"
		}
		m.update(j, func(s *Snapshot) { s.Attempt = attempt; s.Stage = stage; s.Progress = 0 })
		output := filepath.Join(j.dir, fmt.Sprintf("attempt-%d.%s", attempt, p.Format))
		err := runCommand(ctx, buildArgs(j.input.path, output, info, p, videoK), info.Duration, func(v float64) { m.update(j, func(s *Snapshot) { s.Progress = v }) })
		if err != nil {
			fail(err)
			return
		}
		m.update(j, func(s *Snapshot) { s.Stage = "verifying" })
		st, err := os.Stat(output)
		if err != nil {
			fail(fault("processingFailed", err))
			return
		}
		if st.Size() < bestSize {
			if bestPath != "" {
				os.Remove(bestPath)
			}
			bestPath = output
			bestSize = st.Size()
		} else {
			os.Remove(output)
		}
		if target == 0 || bestSize <= target {
			break
		}
		videoK = max(1, int(float64(videoK)*float64(target)/float64(st.Size())*0.93))
	}
	resultInfo, err := probe(ctx, bestPath, outputName(info.Name, p.Format), false)
	if err != nil {
		fail(err)
		return
	}
	if err := ctx.Err(); err != nil {
		fail(err)
		return
	}
	m.mu.Lock()
	if ctx.Err() != nil {
		m.mu.Unlock()
		fail(ctx.Err())
		return
	}
	defer m.mu.Unlock()
	j.path = bestPath
	m.media[j.mediaID] = media{path: bestPath, name: resultInfo.Name}
	j.snapshot.Result = &Result{Info: resultInfo, Name: resultInfo.Name, PreviewURL: "/api/video/media/" + j.mediaID, TargetBytes: target, MetTarget: target == 0 || bestSize <= target}
	j.snapshot.State = "done"
	j.snapshot.Stage = "done"
	j.snapshot.Progress = 100
	j.snapshot.Elapsed = time.Since(j.started).Seconds()
}
