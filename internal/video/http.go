package video

import (
	"context"
	"crypto/subtle"
	"encoding/json"
	"errors"
	"io"
	"mime"
	"net/http"
	"os"
	"strconv"
	"strings"

	"github.com/go-chi/chi/v5"
)

type API struct {
	Manager      *Manager
	Token        string
	ControlToken string
	Origins      []string
}

func (a *API) Router() http.Handler {
	r := chi.NewRouter()
	// Media uses an unguessable per-file capability because media elements cannot
	// attach bearer headers. Never log media request URLs or capability values.
	r.Get("/media/{cap}", a.serveMedia)
	r.Group(func(r chi.Router) {
		r.Use(a.authorize)
		r.Post("/inputs", a.upload)
		r.Post("/inputs/local", a.local)
		r.Delete("/inputs/{id}", func(w http.ResponseWriter, r *http.Request) {
			if err := a.Manager.ReleaseInput(chi.URLParam(r, "id")); err != nil {
				writeError(w, err)
				return
			}
			w.WriteHeader(204)
		})
		r.Post("/jobs", a.start)
		r.Get("/jobs/{id}", func(w http.ResponseWriter, r *http.Request) {
			value, err := a.Manager.Get(chi.URLParam(r, "id"))
			if err != nil {
				writeError(w, err)
				return
			}
			writeJSON(w, value)
		})
		r.Post("/jobs/{id}/cancel", func(w http.ResponseWriter, r *http.Request) {
			if err := a.Manager.Cancel(chi.URLParam(r, "id")); err != nil {
				writeError(w, err)
				return
			}
			w.WriteHeader(204)
		})
		r.Delete("/jobs/{id}", func(w http.ResponseWriter, r *http.Request) {
			if err := a.Manager.ReleaseJob(chi.URLParam(r, "id")); err != nil {
				writeError(w, err)
				return
			}
			w.WriteHeader(204)
		})
		r.Get("/jobs/{id}/file", a.download)
		r.Get("/activity", func(w http.ResponseWriter, r *http.Request) {
			writeJSON(w, map[string]bool{"active": a.Manager.Active()})
		})
		r.Post("/process", a.legacy)
	})
	return r
}
func equalSecret(left, right string) bool {
	return right != "" && subtle.ConstantTimeCompare([]byte(left), []byte(right)) == 1
}
func (a *API) allowedOrigin(origin, host string) bool {
	if origin == "" {
		return true
	}
	for _, allowed := range a.Origins {
		if origin == allowed {
			return true
		}
	}
	return a.Token == "" && (origin == "http://"+host || origin == "http://127.0.0.1:5173" || origin == "http://localhost:5173")
}
func (a *API) authorize(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("Referrer-Policy", "no-referrer")
		if !a.allowedOrigin(r.Header.Get("Origin"), r.Host) {
			writeError(w, fault("forbidden", nil))
			return
		}
		if a.Token != "" && !equalSecret(strings.TrimPrefix(r.Header.Get("Authorization"), "Bearer "), a.Token) {
			writeError(w, fault("forbidden", nil))
			return
		}
		next.ServeHTTP(w, r)
	})
}
func writeJSON(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(v)
}
func writeError(w http.ResponseWriter, err error) {
	code := ErrorCode(err)
	status := 400
	switch code {
	case "notFound":
		status = 404
	case "forbidden":
		status = 403
	case "busy":
		status = 409
	case "fileTooLarge":
		status = 413
	case "processingFailed", "probeFailed", "encoderUnavailable", "diskSpace":
		status = 500
	}
	if errors.Is(err, context.Canceled) {
		code = "cancelled"
		status = 499
	}
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(map[string]string{"error": code})
}
func decode(r *http.Request, v any) error {
	reader := io.LimitReader(r.Body, 8193)
	d := json.NewDecoder(reader)
	d.DisallowUnknownFields()
	if err := d.Decode(v); err != nil {
		return fault("invalidSettings", err)
	}
	var extra any
	if d.Decode(&extra) != io.EOF {
		return fault("invalidSettings", nil)
	}
	return nil
}
func (a *API) local(w http.ResponseWriter, r *http.Request) {
	if !equalSecret(r.Header.Get("X-PicPress-Control"), a.ControlToken) {
		writeError(w, fault("forbidden", nil))
		return
	}
	var body struct {
		Path string `json:"path"`
	}
	if err := decode(r, &body); err != nil {
		writeError(w, err)
		return
	}
	input, err := a.Manager.RegisterPath(r.Context(), body.Path)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, input)
}
func (a *API) receive(w http.ResponseWriter, r *http.Request) (*Input, map[string]string, error) {
	r.Body = http.MaxBytesReader(w, r.Body, MaxInputBytes+(1<<20))
	reader, err := r.MultipartReader()
	if err != nil {
		return nil, nil, fault("invalidVideo", err)
	}
	var input *Input
	fields := map[string]string{}
	success := false
	defer func() {
		if !success && input != nil {
			a.Manager.ReleaseInput(input.ID)
		}
	}()
	for {
		part, e := reader.NextPart()
		if e == io.EOF {
			break
		}
		if e != nil {
			return nil, nil, fault("fileTooLarge", e)
		}
		if part.FileName() != "" {
			if input != nil || part.FormName() != "file" {
				part.Close()
				return nil, nil, fault("invalidVideo", nil)
			}
			input, err = a.Manager.RegisterUpload(r.Context(), part, part.FileName())
			part.Close()
			if err != nil {
				return nil, nil, err
			}
		} else {
			value, e := io.ReadAll(io.LimitReader(part, 8193))
			part.Close()
			if e != nil || len(value) > 8192 {
				return nil, nil, fault("invalidSettings", e)
			}
			fields[part.FormName()] = string(value)
			if len(fields) > 20 {
				return nil, nil, fault("invalidSettings", nil)
			}
		}
	}
	if input == nil {
		return nil, nil, fault("invalidVideo", nil)
	}
	success = true
	return input, fields, nil
}
func (a *API) upload(w http.ResponseWriter, r *http.Request) {
	input, _, err := a.receive(w, r)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, input)
}
func (a *API) start(w http.ResponseWriter, r *http.Request) {
	var body struct {
		InputID string `json:"inputId"`
		Params  Params `json:"params"`
	}
	body.Params = DefaultParams()
	if err := decode(r, &body); err != nil {
		writeError(w, err)
		return
	}
	snapshot, err := a.Manager.Start(body.InputID, body.Params)
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, snapshot)
}
func (a *API) serveMedia(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Referrer-Policy", "no-referrer")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	a.Manager.mu.Lock()
	entry, ok := a.Manager.media[chi.URLParam(r, "cap")]
	a.Manager.mu.Unlock()
	if !ok {
		http.NotFound(w, r)
		return
	}
	file, err := os.Open(entry.path)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	defer file.Close()
	st, err := file.Stat()
	if err != nil {
		http.NotFound(w, r)
		return
	}
	if strings.HasSuffix(strings.ToLower(entry.name), ".mov") {
		w.Header().Set("Content-Type", "video/quicktime")
	}
	if r.URL.Query().Get("download") == "1" {
		w.Header().Set("Content-Disposition", mime.FormatMediaType("attachment", map[string]string{"filename": entry.name}))
	}
	http.ServeContent(w, r, entry.name, st.ModTime(), file)
}
func (a *API) download(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	value, err := a.Manager.Get(id)
	if err != nil {
		writeError(w, err)
		return
	}
	if value.State != "done" || value.Result == nil {
		writeError(w, fault("notFound", nil))
		return
	}
	a.Manager.mu.Lock()
	entry, ok := a.Manager.jobs[id]
	if !ok {
		a.Manager.mu.Unlock()
		writeError(w, fault("notFound", nil))
		return
	}
	path := entry.path
	a.Manager.mu.Unlock()
	a.sendFile(w, r, path, value.Result.Name, value.Params.Format)
}
func (a *API) sendFile(w http.ResponseWriter, r *http.Request, path, name, format string) {
	file, err := os.Open(path)
	if err != nil {
		writeError(w, fault("notFound", err))
		return
	}
	defer file.Close()
	st, err := file.Stat()
	if err != nil {
		writeError(w, fault("notFound", err))
		return
	}
	contentType := "video/" + format
	if format == "mov" {
		contentType = "video/quicktime"
	}
	w.Header().Set("Content-Type", contentType)
	w.Header().Set("Content-Disposition", mime.FormatMediaType("attachment", map[string]string{"filename": name}))
	w.Header().Set("Content-Length", strconv.FormatInt(st.Size(), 10))
	http.ServeContent(w, r, name, st.ModTime(), file)
}

