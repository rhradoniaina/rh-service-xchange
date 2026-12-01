// RH-SERVICE-XCHANGE.exe — application Windows autonome.
//
// Double-clic : démarre le serveur local (s'il ne tourne pas déjà) puis ouvre l'application
// dans le navigateur par défaut. Aucune fenêtre console, aucune installation de Python.
//
//	RH-SERVICE-XCHANGE.exe              démarrer (ou rouvrir) l'application
//	RH-SERVICE-XCHANGE.exe --no-open    démarrer le serveur sans ouvrir le navigateur (démarrage Windows)
//	RH-SERVICE-XCHANGE.exe --stop       arrêter le serveur
//	RH-SERVICE-XCHANGE.exe --uninstall  désinstaller (les données sont conservées)
//	options : --port 8001  --data <dossier>  --www <dossier>  --host 127.0.0.1  --console
package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"strconv"
	"strings"
	"syscall"
	"time"

	"rhx/desktop/rhx"
)

const title = rhx.ProductName

func fatal(msg string) {
	rhx.MessageBox(title, msg, rhx.MB_OK|rhx.MB_ICONERROR)
	os.Exit(1)
}

func main() {
	dir := rhx.ExeDir()
	cfg := rhx.LoadConfig(dir)
	www := filepath.Join(dir, "app")
	if _, err := os.Stat(filepath.Join(www, "index.html")); err != nil {
		www = dir // version portable : pages à côté de l'exécutable
	}
	port := flag.Int("port", cfg.Port, "port HTTP")
	host := flag.String("host", cfg.Host, "127.0.0.1 (cet ordinateur) ou 0.0.0.0 (réseau local)")
	data := flag.String("data", cfg.Data, "dossier de la base")
	wwwF := flag.String("www", www, "dossier des pages")
	noOpen := flag.Bool("no-open", false, "ne pas ouvrir le navigateur")
	stop := flag.Bool("stop", false, "arrêter le serveur")
	uninstall := flag.Bool("uninstall", false, "désinstaller")
	console := flag.Bool("console", !rhx.IsWindows, "journal dans la console")
	flag.Parse()

	switch {
	case *uninstall:
		doUninstall(dir, *port, *data)
		return
	case *stop:
		if rhx.StopRunning(*port) {
			rhx.MessageBox(title, "Le serveur local RH SERVICE X-CHANGE est arrêté.\n\nToutes les données sont enregistrées.", rhx.MB_OK|rhx.MB_ICONINFORMATION)
		} else {
			rhx.MessageBox(title, "Le serveur local n'était pas démarré.", rhx.MB_OK|rhx.MB_ICONINFORMATION)
		}
		return
	}

	url := rhx.AppURL(*port)
	// Une seule instance : si le serveur tourne déjà, on ouvre simplement l'application.
	if ours, busy := rhx.Running(*port); ours {
		if !*noOpen {
			_ = rhx.OpenURL(url)
		}
		return
	} else if busy {
		fatal(fmt.Sprintf("Le port %d est déjà utilisé par un autre programme.\n\nFermez ce programme, ou changez le port dans :\n%s", *port, filepath.Join(dir, rhx.ConfigName)))
	}

	if err := os.MkdirAll(*data, 0o755); err != nil {
		fatal("Impossible de créer le dossier des données :\n" + *data + "\n\n" + err.Error())
	}
	logger := openLog(*data, *console)
	db, err := rhx.Open(*data)
	if err != nil {
		fatal("La base de données n'a pas pu être ouverte :\n" + err.Error() + "\n\nDossier : " + *data)
	}
	ln, err := net.Listen("tcp", net.JoinHostPort(*host, strconv.Itoa(*port)))
	if err != nil {
		if ours, _ := rhx.Running(*port); ours { // démarré entre-temps (double-clic rapide)
			if !*noOpen {
				_ = rhx.OpenURL(url)
			}
			return
		}
		fatal(fmt.Sprintf("Le serveur ne peut pas écouter sur le port %d :\n%s", *port, err))
	}
	srv := &http.Server{ReadHeaderTimeout: 15 * time.Second}
	done := make(chan struct{})
	shutdown := func() {
		select {
		case <-done:
			return
		default:
			close(done)
		}
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		_ = srv.Shutdown(ctx)
	}
	srv.Handler = &rhx.Server{DB: db, WWW: *wwwF, Logger: logger, OnStop: shutdown, Started: time.Now()}

	logger.Printf("RH SERVICE X-CHANGE %s — %s — base %s (révision %d%s)", rhx.Version, url, db.Snap, db.CurrentRev(), recoveredNote(db))
	sig := make(chan os.Signal, 1)
	signal.Notify(sig, os.Interrupt, syscall.SIGTERM)
	go func() { <-sig; shutdown() }()
	if !*noOpen {
		go func() { time.Sleep(300 * time.Millisecond); _ = rhx.OpenURL(url) }()
	}
	if err := srv.Serve(ln); err != nil && !errors.Is(err, http.ErrServerClosed) {
		logger.Printf("arrêt sur erreur : %v", err)
	}
	if err := db.Compact(); err != nil {
		logger.Printf("instantané non réécrit (le journal reste valable) : %v", err)
	}
	logger.Printf("serveur arrêté, base enregistrée")
}

