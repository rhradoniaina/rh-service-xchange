// Programme d'installation Windows de RH SERVICE X-CHANGE (setup.exe).
//
// Tout est contenu dans ce seul fichier : l'application (pages, styles, logos, billets) et son
// serveur local RH-SERVICE-XCHANGE.exe. Aucun droit administrateur, aucune connexion Internet,
// aucun logiciel prérequis (ni Python, ni Node).
//
// Installe pour l'utilisateur Windows courant :
//
//	Application : %LOCALAPPDATA%\Programs\RH SERVICE X-CHANGE
//	Données     : %LOCALAPPDATA%\RH SERVICE X-CHANGE\data   (jamais effacées ni écrasées)
//
// Crée les raccourcis (Bureau, menu Démarrer), l'entrée « Applications installées » (pour la
// désinstallation) et, au choix, le démarrage automatique avec Windows (après une coupure de
// courant JIRAMA, le serveur redémarre tout seul avec l'ordinateur).
//
//	setup.exe            installation guidée
//	setup.exe /S         installation silencieuse (démarrage automatique activé, sans lancement)
//	setup.exe --dir D    dossier d'installation personnalisé
package main

import (
	"embed"
	"errors"
	"flag"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"strings"
	"time"

	"rhx/desktop/rhx"
)

//go:embed all:payload
var payload embed.FS

const title = "Installation — " + rhx.ProductName + " " + rhx.Version

var silent bool

func ask(text string, def bool) bool {
	if silent {
		return def
	}
	flags := uint32(rhx.MB_YESNO | rhx.MB_ICONQUESTION)
	if !def {
		flags |= rhx.MB_DEFBUTTON2
	}
	return rhx.MessageBox(title, text, flags) == rhx.IDYES
}

func fail(msg string, err error) {
	if err != nil {
		msg += "\n\n" + err.Error()
	}
	if !silent || !rhx.IsWindows {
		rhx.MessageBox(title, msg, rhx.MB_OK|rhx.MB_ICONERROR)
	}
	os.Exit(1)
}

func defaultInstallDir() string {
	if base := os.Getenv("LOCALAPPDATA"); base != "" {
		return filepath.Join(base, "Programs", rhx.ProductName)
	}
	h, _ := os.UserHomeDir()
	return filepath.Join(h, ".local", "share", rhx.ProductName)
}

// extract : copie le contenu embarqué dans le dossier d'installation. Renvoie la taille (Ko).
func extract(dst string) (uint32, error) {
	var total int64
	err := fs.WalkDir(payload, "payload", func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		rel := strings.TrimPrefix(strings.TrimPrefix(p, "payload"), "/")
		if rel == "" || strings.HasPrefix(filepath.Base(rel), ".") {
			return nil
		}
		target := filepath.Join(dst, filepath.FromSlash(rel))
		if d.IsDir() {
			return os.MkdirAll(target, 0o755)
		}
		in, err := payload.Open(p)
		if err != nil {
			return err
		}
		defer in.Close()
		tmp := target + ".new"
		out, err := os.OpenFile(tmp, os.O_CREATE|os.O_TRUNC|os.O_WRONLY, 0o755)
		if err != nil {
			return err
		}
		n, err := io.Copy(out, in)
		if err == nil {
			err = out.Sync()
		}
		if cerr := out.Close(); err == nil {
			err = cerr
		}
		if err != nil {
			return err
		}
		total += n
		if err := os.Remove(target); err != nil && !errors.Is(err, os.ErrNotExist) {
			// Fichier verrouillé (programme encore ouvert) : Windows permet de le renommer.
			_ = os.Rename(target, fmt.Sprintf("%s.old-%d", target, time.Now().UnixNano()))
		}
		return os.Rename(tmp, target)
	})
	return uint32(total / 1024), err
}

// legacyData : base d'une ancienne installation (dossier rh-service-xchange + serveur Python).
func legacyData(setupDir string) string {
	home, _ := os.UserHomeDir()
	cands := []string{
		filepath.Join(setupDir, "data"),
		filepath.Join(setupDir, "rh-service-xchange", "data"),
		filepath.Join(filepath.Dir(setupDir), "rh-service-xchange", "data"),
		`C:\HERITIANA\site web\rh-service-xchange\data`,
		filepath.Join(home, "Desktop", "rh-service-xchange", "data"),
		filepath.Join(home, "Bureau", "rh-service-xchange", "data"),
		filepath.Join(home, "Documents", "rh-service-xchange", "data"),
		filepath.Join(home, "Downloads", "rh-service-xchange", "data"),
		filepath.Join(home, "Téléchargements", "rh-service-xchange", "data"),
	}
	for _, c := range cands {
		if st, err := os.Stat(filepath.Join(c, "db_rh_service.json")); err == nil && st.Size() > 0 {
			return c
		}
	}
	return ""
}

func copyFile(src, dst string) error {
	in, err := os.Open(src)
	if err != nil {
		return err
	}
	defer in.Close()
	out, err := os.Create(dst)
	if err != nil {
		return err
	}
	if _, err = io.Copy(out, in); err == nil {
		err = out.Sync()
	}
	if cerr := out.Close(); err == nil {
		err = cerr
	}
	return err
}

// migrate : copie (sans jamais rien effacer) une ancienne base vers le nouveau dossier des données.
func migrate(from, to string) error {
	if err := os.MkdirAll(filepath.Join(to, "fichiers"), 0o755); err != nil {
		return err
	}
	for _, f := range []string{"db_rh_service.json", "db_rh_service.journal"} {
		if _, err := os.Stat(filepath.Join(from, f)); err == nil {
			if err := copyFile(filepath.Join(from, f), filepath.Join(to, f)); err != nil {
				return err
			}
		}
	}
	entries, _ := os.ReadDir(filepath.Join(from, "fichiers"))
	for _, e := range entries {
		if !e.IsDir() {
			if err := copyFile(filepath.Join(from, "fichiers", e.Name()), filepath.Join(to, "fichiers", e.Name())); err != nil {
				return err
			}
		}
	}
	return nil
}