// Keep the original API for direct clients, but stream both upload and result.
func (a *API) legacy(w http.ResponseWriter, r *http.Request) {
	input, fields, err := a.receive(w, r)
	if err != nil {
		writeError(w, err)
		return
	}
	defer a.Manager.ReleaseInput(input.ID)
	p := DefaultParams()
	if format := fields["format"]; format == "webm" || format == "mov" {
		p.Format = format
	}
	if q, e := strconv.Atoi(fields["quality"]); e == nil {
		p.Quality = q
	}
	if size, e := strconv.ParseFloat(fields["max_size_mb"], 64); e == nil && size > 0 {
		p.Mode = "size"
		p.MaxSizeMB = size
	}
	value, err := a.Manager.Start(input.ID, p)
	if err != nil {
		writeError(w, err)
		return
	}
	defer a.Manager.ReleaseJob(value.ID)
	value, err = a.Manager.Wait(r.Context(), value.ID)
	if err != nil {
		writeError(w, err)
		return
	}
	if value.State != "done" {
		writeError(w, fault(value.Error, nil))
		return
	}
	a.Manager.mu.Lock()
	path := a.Manager.jobs[value.ID].path
	a.Manager.mu.Unlock()
	a.sendFile(w, r, path, value.Result.Name, value.Params.Format)
}
