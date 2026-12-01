//go:build !windows

package rhx

// Équivalents hors Windows : permettent de compiler et de TESTER le serveur sous Linux / macOS.

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
)

const (
	MB_OK              = 0x0
	MB_OKCANCEL        = 0x1
	MB_YESNO           = 0x4
	MB_ICONERROR       = 0x10
	MB_ICONQUESTION    = 0x20
	MB_ICONWARNING     = 0x30
	MB_ICONINFORMATION = 0x40
	MB_DEFBUTTON2      = 0x100
	IDOK               = 1
	IDYES              = 6
)

// MessageBox : affiché dans la console ; répond « Oui / OK » (mode non interactif).
func MessageBox(title, text string, flags uint32) int {
	fmt.Fprintf(os.Stderr, "[%s] %s\n", title, text)
	if flags&MB_YESNO != 0 {
		return IDYES
	}
	return IDOK
}

func HiddenCommand(name string, args ...string) *exec.Cmd { return exec.Command(name, args...) }

func StartDetached(name string, args ...string) error { return exec.Command(name, args...).Start() }

func OpenURL(u string) error {
	switch runtime.GOOS {
	case "darwin":
		return exec.Command("open", u).Start()
	default:
		return exec.Command("xdg-open", u).Start()
	}
}

func PowerShell(script string) ([]byte, error) { return nil, fmt.Errorf("PowerShell indisponible") }

func PSQuote(s string) string { return "'" + strings.ReplaceAll(s, "'", "''") + "'" }

func RegSetValues(path string, strs map[string]string, dwords map[string]uint32) error { return nil }
func RegDeleteKey(path string)                                                          {}
func RegDeleteValue(path, name string)                                                  {}

func DefaultDataDir(exeDir string) string { return filepath.Join(exeDir, "data") }

const IsWindows = false

func DeleteDirLater(dir string) error { return nil }
