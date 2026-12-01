package rhx

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"log"
	"mime"
	"net"
	"net/http"
	"net/url"
	"os"
	"path"
	"path/filepath"
	"strconv"
	"strings"
	"time"
)

// Dossiers jamais servis en fichiers statiques (la base ne passe que par l'API).
var private = []string{"data/", "serveur/", "code-source/", ".git/", "bin/"}

var types = map[string]string{
	".html": "text/html; charset=utf-8", ".htm": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
	".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json",
	".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".jfif": "image/jpeg",
	".webp": "image/webp", ".gif": "image/gif", ".ico": "image/x-icon", ".webmanifest": "application/manifest+json",
	".txt": "text/plain; charset=utf-8", ".md": "text/markdown; charset=utf-8", ".pdf": "application/pdf",
	".woff2": "font/woff2", ".woff": "font/woff", ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
}

// Server : serveur HTTP de l'application.
type Server struct {
	DB      *DB
	WWW     string
	Logger  *log.Logger
	OnStop  func() // arrêt demandé par POST /api/shutdown (raccourci « Arrêter le serveur »)
	Started time.Time
}

func writeJSON(w http.ResponseWriter, code int, v any) {
	b, err := Marshal(v)
	if err != nil {
		code, b = 500, []byte(`{"error":"encodage"}`)
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Content-Length", strconv.Itoa(len(b)))
	w.WriteHeader(code)
	_, _ = w.Write(b)
}

func isLoopback(r *http.Request) bool {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return false
	}
	ip := net.ParseIP(host)
	return ip != nil && ip.IsLoopback()
}

func (s *Server) logf(format string, a ...any) {
	if s.Logger != nil {
		s.Logger.Printf(format, a...)
	}
}

type statusWriter struct {
	http.ResponseWriter
	code int
}

func (w *statusWriter) WriteHeader(c int) { w.code = c; w.ResponseWriter.WriteHeader(c) }

func (s *Server) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	sw := &statusWriter{ResponseWriter: w, code: 200}
	w = sw
	w.Header().Set("Server", "RHX/"+Version)
	defer func() {
		if !strings.HasPrefix(r.URL.Path, "/api/changes") {
			s.logf("%s %s %d", r.Method, r.URL.RequestURI(), sw.code)
		}
	}()
	if strings.HasPrefix(r.URL.Path, "/api/") {
		switch r.Method {
		case http.MethodGet, http.MethodHead:
			s.apiGet(w, r)
		case http.MethodPost, http.MethodPut:
			s.apiPost(w, r)
		default:
			writeJSON(w, 405, map[string]any{"error": "méthode non autorisée"})
		}
		return
	}
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		http.Error(w, "méthode non autorisée", 405)
		return
	}
	s.static(w, r)
}

func (s *Server) static(w http.ResponseWriter, r *http.Request) {
	p, err := url.PathUnescape(r.URL.EscapedPath())
	if err != nil {
		http.NotFound(w, r)
		return
	}
	rel := strings.TrimLeft(strings.ReplaceAll(p, "\\", "/"), "/")
	for _, x := range private {
		if strings.HasPrefix(strings.ToLower(rel), x) {
			http.NotFound(w, r)
			return
		}
	}
	if strings.Contains(rel, "..") {
		http.NotFound(w, r)
		return
	}
	if rel == "" {
		rel = "index.html"
	}
	full := filepath.Join(s.WWW, filepath.FromSlash(path.Clean("/" + rel)))
	f, err := os.Open(full)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	defer f.Close()
	st, err := f.Stat()
	if err != nil || st.IsDir() {
		http.NotFound(w, r)
		return
	}
	ext := strings.ToLower(filepath.Ext(full))
	ct := types[ext]
	if ct == "" {
		ct = mime.TypeByExtension(ext)
	}
	if ct != "" {
		w.Header().Set("Content-Type", ct)
	}
	if ext == ".html" || rel == "index.html" {
		w.Header().Set("Cache-Control", "no-cache")
	}
	http.ServeContent(w, r, st.Name(), st.ModTime(), f)
}