func main() {
	for _, a := range os.Args[1:] {
		if strings.EqualFold(a, "/S") || a == "--silent" {
			silent = true
		}
	}
	args := []string{}
	for _, a := range os.Args[1:] {
		if !strings.EqualFold(a, "/S") && a != "--silent" {
			args = append(args, a)
		}
	}
	fsFlags := flag.NewFlagSet("setup", flag.ContinueOnError)
	dirF := fsFlags.String("dir", defaultInstallDir(), "dossier d'installation")
	noLaunch := fsFlags.Bool("no-launch", false, "ne pas lancer l'application à la fin")
	_ = fsFlags.Parse(args)
	dir := *dirF

	cfg := rhx.LoadConfig(dir) // réglages d'une installation précédente (port, dossier des données)
	_, already := os.Stat(filepath.Join(dir, rhx.ExeName))
	update := already == nil
	what := "Installer"
	if update {
		what = "Mettre à jour"
	}
	if !ask(fmt.Sprintf("%s RH SERVICE X-CHANGE %s sur cet ordinateur ?\n\nApplication :\n%s\n\nDonnées (caisses, registres, comptes, journal) :\n%s\n\nAucun droit administrateur ni connexion Internet n'est nécessaire. Les données existantes sont toujours conservées.", what, rhx.Version, dir, cfg.Data), true) {
		return
	}

	// 1. Arrêt du serveur en cours (mise à jour) : il enregistre tout avant de s'arrêter.
	rhx.StopRunning(cfg.Port)
	time.Sleep(300 * time.Millisecond)

	// 2. Copie des fichiers (l'ancien dossier des pages est remplacé ; les données ne sont jamais ici).
	if err := os.MkdirAll(dir, 0o755); err != nil {
		fail("Impossible de créer le dossier d'installation :\n"+dir, err)
	}
	_ = os.RemoveAll(filepath.Join(dir, "app"))
	var sizeKB uint32
	var err error
	for i := 0; i < 10; i++ { // l'ancien serveur peut mettre un instant à libérer son .exe
		if sizeKB, err = extract(dir); err == nil {
			break
		}
		time.Sleep(500 * time.Millisecond)
	}
	if err != nil {
		fail("La copie des fichiers a échoué. Fermez RH SERVICE X-CHANGE (menu Démarrer → « Arrêter le serveur local ») puis relancez l'installation.", err)
	}
	if _, err := os.Stat(filepath.Join(dir, rhx.ConfigName)); errors.Is(err, os.ErrNotExist) {
		_ = rhx.SaveConfig(dir, rhx.Config{Port: cfg.Port, Data: cfg.Data})
	}

	// 3. Données : reprise d'une ancienne base (version dossier + serveur Python) si la nouvelle est vide.
	if err := os.MkdirAll(cfg.Data, 0o755); err != nil {
		fail("Impossible de créer le dossier des données :\n"+cfg.Data, err)
	}
	if _, err := os.Stat(filepath.Join(cfg.Data, "db_rh_service.json")); errors.Is(err, os.ErrNotExist) {
		exeDir := filepath.Dir(os.Args[0])
		if abs, err := filepath.Abs(exeDir); err == nil {
			exeDir = abs
		}
		if old := legacyData(exeDir); old != "" && old != cfg.Data {
			if ask("Une base RH SERVICE X-CHANGE existante a été trouvée :\n"+old+"\n\nLa reprendre dans l'application installée ?\n(Elle est copiée : l'original n'est pas modifié.)", true) {
				if err := migrate(old, cfg.Data); err != nil {
					fail("La reprise des données a échoué. L'original est intact :\n"+old, err)
				}
			}
		}
	}

	// 4. Raccourcis, désinstallation, démarrage automatique.
	if rhx.IsWindows {
		if out, err := rhx.PowerShell(rhx.ShortcutsScript(dir, cfg.Data, true)); err != nil {
			rhx.MessageBox(title, "Les raccourcis n'ont pas pu être créés (l'application est installée) :\n"+err.Error()+"\n"+string(out), rhx.MB_OK|rhx.MB_ICONWARNING)
		}
	}
	if err := rhx.RegisterUninstall(dir, sizeKB); err != nil && !silent {
		rhx.MessageBox(title, "Entrée « Applications installées » non créée : "+err.Error(), rhx.MB_OK|rhx.MB_ICONWARNING)
	}
	auto := ask("Démarrer automatiquement le serveur RH SERVICE X-CHANGE avec Windows ?\n\nRecommandé : après une coupure de courant, tout redémarre seul à l'allumage de l'ordinateur, sans perte de données.", true)
	_ = rhx.SetAutostart(dir, auto)

	// 5. Fin.
	exe := filepath.Join(dir, rhx.ExeName)
	msg := fmt.Sprintf("RH SERVICE X-CHANGE %s est installé.\n\nIcône « %s » sur le Bureau et dans le menu Démarrer.\nAdresse dans le navigateur : %s\nDonnées : %s\n\nLancer l'application maintenant ?", rhx.Version, rhx.ProductName, rhx.AppURL(cfg.Port), cfg.Data)
	if !silent && !*noLaunch && rhx.IsWindows {
		if rhx.MessageBox(title, msg, rhx.MB_YESNO|rhx.MB_ICONINFORMATION) == rhx.IDYES {
			_ = rhx.StartDetached(exe)
		}
	} else if !rhx.IsWindows {
		fmt.Println("installé dans", dir, "— données :", cfg.Data)
	}
}
