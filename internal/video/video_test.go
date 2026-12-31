package video

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"
)

func binaries(t *testing.T) {
	t.Helper()
	root, err := filepath.Abs("../..")
	if err != nil {
		t.Fatal(err)
	}
	ext := ""
	if runtime.GOOS == "windows" {
		ext = ".exe"
	}
	bin := os.Getenv("PIC_PRESS_TEST_BIN_DIR")
	tool := func(name string) string {
		if bin != "" {
			return filepath.Join(bin, name+ext)
		}
		return filepath.Join(root, "sidecar-bin", "media", name+ext)
	}
	ffmpeg, ffprobe := tool("ffmpeg"), tool("ffprobe")
	for _, path := range []string{ffmpeg, ffprobe} {
		if _, err := os.Stat(path); err != nil {
			if bin != "" {
				t.Fatal(err)
			}
			t.Skipf("run npm run build:media before video tests: %v", err)
		}
	}
	t.Setenv("FFMPEG_PATH", ffmpeg)
	t.Setenv("FFPROBE_PATH", ffprobe)
}
func generate(t *testing.T, args ...string) {
	t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, ffmpegBin(), append([]string{"-v", "error", "-y"}, args...)...)
	if out, err := cmd.CombinedOutput(); err != nil {
		t.Fatalf("fixture: %v %s", err, out)
	}
}
func fixture(t *testing.T) string {
	t.Helper()
	binaries(t)
	path := filepath.Join(t.TempDir(), "input.mp4")
	generate(t, "-f", "lavfi", "-i", "testsrc2=size=160x96:rate=30", "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=48000", "-f", "lavfi", "-i", "sine=frequency=880:sample_rate=48000", "-t", "2", "-map", "0:v", "-map", "1:a", "-map", "2:a", "-c:v", "libx264", "-c:a", "aac", "-metadata:s:a:0", "language=eng", "-metadata:s:a:1", "language=zho", "-disposition:a:0", "0", "-disposition:a:1", "default", "-movflags", "+faststart", path)
	return path
}
func manager(t *testing.T) *Manager {
	t.Helper()
	m, err := NewManager(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(m.Close)
	return m
}
func complete(t *testing.T, m *Manager, input string, p Params) Snapshot {
	t.Helper()
	value, err := m.Start(input, p)
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	value, err = m.Wait(ctx, value.ID)
	if err != nil {
		t.Fatal(err)
	}
	if value.State != "done" {
		t.Fatalf("job %s: %+v", value.State, value)
	}
	return value
}
func TestInputLimitAndSettings(t *testing.T) {
	path := filepath.Join(t.TempDir(), "large.mp4")
	file, err := os.Create(path)
	if err != nil {
		t.Fatal(err)
	}
	defer file.Close()
	if err = file.Truncate(MaxInputBytes); err != nil {
		t.Fatal(err)
	}
	if _, err = validateFile(path); err != nil {
		t.Fatalf("10 GB must be accepted by size validation: %v", err)
	}
	file.Truncate(MaxInputBytes + 1)
	if _, err = validateFile(path); ErrorCode(err) != "fileTooLarge" {
		t.Fatal(err)
	}
	if _, err = validateMediaFile(path, false); err != nil {
		t.Fatalf("input limit must not reject a larger encoded result: %v", err)
	}
	p := DefaultParams()
	p.FPS = 60
	if ErrorCode(p.Validate(Info{FPS: 30})) != "frameRateIncrease" {
		t.Fatal("up-conversion accepted")
	}
	p.FPS = 0
	p.Mode = "bitrate"
	p.BitrateMbps = 0.09
	if p.Validate(Info{}) == nil {
		t.Fatal("invalid bitrate")
	}
}
func TestFileJobsAudioResizeFramesAndSize(t *testing.T) {
	path := fixture(t)
	m := manager(t)
	input, err := m.RegisterPath(context.Background(), path)
	if err != nil {
		t.Fatal(err)
	}
	if input.Info.Width != 160 || input.Info.Height != 96 || len(input.Info.Audio) != 2 || !input.Info.Audio[1].Default {
		t.Fatalf("probe: %+v", input.Info)
	}
	p := DefaultParams()
	p.Mode = "bitrate"
	p.BitrateMbps = 0.2
	p.Width = 100
	p.Height = 100
	p.FPS = 24
	p.AudioTrack = input.Info.Audio[0].Index
	p.Speed = "fast"
	value := complete(t, m, input.ID, p)
	if value.Result.Info.Width != 100 || value.Result.Info.Height != 60 || value.Result.Info.FPS != 24 || len(value.Result.Info.Audio) != 1 || value.Result.Info.Audio[0].Language != "eng" {
		t.Fatalf("output: %+v", value.Result.Info)
	}
	p.Format = "webm"
	p.Mute = true
	value = complete(t, m, input.ID, p)
	if len(value.Result.Info.Audio) != 0 || value.Result.Info.VideoCodec != "vp9" {
		t.Fatalf("webm: %+v", value.Result.Info)
	}
	p = DefaultParams()
	p.Mode = "size"
	p.MaxSizeMB = 0.035
	p.Mute = true
	p.Speed = "fast"
	value = complete(t, m, input.ID, p)
	if value.Result.MetTarget != (value.Result.Info.Size <= 35000) {
		t.Fatal("target status is not actual-byte based")
	}
	if value.Attempt > 3 {
		t.Fatal("unbounded retries")
	}
	p.MaxSizeMB = 0.001
	value = complete(t, m, input.ID, p)
	if value.Result.MetTarget || value.Attempt != 3 {
		t.Fatalf("impossible target: %+v", value)
	}
}
func TestRotationAndHDR(t *testing.T) {
	path := fixture(t)
	rotated := filepath.Join(t.TempDir(), "portrait.mp4")
	// Set the display matrix explicitly: newer FFmpeg builds no longer turn a
	// rotate metadata tag into a matrix when remuxing.
	generate(t, "-display_rotation:v:0", "90", "-i", path, "-c", "copy", rotated)
	m := manager(t)
	input, err := m.RegisterPath(context.Background(), rotated)
	if err != nil {
		t.Fatal(err)
	}
	if input.Info.Width != 96 || input.Info.Height != 160 {
		t.Fatalf("rotation: %+v", input.Info)
	}
	p := DefaultParams()
	p.Mute = true
	p.Speed = "fast"
	value := complete(t, m, input.ID, p)
	if value.Result.Info.Width != 96 || value.Result.Info.Height != 160 {
		t.Fatalf("rotated output: %+v", value.Result.Info)
	}
	for _, transfer := range []string{"smpte2084", "arib-std-b67"} {
		hdr := filepath.Join(t.TempDir(), "hdr.mkv")
		generate(t, "-f", "lavfi", "-i", "testsrc2=size=96x64:rate=10", "-t", "0.5", "-c:v", "ffv1", "-vf",
			"format=yuv420p10le,setparams=color_primaries=bt2020:colorspace=bt2020nc:color_trc="+transfer, hdr)
		input, err = m.RegisterPath(context.Background(), hdr)
		if err != nil {
			t.Fatal(err)
		}
		if want := map[string]string{"smpte2084": "pq", "arib-std-b67": "hlg"}[transfer]; input.Info.HDR != want {
			t.Fatalf("expected %s HDR, got %q", want, input.Info.HDR)
		}
		value = complete(t, m, input.ID, p)
		if value.Result.Info.HDR != "" {
			t.Fatal("SDR not produced")
		}
		var out boundedBuffer
		out.limit = 10000
		cmd := exec.Command(ffprobeBin(), "-v", "error", "-show_entries", "stream=color_transfer,color_primaries,pix_fmt", "-of", "json", m.jobs[value.ID].path)
		cmd.Stdout = &out
		if err = cmd.Run(); err != nil {
			t.Fatal(err)
		}
		if !strings.Contains(string(out.Bytes()), "bt709") || !strings.Contains(string(out.Bytes()), "yuv420p") {
			t.Fatalf("SDR color metadata: %s", out.Bytes())
		}
	}
}
func TestCancellationAndCleanup(t *testing.T) {
	path := fixture(t)
	m := manager(t)
	input, err := m.RegisterPath(context.Background(), path)
	if err != nil {
		t.Fatal(err)
	}
	value, err := m.Start(input.ID, DefaultParams())
	if err != nil {
		t.Fatal(err)
	}
	m.Cancel(value.ID)
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	value, err = m.Wait(ctx, value.ID)
	if err != nil {
		t.Fatal(err)
	}
	if value.State != "cancelled" {
		t.Fatalf("cancel: %+v", value)
	}
	m.ReleaseJob(value.ID)
	m.ReleaseInput(input.ID)
	if _, err = os.Stat(path); err != nil {
		t.Fatal("source was removed")
	}
	m.Close()
	if _, err = os.Stat(m.root); !os.IsNotExist(err) {
		t.Fatal("workspace not cleaned")
	}
}
func TestAPIAuthorizationRangeAndLegacyStreaming(t *testing.T) {
	path := fixture(t)
	m := manager(t)
	a := &API{Manager: m, Token: "session", ControlToken: "control", Origins: []string{"null"}}
	r := chi.NewRouter()
	r.Mount("/api/video", a.Router())
	serve := func(req *http.Request) (*http.Response, error) {
		recorder := httptest.NewRecorder()
		r.ServeHTTP(recorder, req)
		return recorder.Result(), nil
	}
	base := "http://127.0.0.1"
	request := func(method, route, body, token, control, origin string) *http.Response {
		t.Helper()
		req, _ := http.NewRequest(method, base+route, strings.NewReader(body))
		if token != "" {
			req.Header.Set("Authorization", "Bearer "+token)
		}
		req.Header.Set("X-PicPress-Control", control)
		req.Header.Set("Origin", origin)
		resp, err := serve(req)
		if err != nil {
			t.Fatal(err)
		}
		return resp
	}
	body, _ := json.Marshal(map[string]string{"path": path})
	for _, tc := range []struct{ token, control, origin string }{{"", "control", "null"}, {"session", "", "null"}, {"session", "control", "https://evil.example"}} {
		resp := request("POST", "/api/video/inputs/local", string(body), tc.token, tc.control, tc.origin)
		resp.Body.Close()
		if resp.StatusCode != 403 {
			t.Fatalf("auth accepted: %d", resp.StatusCode)
		}
	}
	resp := request("POST", "/api/video/inputs/local", string(body), "session", "control", "null")
	var input Input
	if err := json.NewDecoder(resp.Body).Decode(&input); err != nil {
		t.Fatal(err)
	}
	resp.Body.Close()
	if input.ID == "" {
		t.Fatal("no input")
	}
	req, _ := http.NewRequest("GET", base+input.PreviewURL, nil)
	req.Header.Set("Range", "bytes=0-15")
	resp, err := serve(req)
	if err != nil {
		t.Fatal(err)
	}
	data, _ := io.ReadAll(resp.Body)
	resp.Body.Close()
	if resp.StatusCode != 206 || len(data) != 16 {
		t.Fatalf("Range failed: %d %d", resp.StatusCode, len(data))
	}
	p := DefaultParams()
	p.Format = "mov"
	value := complete(t, m, input.ID, p)
	output := value.Result
	if !strings.HasSuffix(output.Name, ".mov") || output.Info.VideoCodec != "h264" ||
		len(output.Info.Audio) != 1 || output.Info.Audio[0].Codec != "aac" {
		t.Fatalf("MOV output: %+v", output)
	}
	for _, route := range []string{output.PreviewURL, "/api/video/jobs/" + value.ID + "/file"} {
		resp := request("GET", route, "", "session", "", "null")
		data, err := io.ReadAll(resp.Body)
		resp.Body.Close()
		if err != nil || resp.StatusCode != 200 || resp.Header.Get("Content-Type") != "video/quicktime" ||
			len(data) < 12 || string(data[4:12]) != "ftypqt  " {
			t.Fatalf("expected QuickTime at %s, got %d %v", route, resp.StatusCode, resp.Header)
		}
	}
	var form bytes.Buffer
	writer := multipart.NewWriter(&form)
	part, _ := writer.CreateFormFile("file", "input.mp4")
	source, _ := os.Open(path)
	io.Copy(part, source)
	source.Close()
	writer.WriteField("format", "webm")
	writer.Close()
	req, _ = http.NewRequest("POST", base+"/api/video/process", &form)
	req.Header.Set("Content-Type", writer.FormDataContentType())
	req.Header.Set("Authorization", "Bearer session")
	resp, err = serve(req)
	if err != nil {
		t.Fatal(err)
	}
	data, _ = io.ReadAll(resp.Body)
	resp.Body.Close()
	if resp.StatusCode != 200 || len(data) == 0 || !strings.Contains(resp.Header.Get("Content-Type"), "video/webm") {
		t.Fatalf("legacy %d: %s", resp.StatusCode, data)
	}
}
