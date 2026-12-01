#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
RH SERVICE X-CHANGE — serveur local et base de données partagée.

  python serveur/rhx_server.py              (port 8001, données dans ./data)
  python serveur/rhx_server.py --open       (ouvre aussi le navigateur)

- Sert les pages de l'application (dossier rh-service-xchange).
- Expose l'API /api/... : une SEULE base pour tous les navigateurs (Chrome, Edge, Firefox,
  Brave) et tous les onglets, dans data/db_rh_service.json.
- Anti-coupure JIRAMA : chaque modification est ajoutée au journal data/db_rh_service.journal
  puis forcée sur le disque (fsync) AVANT la réponse au navigateur. Au redémarrage,
  l'instantané est relu puis le journal rejoué : rien n'est perdu (une ligne coupée net par
  la panne est ignorée). L'instantané est réécrit de façon atomique (fichier temporaire + fsync
  + remplacement).
- Défense en profondeur : le serveur refuse toute écriture qui casserait la chaîne du journal
  inaltérable (pointages, messages, audit) ou qui modifierait une journée clôturée et scellée.

Python 3.8 ou plus, aucune dépendance. Écoute uniquement sur cet ordinateur (127.0.0.1) sauf
option --host.
"""
import argparse
import json
import os
import re
import sys
import threading
import time
import uuid
import webbrowser
from datetime import datetime, timezone
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, unquote, urlparse

VERSION = '1.7.0'
APP = 'rh-service-xchange'
STORES = {'users': 'id', 'days': 'id', 'tx': 'id', 'ledger': 'seq', 'meta': 'key'}
GENESIS = 'RHX-GENESIS'
MAX_BODY = 25 * 1024 * 1024
COMPACT_EVERY = 400  # lots d'écritures avant réécriture de l'instantané
LOG_KEEP = 20000  # lots gardés en mémoire pour la synchronisation des navigateurs
# Dossiers jamais servis en fichiers statiques (la base ne passe que par l'API).
PRIVATE = ('data/', 'serveur/', 'code-source/', '.git/')

try:  # console Windows : jamais d'erreur d'affichage à cause d'un accent
    sys.stdout.reconfigure(errors='replace')
    sys.stderr.reconfigure(errors='replace')
except Exception:
    pass


def now_iso():
    return datetime.now(timezone.utc).isoformat()


def fsync_write(path, text):
    """Écriture atomique : fichier temporaire, fsync, puis remplacement."""
    tmp = path + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        f.write(text)
        f.flush()
        os.fsync(f.fileno())
    os.replace(tmp, path)


class Conflict(Exception):
    def __init__(self, reason, **extra):
        super().__init__(reason)
        self.reason = reason
        self.extra = extra


class Database:
    def __init__(self, data_dir):
        self.dir = data_dir
        self.files_dir = os.path.join(data_dir, 'fichiers')
        os.makedirs(self.files_dir, exist_ok=True)
        self.snap = os.path.join(data_dir, 'db_rh_service.json')
        self.journal = os.path.join(data_dir, 'db_rh_service.journal')
        self.lock = threading.RLock()
        self.instance = uuid.uuid4().hex
        self.state = {s: {} for s in STORES}
        self.rev = 0
        self.db_id = uuid.uuid4().hex  # identité de la base (gardée dans l'instantané)
        self.log = []  # [(rev, client, ops)]
        self.since_compact = 0
        self.recovered = 0
        self.load()

    # ---------- disque ----------
    def load(self):
        if os.path.exists(self.snap):
            with open(self.snap, encoding='utf-8') as f:
                snap = json.load(f)
            self.state.update({s: snap.get('data', {}).get(s, {}) for s in STORES})
            self.rev = int(snap.get('rev', 0))
            self.db_id = snap.get('dbId') or self.db_id
        if os.path.exists(self.journal):
            with open(self.journal, encoding='utf-8') as f:
                for line in f:
                    line = line.strip()
                    if not line:
                        continue
                    try:
                        batch = json.loads(line)
                    except ValueError:
                        break  # dernière ligne coupée par une panne : ignorée
                    if batch.get('rev', 0) > self.rev:
                        self._apply(batch['ops'])
                        self.rev = batch['rev']
                        self.recovered += 1
        self.base_rev = self.rev
        self.compact()

    def compact(self):
        with self.lock:
            fsync_write(self.snap, json.dumps({'app': APP, 'version': VERSION, 'dbId': self.db_id, 'rev': self.rev, 'savedAt': now_iso(), 'data': self.state}, ensure_ascii=False, separators=(',', ':')))
            with open(self.journal, 'w', encoding='utf-8') as f:
                f.flush()
                os.fsync(f.fileno())
            self.since_compact = 0

    # ---------- règles ----------
    @staticmethod
    def _key(store, value):
        return str(value[STORES[store]])

    def _apply(self, ops):
        for o in ops:
            s = self.state[o['store']]
            if o.get('del'):
                s.pop(str(o['key']), None)
            else:
                s[self._key(o['store'], o['value'])] = o['value']

    def _day_closed(self, pdv, date):
        d = self.state['days'].get('%s|%s' % (pdv or 'PDV-01', date))
        return bool(d and d.get('closed'))

    def _validate(self, ops):
        """Retourne les opérations à appliquer (doublons exacts ignorés) ou lève Conflict."""
        out = []
        last = self.last_ledger()
        seq, prev = (last['seq'], last['hash']) if last else (0, GENESIS)
        for o in ops:
            st = o.get('store')
            if st not in STORES:
                raise Conflict('magasin inconnu', store=st)
            if st == 'ledger':
                if o.get('del'):
                    raise Conflict('journal-inalterable')
                v = o['value']
                old = self.state['ledger'].get(str(v.get('seq')))
                if old is not None:
                    if old == v:
                        continue  # renvoi identique (réseau) : sans effet
                    raise Conflict('ledger', last=last)
                if v.get('seq') != seq + 1 or v.get('prev') != prev:
                    raise Conflict('ledger', last=last)
                seq, prev = v['seq'], v['hash']
                last = v
            elif st == 'days':
                key = str(o['key']) if o.get('del') else self._key('days', o['value'])
                old = self.state['days'].get(key)
                if old and old.get('closed') and (o.get('del') or o['value'] != old):
                    raise Conflict('sealed', store='days', key=key)
            elif st == 'tx':
                key = str(o['key']) if o.get('del') else self._key('tx', o['value'])
                old = self.state['tx'].get(key)
                new = None if o.get('del') else o['value']
                if old == new:
                    continue  # renvoi identique : sans effet
                for t in (old, new):
                    if t and self._day_closed(t.get('pointDeVenteId'), t.get('date')):
                        raise Conflict('sealed', store='tx', key=key)
            out.append(o)
        return out

    def last_ledger(self):
        led = self.state['ledger']
        if not led:
            return None
        return led[str(max(int(k) for k in led))]

    def audit_trail(self, day=''):
        """Journal d'activité (audit_trail) : entrées « activity » du journal chaîné, en lecture seule."""
        with self.lock:
            out = []
            for k in sorted(self.state['ledger'], key=int):
                e = self.state['ledger'][k]
                if e.get('kind') != 'activity':
                    continue
                p = e.get('payload') or {}
                if day and not str(p.get('clientAt') or e.get('at', '')).startswith(day):
                    continue
                out.append({'seq': e['seq'], 'at': e.get('at'), 'matricule': p.get('mat'), 'agent': p.get('nom'),
                            'pdv': p.get('pdv'), 'action': p.get('action'), 'detail': p.get('text'), 'hash': e.get('hash')})
            return out

    # ---------- écritures ----------
    def commit(self, ops, client=''):
        with self.lock:
            ops = self._validate(ops)
            if not ops:
                return self.rev
            rev = self.rev + 1
            line = json.dumps({'rev': rev, 'at': now_iso(), 'client': client, 'ops': ops}, ensure_ascii=False, separators=(',', ':'))
            with open(self.journal, 'a', encoding='utf-8') as f:
                f.write(line + '\n')
                f.flush()
                os.fsync(f.fileno())  # sur le disque AVANT de répondre
            self._apply(ops)
            self.rev = rev
            self.log.append((rev, client, ops))
            if len(self.log) > LOG_KEEP:
                drop = len(self.log) - LOG_KEEP
                self.base_rev = self.log[drop - 1][0]
                del self.log[:drop]
            self.since_compact += 1
            if self.since_compact >= COMPACT_EVERY:
                self.compact()
            return rev

    def changes(self, since, client=''):
        with self.lock:
            if since < self.base_rev:
                return {'reset': True, 'rev': self.rev, 'instance': self.instance}
            batches = [{'rev': r, 'ops': ops} for (r, c, ops) in self.log if r > since and c != client]
            return {'rev': self.rev, 'instance': self.instance, 'batches': batches}

    def is_empty(self):
        return not self.state['users']

    def import_data(self, data, merge=False, client=''):
        """Premier démarrage : reprend les données d'un navigateur. merge : ajoute seulement ce qui manque."""
        with self.lock:
            if not merge and not self.is_empty():
                raise Conflict('base-non-vide')
            ops = []
            for st in STORES:
                rows = data.get(st) or []
                if st == 'ledger':
                    if self.state['ledger']:
                        continue  # le journal existant n'est jamais mélangé
                    rows = sorted(rows, key=lambda e: e.get('seq', 0))
                for v in rows:
                    if not isinstance(v, dict) or STORES[st] not in v:
                        continue
                    if merge and self._key(st, v) in self.state[st]:
                        continue
                    if merge and st == 'users' and v.get('role') == 'admin' and any(u.get('role') == 'admin' for u in self.state['users'].values()):
                        continue  # un seul gérant : celui de la base partagée
                    ops.append({'store': st, 'value': v})
            if not ops:
                return {'rev': self.rev, 'added': 0}
            rev = self.rev + 1
            with open(self.journal, 'a', encoding='utf-8') as f:
                f.write(json.dumps({'rev': rev, 'at': now_iso(), 'client': client, 'ops': ops}, ensure_ascii=False, separators=(',', ':')) + '\n')
                f.flush()
                os.fsync(f.fileno())
            self._apply(ops)
            self.rev = rev
            self.log.append((rev, client, ops))
            self.compact()
            return {'rev': rev, 'added': len(ops)}

    # ---------- pièces jointes ----------
    def _file_path(self, fid):
        if not re.fullmatch(r'[0-9a-f]{64}', fid or ''):
            raise Conflict('identifiant de fichier invalide')
        return os.path.join(self.files_dir, fid + '.json')

    def put_file(self, rec):
        p = self._file_path(rec.get('id'))
        if not os.path.exists(p):
            fsync_write(p, json.dumps(rec, ensure_ascii=False))

    def get_file(self, fid):
        p = self._file_path(fid)
        if not os.path.exists(p):
            return None
        with open(p, encoding='utf-8') as f:
            return json.load(f)

    def all_files(self):
        out = []
        for name in sorted(os.listdir(self.files_dir)):
            if name.endswith('.json'):
                with open(os.path.join(self.files_dir, name), encoding='utf-8') as f:
                    out.append(json.load(f))
        return out

    def snapshot(self, with_files=False):
        with self.lock:
            data = {s: list(v.values()) for s, v in self.state.items()}
            data['ledger'].sort(key=lambda e: e['seq'])
            if with_files:
                data['files'] = self.all_files()
            return {'app': APP, 'dbId': self.db_id, 'instance': self.instance, 'rev': self.rev, 'data': data}