func (s *Server) apiGet(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	db := s.DB
	switch p := r.URL.Path; {
	case p == "/api/health":
		writeJSON(w, 200, map[string]any{"app": App, "version": Version, "dbId": db.ID, "instance": db.Instance, "rev": db.CurrentRev(),
			"empty": db.IsEmpty(), "dataFile": db.Snap, "recovered": db.Recovered, "server": "rhx-desktop"})
	case p == "/api/db":
		_, files := q["files"]
		writeJSON(w, 200, db.Snapshot(files))
	case p == "/api/changes":
		since := int64(0)
		if v := q.Get("since"); v != "" {
			n, err := strconv.ParseInt(v, 10, 64)
			if err != nil {
				writeJSON(w, 400, map[string]any{"error": "paramètre since invalide"})
				return
			}
			since = n
		}
		writeJSON(w, 200, db.Changes(since, q.Get("client")))
	case p == "/api/audit":
		writeJSON(w, 200, map[string]any{"audit_trail": db.AuditTrail(q.Get("date"))})
	case p == "/api/ledger/last":
		writeJSON(w, 200, map[string]any{"last": db.LastLedger(), "rev": db.CurrentRev()})
	case p == "/api/files":
		writeJSON(w, 200, map[string]any{"files": db.AllFiles()})
	case strings.HasPrefix(p, "/api/files/"):
		f, err := db.GetFile(p[strings.LastIndex(p, "/")+1:])
		var c *Conflict
		if errors.As(err, &c) {
			writeJSON(w, 400, map[string]any{"error": c.Reason})
		} else if f == nil {
			writeJSON(w, 404, map[string]any{"error": "absent"})
		} else {
			writeJSON(w, 200, f)
		}
	default:
		writeJSON(w, 404, map[string]any{"error": "route inconnue"})
	}
}

func (s *Server) apiPost(w http.ResponseWriter, r *http.Request) {
	db := s.DB
	fail := func(err error) {
		var c *Conflict
		if errors.As(err, &c) {
			out := map[string]any{"error": c.Reason}
			for k, v := range c.Extra {
				out[k] = v
			}
			writeJSON(w, 409, out)
			return
		}
		writeJSON(w, 400, map[string]any{"error": "requête invalide : " + err.Error()})
	}
	// Arrêt du serveur (raccourci « Arrêter », désinstallation). En-tête obligatoire : une page
	// web étrangère ne peut pas l'envoyer sans autorisation CORS, que ce serveur ne donne jamais.
	if r.URL.Path == "/api/shutdown" {
		if !isLoopback(r) || r.Header.Get("X-RHX-Control") != "stop" {
			writeJSON(w, 403, map[string]any{"error": "refusé"})
			return
		}
		writeJSON(w, 200, map[string]any{"ok": true})
		if s.OnStop != nil {
			go func() { time.Sleep(200 * time.Millisecond); s.OnStop() }()
		}
		return
	}
	if r.ContentLength > MaxBody {
		fail(conflict("requête trop volumineuse"))
		return
	}
	body, err := io.ReadAll(io.LimitReader(r.Body, MaxBody+1))
	if err != nil {
		fail(err)
		return
	}
	if len(body) > MaxBody {
		fail(conflict("requête trop volumineuse"))
		return
	}
	if len(bytes.TrimSpace(body)) == 0 {
		body = []byte("{}")
	}
	switch r.URL.Path {
	case "/api/ops", "/api/db":
		var req struct {
			Ops    []Op   `json:"ops"`
			Client string `json:"client"`
		}
		if err := json.Unmarshal(body, &req); err != nil {
			fail(err)
			return
		}
		rev, err := db.Commit(req.Ops, req.Client)
		if err != nil {
			fail(err)
			return
		}
		writeJSON(w, 200, map[string]any{"rev": rev, "instance": db.Instance})
	case "/api/files":
		if !json.Valid(body) {
			fail(errors.New("JSON invalide"))
			return
		}
		if err := db.PutFile(body); err != nil {
			fail(err)
			return
		}
		writeJSON(w, 200, map[string]any{"ok": true})
	case "/api/import":
		var req struct {
			Data   map[string]json.RawMessage `json:"data"`
			Merge  any                        `json:"merge"`
			Client string                     `json:"client"`
		}
		if err := json.Unmarshal(body, &req); err != nil {
			fail(err)
			return
		}
		data := map[string][]json.RawMessage{}
		var files []json.RawMessage
		for k, v := range req.Data {
			var list []json.RawMessage
			if json.Unmarshal(v, &list) != nil {
				continue
			}
			if k == "files" {
				files = list
			} else {
				data[k] = list
			}
		}
		res, err := db.Import(data, truthy(req.Merge), req.Client)
		if err != nil {
			fail(err)
			return
		}
		for _, f := range files {
			_ = db.PutFile(f)
		}
		writeJSON(w, 200, res)
	default:
		writeJSON(w, 404, map[string]any{"error": "route inconnue"})
	}
}
