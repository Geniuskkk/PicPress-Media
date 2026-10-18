package video

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"io"
	"os"
	"path/filepath"
	"sync"
	"time"
)

type job struct {
	snapshot Snapshot
	input    *Input
	path     string
	dir      string
	mediaID  string
	started  time.Time
	cancel   context.CancelFunc
	done     chan struct{}
}
type media struct {
	path, name string
	modified   time.Time
}
type Manager struct {
	mu        sync.Mutex
	inputs    map[string]*Input
	jobs      map[string]*job
	media     map[string]media
	root      string
	ownedBase string
	ctx       context.Context
	cancel    context.CancelFunc
	wg        sync.WaitGroup
	closed    bool
	importing int
}

func randomID() string {
	var b [24]byte
	if _, err := rand.Read(b[:]); err != nil {
		panic(err)
	}
	return hex.EncodeToString(b[:])
}
func NewManager(workDir string) (*Manager, error) {
	owned := ""
	if workDir == "" {
		var err error
		workDir, err = os.MkdirTemp("", "picpress-video-")
		if err != nil {
			return nil, err
		}
		owned = workDir
	}
	root := filepath.Join(workDir, "session")
	// Electron provides a private user-data directory and enforces one instance.
	if err := os.RemoveAll(root); err != nil {
		return nil, err
	}
	if err := os.MkdirAll(root, 0700); err != nil {
		return nil, err
	}
	ctx, cancel := context.WithCancel(context.Background())
	return &Manager{inputs: map[string]*Input{}, jobs: map[string]*job{}, media: map[string]media{}, root: root, ownedBase: owned, ctx: ctx, cancel: cancel}, nil
}
func (m *Manager) beginImport(ctx context.Context) (context.Context, func(), error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.closed {
		return nil, nil, fault("unavailable", nil)
	}
	if m.activeLocked() || m.importing > 0 {
		return nil, nil, fault("busy", nil)
	}
	m.importing++
	m.wg.Add(1)
	merged, cancel := context.WithCancel(ctx)
	stop := context.AfterFunc(m.ctx, cancel)
	return merged, func() {
		stop()
		cancel()
		m.mu.Lock()
		m.importing--
		m.mu.Unlock()
		m.wg.Done()
	}, nil
}
func (m *Manager) RegisterPath(ctx context.Context, path string) (*Input, error) {
	ctx, finish, err := m.beginImport(ctx)
	if err != nil {
		return nil, err
	}
	defer finish()
	if !filepath.IsAbs(path) {
		return nil, fault("fileUnavailable", nil)
	}
	return m.register(ctx, path, filepath.Base(path), "")
}
func (m *Manager) RegisterUpload(ctx context.Context, r io.Reader, name string) (*Input, error) {
	ctx, finish, err := m.beginImport(ctx)
	if err != nil {
		return nil, err
	}
	defer finish()
	dir, err := os.MkdirTemp(m.root, "input-")
	if err != nil {
		return nil, fault("diskSpace", err)
	}
	success := false
	defer func() {
		if !success {
			os.RemoveAll(dir)
		}
	}()
	path := filepath.Join(dir, "source"+safeExtension(name))
	out, err := os.OpenFile(path, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
	if err != nil {
		return nil, fault("diskSpace", err)
	}
	count, copyErr := copyContext(ctx, out, io.LimitReader(r, MaxInputBytes+1))
	closeErr := out.Close()
	if ctx.Err() != nil {
		return nil, ctx.Err()
	}
	if count > MaxInputBytes {
		return nil, fault("fileTooLarge", nil)
	}
	if copyErr != nil {
		return nil, fault("uploadFailed", copyErr)
	}
	if closeErr != nil {
		return nil, fault("diskSpace", closeErr)
	}
	input, err := m.register(ctx, path, filepath.Base(name), dir)
	if err != nil {
		return nil, err
	}
	success = true
	return input, nil
}
func (m *Manager) register(ctx context.Context, path, name, ownedDir string) (*Input, error) {
	info, err := Probe(ctx, path, name)
	if err != nil {
		return nil, err
	}
	if err = ctx.Err(); err != nil {
		return nil, err
	}
	id, cap := randomID(), randomID()
	input := &Input{ID: id, Info: info, PreviewURL: "/api/video/media/" + cap, path: path, ownedDir: ownedDir}
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.closed {
		return nil, fault("unavailable", nil)
	}
	m.inputs[id] = input
	m.media[cap] = media{path: path, name: name}
	return input, nil
}
func safeExtension(name string) string {
	ext := filepath.Ext(name)
	switch ext {
	case ".mp4", ".mov", ".m4v", ".webm", ".mkv", ".avi", ".wmv":
		return ext
	}
	return ".video"
}
func copyContext(ctx context.Context, w io.Writer, r io.Reader) (int64, error) {
	buf := make([]byte, 256*1024)
	var count int64
	for {
		if err := ctx.Err(); err != nil {
			return count, err
		}
		n, err := r.Read(buf)
		if n > 0 {
			written, e := w.Write(buf[:n])
			count += int64(written)
			if e != nil {
				return count, e
			}
			if written != n {
				return count, io.ErrShortWrite
			}
		}
		if err == io.EOF {
			return count, nil
		}
		if err != nil {
			return count, err
		}
	}
}
func (m *Manager) activeLocked() bool {
	for _, j := range m.jobs {
		if j.snapshot.State == "running" || j.snapshot.State == "cancelling" {
			return true
		}
	}
	return false
}
func (m *Manager) Active() bool {
	m.mu.Lock()
	defer m.mu.Unlock()
	return m.importing > 0 || m.activeLocked()
}
func (m *Manager) Start(inputID string, p Params) (Snapshot, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.closed {
		return Snapshot{}, fault("unavailable", nil)
	}
	if m.activeLocked() || m.importing > 0 {
		return Snapshot{}, fault("busy", nil)
	}
	input, ok := m.inputs[inputID]
	if !ok {
		return Snapshot{}, fault("notFound", nil)
	}
	if err := p.Validate(input.Info); err != nil {
		return Snapshot{}, err
	}
	dir, err := os.MkdirTemp(m.root, "job-")
	if err != nil {
		return Snapshot{}, fault("diskSpace", err)
	}
	ctx, cancel := context.WithCancel(m.ctx)
	id := randomID()
	j := &job{snapshot: Snapshot{ID: id, InputID: inputID, State: "running", Stage: "preparing", Params: p}, input: input, dir: dir, mediaID: randomID(), started: time.Now(), cancel: cancel, done: make(chan struct{})}
	m.jobs[id] = j
	m.wg.Add(1)
	go func() { defer m.wg.Done(); defer close(j.done); m.run(ctx, j) }()
	return j.snapshot, nil
}
func (m *Manager) update(j *job, fn func(*Snapshot)) {
	m.mu.Lock()
	defer m.mu.Unlock()
	fn(&j.snapshot)
}
func (m *Manager) Get(id string) (Snapshot, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	j, ok := m.jobs[id]
	if !ok {
		return Snapshot{}, fault("notFound", nil)
	}
	value := j.snapshot
	if value.State == "running" || value.State == "cancelling" {
		value.Elapsed = time.Since(j.started).Seconds()
	}
	return value, nil
}
func (m *Manager) Input(id string) (*Input, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	v, ok := m.inputs[id]
	if !ok {
		return nil, fault("notFound", nil)
	}
	return v, nil
}
func (m *Manager) Cancel(id string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	j, ok := m.jobs[id]
	if !ok {
		return fault("notFound", nil)
	}
	if j.snapshot.State == "running" {
		j.snapshot.State = "cancelling"
		j.cancel()
	}
	return nil
}
func (m *Manager) Wait(ctx context.Context, id string) (Snapshot, error) {
	m.mu.Lock()
	j, ok := m.jobs[id]
	m.mu.Unlock()
	if !ok {
		return Snapshot{}, fault("notFound", nil)
	}
	select {
	case <-j.done:
		return m.Get(id)
	case <-ctx.Done():
		m.Cancel(id)
		<-j.done
		return Snapshot{}, ctx.Err()
	}
}
func (m *Manager) ReleaseJob(id string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	j, ok := m.jobs[id]
	if !ok {
		return nil
	}
	if j.snapshot.State == "running" || j.snapshot.State == "cancelling" {
		return fault("busy", nil)
	}
	delete(m.jobs, id)
	delete(m.media, j.mediaID)
	return os.RemoveAll(j.dir)
}
func (m *Manager) ReleaseInput(id string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	input, ok := m.inputs[id]
	if !ok {
		return nil
	}
	for _, j := range m.jobs {
		if j.snapshot.InputID == id {
			return fault("busy", nil)
		}
	}
	delete(m.inputs, id)
	for key, v := range m.media {
		if v.path == input.path {
			delete(m.media, key)
		}
	}
	if input.ownedDir != "" {
		return os.RemoveAll(input.ownedDir)
	}
	return nil
}
func (m *Manager) Close() {
	m.mu.Lock()
	if m.closed {
		m.mu.Unlock()
		return
	}
	m.closed = true
	m.cancel()
	m.mu.Unlock()
	m.wg.Wait()
	os.RemoveAll(m.root)
	if m.ownedBase != "" {
		os.RemoveAll(m.ownedBase)
	}
}