func recoveredNote(db *rhx.DB) string {
	if db.Recovered > 0 {
		return fmt.Sprintf(", %d écriture(s) récupérée(s) après coupure", db.Recovered)
	}
	return ""
}

// openLog : data/serveur.log (renouvelé au-delà de 5 Mo), et la console si demandé.
func openLog(dataDir string, console bool) *log.Logger {
	p := filepath.Join(dataDir, "serveur.log")
	if st, err := os.Stat(p); err == nil && st.Size() > 5*1024*1024 {
		_ = os.Rename(p, p+".1")
	}
	var w io.Writer = io.Discard
	if f, err := os.OpenFile(p, os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o644); err == nil {
		w = f
	}
	if console {
		w = io.MultiWriter(w, os.Stderr)
	}
	return log.New(w, "", log.LstdFlags)
}

func doUninstall(dir string, port int, data string) {
	if rhx.MessageBox(title, "Désinstaller RH SERVICE X-CHANGE de cet ordinateur ?\n\nVos données (caisses, registres, comptes, journal) sont CONSERVÉES dans :\n"+data+"\n\nUne réinstallation les retrouvera.", rhx.MB_YESNO|rhx.MB_ICONQUESTION|rhx.MB_DEFBUTTON2) != rhx.IDYES {
		return
	}
	rhx.StopRunning(port)
	_, _ = rhx.PowerShell(rhx.ShortcutsScript(dir, data, false))
	rhx.RegDeleteKey(rhx.UninstallKey)
	_ = rhx.SetAutostart(dir, false)
	// Le programme ne peut pas s'effacer lui-même pendant qu'il tourne : suppression différée.
	// Sécurité : on n'efface que le dossier d'installation qui contient bien l'application,
	// et jamais s'il contient le dossier des données (réglage « data » personnalisé).
	absDir, _ := filepath.Abs(dir)
	absData, _ := filepath.Abs(data)
	inside := strings.HasPrefix(strings.ToLower(absData+string(os.PathSeparator)), strings.ToLower(absDir+string(os.PathSeparator)))
	if _, err := os.Stat(filepath.Join(dir, "app", "index.html")); err == nil && !inside {
		_ = rhx.DeleteDirLater(dir)
	} else if inside {
		_ = os.RemoveAll(filepath.Join(dir, "app"))
	}
	rhx.MessageBox(title, "RH SERVICE X-CHANGE a été désinstallé.\n\nVos données restent dans :\n"+data, rhx.MB_OK|rhx.MB_ICONINFORMATION)
}
