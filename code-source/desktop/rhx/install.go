package rhx

import (
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"
)

const (
	ProductName  = "RH SERVICE X-CHANGE"
	Publisher    = "RH Service"
	ExeName      = "RH-SERVICE-XCHANGE.exe"
	IconName     = "rhx.ico"
	ConfigName   = "rhx-config.json"
	UninstallKey = `Software\Microsoft\Windows\CurrentVersion\Uninstall\RHServiceXChange`
	RunKey       = `Software\Microsoft\Windows\CurrentVersion\Run`
	RunValue     = "RH SERVICE X-CHANGE (serveur local)"
	DefaultPort  = 8001
)

// Config : rhx-config.json, à côté de l'exécutable (modifiable par le gérant).
type Config struct {
	Port int    `json:"port"`
	Data string `json:"data"`
	Host string `json:"host,omitempty"`
}

func ExeDir() string {
	exe, err := os.Executable()
	if err != nil {
		return "."
	}
	if r, err := filepath.EvalSymlinks(exe); err == nil {
		exe = r
	}
	return filepath.Dir(exe)
}

// LoadConfig : réglages (port, dossier des données), valeurs par défaut sinon.
func LoadConfig(dir string) Config {
	c := Config{Port: DefaultPort, Data: DefaultDataDir(dir), Host: "127.0.0.1"}
	if b, err := os.ReadFile(filepath.Join(dir, ConfigName)); err == nil {
		var f Config
		if json.Unmarshal(b, &f) == nil {
			if f.Port > 0 {
				c.Port = f.Port
			}
			if strings.TrimSpace(f.Data) != "" {
				c.Data = os.ExpandEnv(f.Data)
			}
			if f.Host != "" {
				c.Host = f.Host
			}
		}
	}
	return c
}

func SaveConfig(dir string, c Config) error {
	b, err := json.MarshalIndent(c, "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(filepath.Join(dir, ConfigName), append(b, '\n'), 0o644)
}

var client = &http.Client{Timeout: 2 * time.Second}

// Running : le serveur RH SERVICE X-CHANGE répond-il sur ce port ? (sinon : port libre ou autre programme)
func Running(port int) (ours bool, busy bool) {
	r, err := client.Get(fmt.Sprintf("http://127.0.0.1:%d/api/health", port))
	if err != nil {
		return false, false
	}
	defer r.Body.Close()
	var h struct {
		App string `json:"app"`
	}
	_ = json.NewDecoder(r.Body).Decode(&h)
	return h.App == App, true
}

// StopRunning : demande l'arrêt propre du serveur et attend qu'il soit arrêté (5 s max).
func StopRunning(port int) bool {
	if ours, _ := Running(port); !ours {
		return false
	}
	req, _ := http.NewRequest(http.MethodPost, fmt.Sprintf("http://127.0.0.1:%d/api/shutdown", port), strings.NewReader("{}"))
	req.Header.Set("X-RHX-Control", "stop")
	req.Header.Set("Content-Type", "application/json")
	if r, err := client.Do(req); err == nil {
		r.Body.Close()
	}
	for i := 0; i < 50; i++ {
		if _, busy := Running(port); !busy {
			return true
		}
		time.Sleep(100 * time.Millisecond)
	}
	return true
}

// AppURL : adresse de l'application.
func AppURL(port int) string { return fmt.Sprintf("http://localhost:%d/index.html", port) }

// ---------- raccourcis Windows (bureau + menu Démarrer) ----------

// ShortcutsScript : script PowerShell qui crée (create=true) ou supprime les raccourcis.
func ShortcutsScript(installDir, dataDir string, create bool) string {
	exe := filepath.Join(installDir, ExeName)
	ico := filepath.Join(installDir, IconName)
	var b strings.Builder
	b.WriteString("$ErrorActionPreference='SilentlyContinue'\n")
	b.WriteString("$desk=[Environment]::GetFolderPath('Desktop')\n")
	b.WriteString("$menu=Join-Path ([Environment]::GetFolderPath('Programs')) " + PSQuote(ProductName) + "\n")
	b.WriteString("Remove-Item -LiteralPath (Join-Path $desk " + PSQuote(ProductName+".lnk") + ") -Force\n")
	b.WriteString("Remove-Item -LiteralPath $menu -Recurse -Force\n")
	if !create {
		return b.String()
	}
	b.WriteString("New-Item -ItemType Directory -Force -Path $menu | Out-Null\n")
	b.WriteString("$ws=New-Object -ComObject WScript.Shell\n")
	lnk := func(where, name, target, args, desc string) {
		b.WriteString("$s=$ws.CreateShortcut((Join-Path " + where + " " + PSQuote(name+".lnk") + "))\n")
		b.WriteString("$s.TargetPath=" + PSQuote(target) + "\n")
		b.WriteString("$s.Arguments=" + PSQuote(args) + "\n")
		b.WriteString("$s.WorkingDirectory=" + PSQuote(installDir) + "\n")
		b.WriteString("$s.IconLocation=" + PSQuote(ico+",0") + "\n")
		b.WriteString("$s.Description=" + PSQuote(desc) + "\n")
		b.WriteString("$s.Save()\n")
	}
	lnk("$desk", ProductName, exe, "", "Ouvrir RH SERVICE X-CHANGE (caisse & Mobile Money)")
	lnk("$menu", ProductName, exe, "", "Ouvrir RH SERVICE X-CHANGE (caisse & Mobile Money)")
	lnk("$menu", "Arrêter le serveur local", exe, "--stop", "Arrête le serveur local RH SERVICE X-CHANGE")
	lnk("$menu", "Dossier des données (sauvegarde)", dataDir, "", "Base de données RH SERVICE X-CHANGE : à sauvegarder régulièrement")
	lnk("$menu", "Désinstaller RH SERVICE X-CHANGE", exe, "--uninstall", "Désinstalle l'application (les données sont conservées)")
	return b.String()
}

// RegisterUninstall : entrée « Applications installées » de Windows (utilisateur courant).
func RegisterUninstall(installDir string, sizeKB uint32) error {
	exe := filepath.Join(installDir, ExeName)
	return RegSetValues(UninstallKey, map[string]string{
		"DisplayName":     ProductName,
		"DisplayVersion":  Version,
		"Publisher":       Publisher,
		"DisplayIcon":     filepath.Join(installDir, IconName),
		"InstallLocation": installDir,
		"UninstallString": `"` + exe + `" --uninstall`,
		"Comments":        "Caisse espèces & Mobile Money, pointage, audit inaltérable — 100 % local",
		"InstallDate":     time.Now().Format("20060102"),
	}, map[string]uint32{"NoModify": 1, "NoRepair": 1, "EstimatedSize": sizeKB})
}

// SetAutostart : démarrage du serveur avec Windows (relance automatique après une coupure).
func SetAutostart(installDir string, on bool) error {
	if !on {
		RegDeleteValue(RunKey, RunValue)
		return nil
	}
	return RegSetValues(RunKey, map[string]string{RunValue: `"` + filepath.Join(installDir, ExeName) + `" --no-open`}, nil)
}
