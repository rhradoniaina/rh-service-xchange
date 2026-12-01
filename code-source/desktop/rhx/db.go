// Package rhx : serveur local et base de données partagée de RH SERVICE X-CHANGE.
//
// Portage fidèle de serveur/rhx_server.py (même API, mêmes fichiers, mêmes règles) en Go, pour
// une application Windows autonome : aucune installation de Python n'est nécessaire.
//
//   - Une SEULE base pour tous les navigateurs et onglets : data/db_rh_service.json.
//   - Anti-coupure JIRAMA : chaque modification est ajoutée au journal db_rh_service.journal
//     puis forcée sur le disque (fsync) AVANT la réponse. Au redémarrage : instantané relu,
//     journal rejoué (une ligne coupée par la panne est ignorée). Instantané réécrit de façon
//     atomique (fichier temporaire + fsync + remplacement).
//   - Les enregistrements sont gardés en JSON BRUT, octet pour octet (ordre des clés compris) :
//     le journal inaltérable est chaîné par SHA-256 sur JSON.stringify(payload), il ne doit
//     jamais être ré-encodé.
//   - Défense en profondeur : refus de toute écriture qui casserait la chaîne du journal ou
//     modifierait une journée clôturée et scellée.
//
// Les fichiers de données sont compatibles dans les deux sens avec le serveur Python.
package rhx