def make_handler(db, www):
    class Handler(SimpleHTTPRequestHandler):
        server_version = 'RHX/' + VERSION
        extensions_map = {**SimpleHTTPRequestHandler.extensions_map, '.jfif': 'image/jpeg', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.js': 'text/javascript'}

        def __init__(self, *a, **kw):
            super().__init__(*a, directory=www, **kw)

        def log_message(self, fmt, *args):  # journal console discret
            if '/api/changes' not in (self.path or ''):
                sys.stderr.write('%s %s\n' % (time.strftime('%H:%M:%S'), fmt % args))

        def end_headers(self):
            p = urlparse(self.path).path
            if p.endswith('.html') or p == '/':
                self.send_header('Cache-Control', 'no-cache')
            super().end_headers()

        # ---------- utilitaires ----------
        def _json(self, code, obj):
            body = json.dumps(obj, ensure_ascii=False, separators=(',', ':')).encode('utf-8')
            self.send_response(code)
            self.send_header('Content-Type', 'application/json; charset=utf-8')
            self.send_header('Cache-Control', 'no-store')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def _body(self):
            n = int(self.headers.get('Content-Length') or 0)
            if n > MAX_BODY:
                raise Conflict('requête trop volumineuse')
            return json.loads(self.rfile.read(n).decode('utf-8') or '{}')

        def _private(self):
            p = unquote(urlparse(self.path).path).lstrip('/').replace('\\', '/')
            return any(p.startswith(x) for x in PRIVATE) or '..' in p

        # ---------- GET ----------
        def do_GET(self):
            u = urlparse(self.path)
            if not u.path.startswith('/api/'):
                if self._private():
                    return self.send_error(404)
                if u.path == '/':
                    self.path = '/index.html'
                return super().do_GET()
            q = parse_qs(u.query)
            try:
                if u.path == '/api/health':
                    return self._json(200, {'app': APP, 'version': VERSION, 'dbId': db.db_id, 'instance': db.instance, 'rev': db.rev, 'empty': db.is_empty(), 'dataFile': db.snap, 'recovered': db.recovered})
                if u.path == '/api/db':
                    return self._json(200, db.snapshot(with_files='files' in q))
                if u.path == '/api/changes':
                    return self._json(200, db.changes(int(q.get('since', ['0'])[0]), q.get('client', [''])[0]))
                if u.path == '/api/audit':
                    return self._json(200, {'audit_trail': db.audit_trail(q.get('date', [''])[0])})
                if u.path == '/api/ledger/last':
                    return self._json(200, {'last': db.last_ledger(), 'rev': db.rev})
                if u.path == '/api/files':
                    return self._json(200, {'files': db.all_files()})
                if u.path.startswith('/api/files/'):
                    f = db.get_file(u.path.rsplit('/', 1)[-1])
                    return self._json(200 if f else 404, f or {'error': 'absent'})
                return self._json(404, {'error': 'route inconnue'})
            except Conflict as c:
                return self._json(400, {'error': c.reason})

        # ---------- POST / PUT ----------
        def do_POST(self):
            u = urlparse(self.path)
            try:
                body = self._body()
                if u.path in ('/api/ops', '/api/db'):
                    rev = db.commit(body.get('ops') or [], body.get('client', ''))
                    return self._json(200, {'rev': rev, 'instance': db.instance})
                if u.path == '/api/files':
                    db.put_file(body)
                    return self._json(200, {'ok': True})
                if u.path == '/api/import':
                    r = db.import_data(body.get('data') or {}, merge=bool(body.get('merge')), client=body.get('client', ''))
                    for f in (body.get('data') or {}).get('files') or []:
                        try:
                            db.put_file(f)
                        except Conflict:
                            pass
                    return self._json(200, r)
                return self._json(404, {'error': 'route inconnue'})
            except Conflict as c:
                return self._json(409, {'error': c.reason, **c.extra})
            except (ValueError, KeyError, TypeError) as e:
                return self._json(400, {'error': 'requête invalide : %s' % e})

        do_PUT = do_POST

    return Handler


def main():
    here = os.path.dirname(os.path.abspath(__file__))
    root = os.path.dirname(here)
    ap = argparse.ArgumentParser(description='RH SERVICE X-CHANGE — serveur local')
    ap.add_argument('--port', type=int, default=8001)
    ap.add_argument('--host', default='127.0.0.1', help='127.0.0.1 (cet ordinateur seulement) ou 0.0.0.0 (réseau local)')
    ap.add_argument('--www', default=root, help='dossier des pages (par défaut : rh-service-xchange)')
    ap.add_argument('--data', default=os.path.join(root, 'data'), help='dossier de la base (par défaut : rh-service-xchange/data)')
    ap.add_argument('--open', action='store_true', help='ouvrir le navigateur au démarrage')
    a = ap.parse_args()
    db = Database(os.path.abspath(a.data))
    srv = ThreadingHTTPServer((a.host, a.port), make_handler(db, os.path.abspath(a.www)))
    url = 'http://localhost:%d/index.html' % a.port
    print('=' * 64)
    print(' RH SERVICE X-CHANGE %s — serveur local' % VERSION)
    print(' Application  : %s' % url)
    print(' Base         : %s' % db.snap)
    print(' Révision     : %d%s' % (db.rev, ' (%d écriture(s) récupérée(s) après coupure)' % db.recovered if db.recovered else ''))
    if a.host not in ('127.0.0.1', 'localhost'):
        print(' ATTENTION    : accessible depuis le réseau local (%s).' % a.host)
    print(' Arrêt        : fermez cette fenêtre ou Ctrl+C')
    print('=' * 64, flush=True)
    if a.open:
        threading.Timer(1.0, lambda: webbrowser.open(url)).start()
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        db.compact()
        print('Base enregistrée. Au revoir.')


if __name__ == '__main__':
    main()