import (
	"bufio"
	"bytes"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"reflect"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

const (
	Version      = "1.7.0"
	App          = "rh-service-xchange"
	Genesis      = "RHX-GENESIS"
	MaxBody      = 25 * 1024 * 1024
	compactEvery = 400   // lots d'écritures avant réécriture de l'instantané
	logKeep      = 20000 // lots gardés en mémoire pour la synchronisation des navigateurs
)

// Magasins et champ clé de chacun.
var Stores = map[string]string{"users": "id", "days": "id", "tx": "id", "ledger": "seq", "meta": "key"}
var storeOrder = []string{"users", "days", "tx", "ledger", "meta"}

// Conflict : écriture refusée (réponse 409 ou 400).
type Conflict struct {
	Reason string
	Extra  map[string]any
}

func (c *Conflict) Error() string { return c.Reason }

func conflict(reason string, kv ...any) *Conflict {
	c := &Conflict{Reason: reason, Extra: map[string]any{}}
	for i := 0; i+1 < len(kv); i += 2 {
		c.Extra[kv[i].(string)] = kv[i+1]
	}
	return c
}

// Op : une opération envoyée par le navigateur. Value reste brute.
type Op struct {
	Store string          `json:"store"`
	Key   json.RawMessage `json:"key,omitempty"`
	Del   any             `json:"del,omitempty"`
	Value json.RawMessage `json:"value,omitempty"`
}

func (o Op) isDel() bool { return truthy(o.Del) }

type batch struct {
	Rev    int64  `json:"rev"`
	At     string `json:"at,omitempty"`
	Client string `json:"client"`
	Ops    []Op   `json:"ops"`
}

// DB : base partagée.
type DB struct {
	mu           sync.Mutex
	Dir          string
	FilesDir     string
	Snap         string
	Journal      string
	Instance     string
	ID           string
	Rev          int64
	baseRev      int64
	Recovered    int
	state        map[string]map[string]json.RawMessage
	log          []batch
	sinceCompact int
}

func newID() string {
	b := make([]byte, 16)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

func nowISO() string { return time.Now().UTC().Format("2006-01-02T15:04:05.000000+00:00") }

// Marshal sans échappement HTML ni saut de ligne final (UTF-8 brut, comme ensure_ascii=False).
func Marshal(v any) ([]byte, error) {
	var b bytes.Buffer
	enc := json.NewEncoder(&b)
	enc.SetEscapeHTML(false)
	if err := enc.Encode(v); err != nil {
		return nil, err
	}
	return bytes.TrimRight(b.Bytes(), "\n"), nil
}

// compactRaw : JSON compact, ordre des clés et écriture des nombres conservés.
func compactRaw(raw json.RawMessage) (json.RawMessage, error) {
	var b bytes.Buffer
	if err := json.Compact(&b, raw); err != nil {
		return nil, err
	}
	return json.RawMessage(b.Bytes()), nil
}

// fsyncWrite : écriture atomique (temporaire, fsync, remplacement).
func fsyncWrite(path string, data []byte) error {
	tmp := path + ".tmp"
	f, err := os.OpenFile(tmp, os.O_CREATE|os.O_TRUNC|os.O_WRONLY, 0o644)
	if err != nil {
		return err
	}
	if _, err = f.Write(data); err == nil {
		err = f.Sync()
	}
	if cerr := f.Close(); err == nil {
		err = cerr
	}
	if err != nil {
		return err
	}
	return os.Rename(tmp, path)
}

// Open ouvre (ou crée) la base dans dataDir et rejoue le journal.
func Open(dataDir string) (*DB, error) {
	db := &DB{
		Dir:      dataDir,
		FilesDir: filepath.Join(dataDir, "fichiers"),
		Snap:     filepath.Join(dataDir, "db_rh_service.json"),
		Journal:  filepath.Join(dataDir, "db_rh_service.journal"),
		Instance: newID(),
		ID:       newID(),
		state:    map[string]map[string]json.RawMessage{},
	}
	for s := range Stores {
		db.state[s] = map[string]json.RawMessage{}
	}
	if err := os.MkdirAll(db.FilesDir, 0o755); err != nil {
		return nil, err
	}
	if err := db.load(); err != nil {
		return nil, err
	}
	return db, nil
}

func (db *DB) load() error {
	if b, err := os.ReadFile(db.Snap); err == nil {
		var snap struct {
			Rev  json.Number                           `json:"rev"`
			DbID string                                `json:"dbId"`
			Data map[string]map[string]json.RawMessage `json:"data"`
		}
		dec := json.NewDecoder(bytes.NewReader(b))
		dec.UseNumber()
		if err := dec.Decode(&snap); err != nil {
			return fmt.Errorf("instantané illisible (%s) : %w", db.Snap, err)
		}
		for s := range Stores {
			if m := snap.Data[s]; m != nil {
				for k, v := range m {
					if c, err := compactRaw(v); err == nil {
						db.state[s][k] = c
					}
				}
			}
		}
		if n, err := snap.Rev.Int64(); err == nil {
			db.Rev = n
		} else if f, err := snap.Rev.Float64(); err == nil {
			db.Rev = int64(f)
		}
		if snap.DbID != "" {
			db.ID = snap.DbID
		}
	} else if !errors.Is(err, os.ErrNotExist) {
		return err
	}
	if f, err := os.Open(db.Journal); err == nil {
		sc := bufio.NewScanner(f)
		sc.Buffer(make([]byte, 1024*1024), MaxBody*2)
		for sc.Scan() {
			line := bytes.TrimSpace(sc.Bytes())
			if len(line) == 0 {
				continue
			}
			var bt batch
			if err := json.Unmarshal(line, &bt); err != nil {
				break // dernière ligne coupée par une panne : ignorée
			}
			if bt.Rev > db.Rev {
				if err := db.apply(bt.Ops); err != nil {
					break
				}
				db.Rev = bt.Rev
				db.Recovered++
			}
		}
		f.Close()
	} else if !errors.Is(err, os.ErrNotExist) {
		return err
	}
	db.baseRev = db.Rev
	return db.compactLocked()
}

// Compact réécrit l'instantané et vide le journal.
func (db *DB) Compact() error {
	db.mu.Lock()
	defer db.mu.Unlock()
	return db.compactLocked()
}

func (db *DB) compactLocked() error {
	data := map[string]map[string]json.RawMessage{}
	for s, m := range db.state {
		data[s] = m
	}
	b, err := Marshal(map[string]any{"app": App, "version": Version, "dbId": db.ID, "rev": db.Rev, "savedAt": nowISO(), "data": data})
	if err != nil {
		return err
	}
	if err := fsyncWrite(db.Snap, b); err != nil {
		return err
	}
	f, err := os.OpenFile(db.Journal, os.O_CREATE|os.O_TRUNC|os.O_WRONLY, 0o644)
	if err != nil {
		return err
	}
	err = f.Sync()
	f.Close()
	db.sinceCompact = 0
	return err
}

// ---------- utilitaires JSON ----------

func decodeAny(raw json.RawMessage) any {
	if len(raw) == 0 {
		return nil
	}
	var v any
	if json.Unmarshal(raw, &v) != nil {
		return nil
	}
	return v
}

func obj(raw json.RawMessage) map[string]any {
	m, _ := decodeAny(raw).(map[string]any)
	return m
}

// equalJSON : égalité de contenu (ordre des clés indifférent), comme « == » en Python.
func equalJSON(a, b json.RawMessage) bool {
	if len(a) == 0 || len(b) == 0 {
		return len(a) == len(b)
	}
	if bytes.Equal(a, b) {
		return true
	}
	return reflect.DeepEqual(decodeAny(a), decodeAny(b))
}

// truthy : vérité « à la Python ».
func truthy(v any) bool {
	switch x := v.(type) {
	case nil:
		return false
	case bool:
		return x
	case float64:
		return x != 0
	case string:
		return x != ""
	case map[string]any:
		return len(x) > 0
	case []any:
		return len(x) > 0
	}
	return true
}

// pyStr : str(valeur) à la Python, pour les clés.
func pyStr(v any) string {
	switch x := v.(type) {
	case nil:
		return "None"
	case string:
		return x
	case bool:
		if x {
			return "True"
		}
		return "False"
	case float64:
		if x == float64(int64(x)) {
			return strconv.FormatInt(int64(x), 10)
		}
		return strconv.FormatFloat(x, 'g', -1, 64)
	}
	b, _ := Marshal(v)
	return string(b)
}

func keyOf(store string, value json.RawMessage) (string, error) {
	m := obj(value)
	if m == nil {
		return "", errors.New("valeur invalide")
	}
	k, ok := m[Stores[store]]
	if !ok {
		return "", fmt.Errorf("clé « %s » absente", Stores[store])
	}
	return pyStr(k), nil
}

func rawKey(raw json.RawMessage) string { return pyStr(decodeAny(raw)) }

func (db *DB) apply(ops []Op) error {
	for _, o := range ops {
		s, ok := db.state[o.Store]
		if !ok {
			return fmt.Errorf("magasin inconnu %q", o.Store)
		}
		if o.isDel() {
			delete(s, rawKey(o.Key))
			continue
		}
		k, err := keyOf(o.Store, o.Value)
		if err != nil {
			return err
		}
		c, err := compactRaw(o.Value)
		if err != nil {
			return err
		}
		s[k] = c
	}
	return nil
}

func (db *DB) dayClosed(pdv, date any) bool {
	p := pyStr(pdv)
	if !truthy(pdv) {
		p = "PDV-01"
	}
	d := obj(db.state["days"][p+"|"+pyStr(date)])
	return d != nil && truthy(d["closed"])
}

// LastLedger : dernière entrée du journal chaîné (nil si vide).
func (db *DB) lastLedgerLocked() (json.RawMessage, int64) {
	var best int64 = -1
	var raw json.RawMessage
	for k, v := range db.state["ledger"] {
		if n, err := strconv.ParseInt(k, 10, 64); err == nil && n > best {
			best, raw = n, v
		}
	}
	return raw, best
}

func num(v any) (float64, bool) { f, ok := v.(float64); return f, ok }

// validate : opérations à appliquer (renvois identiques ignorés), ou Conflict.
func (db *DB) validate(ops []Op) ([]Op, error) {
	out := make([]Op, 0, len(ops))
	lastRaw, _ := db.lastLedgerLocked()
	var seq float64
	prev := Genesis
	if lastRaw != nil {
		l := obj(lastRaw)
		seq, _ = num(l["seq"])
		prev, _ = l["hash"].(string)
	}
	lastAny := func() any { return decodeAny(lastRaw) }
	for _, o := range ops {
		if _, ok := Stores[o.Store]; !ok {
			return nil, conflict("magasin inconnu", "store", o.Store)
		}
		switch o.Store {
		case "ledger":
			if o.isDel() {
				return nil, conflict("journal-inalterable")
			}
			v := obj(o.Value)
			if v == nil {
				return nil, errors.New("entrée de journal invalide")
			}
			if old, ok := db.state["ledger"][pyStr(v["seq"])]; ok {
				if equalJSON(old, o.Value) {
					continue // renvoi identique (réseau) : sans effet
				}
				return nil, conflict("ledger", "last", lastAny())
			}
			s, _ := num(v["seq"])
			p, _ := v["prev"].(string)
			if s != seq+1 || p != prev || v["prev"] == nil {
				return nil, conflict("ledger", "last", lastAny())
			}
			seq = s
			prev, _ = v["hash"].(string)
			lastRaw = o.Value
		case "days":
			var key string
			if o.isDel() {
				key = rawKey(o.Key)
			} else {
				k, err := keyOf("days", o.Value)
				if err != nil {
					return nil, err
				}
				key = k
			}
			if old, ok := db.state["days"][key]; ok {
				od := obj(old)
				if od != nil && truthy(od["closed"]) && (o.isDel() || !equalJSON(o.Value, old)) {
					return nil, conflict("sealed", "store", "days", "key", key)
				}
			}
		case "tx":
			var key string
			var nw json.RawMessage
			if o.isDel() {
				key = rawKey(o.Key)
			} else {
				k, err := keyOf("tx", o.Value)
				if err != nil {
					return nil, err
				}
				key, nw = k, o.Value
			}
			old := db.state["tx"][key]
			if equalJSON(old, nw) {
				continue // renvoi identique : sans effet
			}
			for _, t := range []json.RawMessage{old, nw} {
				if m := obj(t); m != nil && db.dayClosed(m["pointDeVenteId"], m["date"]) {
					return nil, conflict("sealed", "store", "tx", "key", key)
				}
			}
		default:
			if !o.isDel() {
				if _, err := keyOf(o.Store, o.Value); err != nil {
					return nil, err
				}
			}
		}
		out = append(out, o)
	}
	return out, nil
}

func (db *DB) appendJournal(bt batch) error {
	line, err := Marshal(bt)
	if err != nil {
		return err
	}
	f, err := os.OpenFile(db.Journal, os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o644)
	if err != nil {
		return err
	}
	if _, err = f.Write(append(line, '\n')); err == nil {
		err = f.Sync() // sur le disque AVANT de répondre
	}
	if cerr := f.Close(); err == nil {
		err = cerr
	}
	return err
}

func (db *DB) remember(bt batch) {
	db.log = append(db.log, bt)
	if len(db.log) > logKeep {
		drop := len(db.log) - logKeep
		db.baseRev = db.log[drop-1].Rev
		db.log = append([]batch(nil), db.log[drop:]...)
	}
}

// Commit : écrit un lot d'opérations (journal + fsync, puis mémoire).
func (db *DB) Commit(ops []Op, client string) (int64, error) {
	db.mu.Lock()
	defer db.mu.Unlock()
	ops, err := db.validate(ops)
	if err != nil {
		return 0, err
	}
	if len(ops) == 0 {
		return db.Rev, nil
	}
	for i := range ops { // valeurs compactées une fois pour toutes
		if len(ops[i].Value) > 0 {
			if c, err := compactRaw(ops[i].Value); err == nil {
				ops[i].Value = c
			} else {
				return 0, err
			}
		}
	}
	bt := batch{Rev: db.Rev + 1, At: nowISO(), Client: client, Ops: ops}
	if err := db.appendJournal(bt); err != nil {
		return 0, err
	}
	if err := db.apply(ops); err != nil {
		return 0, err
	}
	db.Rev = bt.Rev
	bt.At = ""
	db.remember(bt)
	db.sinceCompact++
	if db.sinceCompact >= compactEvery {
		_ = db.compactLocked()
	}
	return db.Rev, nil
}

// Changes : lots écrits par les autres navigateurs depuis « since ».
func (db *DB) Changes(since int64, client string) map[string]any {
	db.mu.Lock()
	defer db.mu.Unlock()
	if since < db.baseRev {
		return map[string]any{"reset": true, "rev": db.Rev, "instance": db.Instance}
	}
	out := []map[string]any{}
	for _, bt := range db.log {
		if bt.Rev > since && bt.Client != client {
			out = append(out, map[string]any{"rev": bt.Rev, "ops": bt.Ops})
		}
	}
	return map[string]any{"rev": db.Rev, "instance": db.Instance, "batches": out}
}

// CurrentRev : révision courante (lecture protégée).
func (db *DB) CurrentRev() int64 {
	db.mu.Lock()
	defer db.mu.Unlock()
	return db.Rev
}

func (db *DB) IsEmpty() bool {
	db.mu.Lock()
	defer db.mu.Unlock()
	return len(db.state["users"]) == 0
}

// Import : premier démarrage (reprend les données d'un navigateur) ou ajout de ce qui manque.
func (db *DB) Import(data map[string][]json.RawMessage, merge bool, client string) (map[string]any, error) {
	db.mu.Lock()
	defer db.mu.Unlock()
	if !merge && len(db.state["users"]) > 0 {
		return nil, conflict("base-non-vide")
	}
	hasAdmin := false
	for _, u := range db.state["users"] {
		if m := obj(u); m != nil && m["role"] == "admin" {
			hasAdmin = true
		}
	}
	var ops []Op
	for _, st := range storeOrder {
		rows := data[st]
		if st == "ledger" {
			if len(db.state["ledger"]) > 0 {
				continue // le journal existant n'est jamais mélangé
			}
			rows = append([]json.RawMessage(nil), rows...)
			sort.SliceStable(rows, func(i, j int) bool {
				a, _ := num(obj(rows[i])["seq"])
				b, _ := num(obj(rows[j])["seq"])
				return a < b
			})
		}
		for _, v := range rows {
			m := obj(v)
			if m == nil {
				continue
			}
			if _, ok := m[Stores[st]]; !ok {
				continue
			}
			k, _ := keyOf(st, v)
			if merge {
				if _, ok := db.state[st][k]; ok {
					continue
				}
				if st == "users" && m["role"] == "admin" && hasAdmin {
					continue // un seul gérant : celui de la base partagée
				}
			}
			c, err := compactRaw(v)
			if err != nil {
				continue
			}
			ops = append(ops, Op{Store: st, Value: c})
		}
	}
	if len(ops) == 0 {
		return map[string]any{"rev": db.Rev, "added": 0}, nil
	}
	bt := batch{Rev: db.Rev + 1, At: nowISO(), Client: client, Ops: ops}
	if err := db.appendJournal(bt); err != nil {
		return nil, err
	}
	if err := db.apply(ops); err != nil {
		return nil, err
	}
	db.Rev = bt.Rev
	bt.At = ""
	db.remember(bt)
	if err := db.compactLocked(); err != nil {
		return nil, err
	}
	return map[string]any{"rev": db.Rev, "added": len(ops)}, nil
}

// LastLedger : pour /api/ledger/last.
func (db *DB) LastLedger() any {
	db.mu.Lock()
	defer db.mu.Unlock()
	raw, _ := db.lastLedgerLocked()
	if raw == nil {
		return nil
	}
	return raw
}

func (db *DB) sortedLedgerKeys() []string {
	keys := make([]string, 0, len(db.state["ledger"]))
	for k := range db.state["ledger"] {
		keys = append(keys, k)
	}
	sort.Slice(keys, func(i, j int) bool {
		a, _ := strconv.ParseInt(keys[i], 10, 64)
		b, _ := strconv.ParseInt(keys[j], 10, 64)
		return a < b
	})
	return keys
}

// AuditTrail : entrées « activity » du journal chaîné, en lecture seule.
func (db *DB) AuditTrail(day string) []map[string]any {
	db.mu.Lock()
	defer db.mu.Unlock()
	out := []map[string]any{}
	for _, k := range db.sortedLedgerKeys() {
		e := obj(db.state["ledger"][k])
		if e == nil || e["kind"] != "activity" {
			continue
		}
		p, _ := e["payload"].(map[string]any)
		if p == nil {
			p = map[string]any{}
		}
		if day != "" {
			ref, _ := p["clientAt"].(string)
			if ref == "" {
				ref, _ = e["at"].(string)
			}
			if !strings.HasPrefix(ref, day) {
				continue
			}
		}
		out = append(out, map[string]any{"seq": e["seq"], "at": e["at"], "matricule": p["mat"], "agent": p["nom"],
			"pdv": p["pdv"], "action": p["action"], "detail": p["text"], "hash": e["hash"]})
	}
	return out
}

// ---------- pièces jointes ----------

var fileID = regexp.MustCompile(`^[0-9a-f]{64}$`)

func (db *DB) filePath(id string) (string, error) {
	if !fileID.MatchString(id) {
		return "", conflict("identifiant de fichier invalide")
	}
	return filepath.Join(db.FilesDir, id+".json"), nil
}

func (db *DB) PutFile(raw json.RawMessage) error {
	m := obj(raw)
	id, _ := m["id"].(string)
	p, err := db.filePath(id)
	if err != nil {
		return err
	}
	if _, err := os.Stat(p); err == nil {
		return nil
	}
	c, err := compactRaw(raw)
	if err != nil {
		return err
	}
	return fsyncWrite(p, c)
}

func (db *DB) GetFile(id string) (json.RawMessage, error) {
	p, err := db.filePath(id)
	if err != nil {
		return nil, err
	}
	b, err := os.ReadFile(p)
	if err != nil {
		return nil, nil
	}
	return json.RawMessage(b), nil
}

func (db *DB) AllFiles() []json.RawMessage {
	out := []json.RawMessage{}
	entries, err := os.ReadDir(db.FilesDir)
	if err != nil {
		return out
	}
	names := []string{}
	for _, e := range entries {
		if strings.HasSuffix(e.Name(), ".json") {
			names = append(names, e.Name())
		}
	}
	sort.Strings(names)
	for _, n := range names {
		if b, err := os.ReadFile(filepath.Join(db.FilesDir, n)); err == nil && json.Valid(b) {
			out = append(out, json.RawMessage(b))
		}
	}
	return out
}

// Snapshot : toute la base (GET /api/db).
func (db *DB) Snapshot(withFiles bool) map[string]any {
	db.mu.Lock()
	data := map[string]any{}
	for s, m := range db.state {
		var list []json.RawMessage
		if s == "ledger" {
			for _, k := range db.sortedLedgerKeys() {
				list = append(list, m[k])
			}
		} else {
			keys := make([]string, 0, len(m))
			for k := range m {
				keys = append(keys, k)
			}
			sort.Strings(keys)
			for _, k := range keys {
				list = append(list, m[k])
			}
		}
		if list == nil {
			list = []json.RawMessage{}
		}
		data[s] = list
	}
	out := map[string]any{"app": App, "dbId": db.ID, "instance": db.Instance, "rev": db.Rev, "data": data}
	db.mu.Unlock()
	if withFiles {
		data["files"] = db.AllFiles()
	}
	return out
}
