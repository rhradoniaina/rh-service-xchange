//go:build windows

package rhx

import (
	"encoding/base64"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"
	"unicode/utf16"
	"unsafe"
)

var (
	user32         = syscall.NewLazyDLL("user32.dll")
	procMessageBox = user32.NewProc("MessageBoxW")
	advapi32       = syscall.NewLazyDLL("advapi32.dll")
	procRegCreate  = advapi32.NewProc("RegCreateKeyExW")
	procRegSet     = advapi32.NewProc("RegSetValueExW")
	procRegClose   = advapi32.NewProc("RegCloseKey")
	procRegDelTree = advapi32.NewProc("RegDeleteTreeW")
	procRegOpen    = advapi32.NewProc("RegOpenKeyExW")
	procRegDelVal  = advapi32.NewProc("RegDeleteValueW")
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
	MB_SETFOREGROUND   = 0x10000
	MB_TOPMOST         = 0x40000
	IDOK               = 1
	IDYES              = 6

	hkeyCurrentUser = 0x80000001
	keyAllAccess    = 0xF003F
	regSZ           = 1
	regDWORD        = 4
	createNoWindow  = 0x08000000
	detached        = 0x00000008
)

// MessageBox : fenêtre de dialogue Windows. Retourne le bouton cliqué (IDOK, IDYES…).
func MessageBox(title, text string, flags uint32) int {
	t, _ := syscall.UTF16PtrFromString(text)
	c, _ := syscall.UTF16PtrFromString(title)
	r, _, _ := procMessageBox.Call(0, uintptr(unsafe.Pointer(t)), uintptr(unsafe.Pointer(c)), uintptr(flags|MB_SETFOREGROUND|MB_TOPMOST))
	return int(r)
}

// HiddenCommand : commande lancée sans fenêtre console.
func HiddenCommand(name string, args ...string) *exec.Cmd {
	cmd := exec.Command(name, args...)
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: createNoWindow}
	return cmd
}

// StartDetached : lance un programme qui survit à celui-ci.
func StartDetached(name string, args ...string) error {
	cmd := exec.Command(name, args...)
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: createNoWindow | detached}
	cmd.Dir = filepath.Dir(name)
	return cmd.Start()
}

// OpenURL : ouvre l'adresse dans le navigateur par défaut.
func OpenURL(u string) error {
	return HiddenCommand("rundll32.exe", "url.dll,FileProtocolHandler", u).Start()
}

// PowerShell : exécute un script (encodé, aucun souci de guillemets ni d'accents).
func PowerShell(script string) ([]byte, error) {
	u := utf16.Encode([]rune(script))
	b := make([]byte, len(u)*2)
	for i, v := range u {
		b[2*i], b[2*i+1] = byte(v), byte(v>>8)
	}
	exe := filepath.Join(os.Getenv("SystemRoot"), "System32", "WindowsPowerShell", "v1.0", "powershell.exe")
	if _, err := os.Stat(exe); err != nil {
		exe = "powershell.exe"
	}
	return HiddenCommand(exe, "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-EncodedCommand", base64.StdEncoding.EncodeToString(b)).CombinedOutput()
}

// PSQuote : chaîne PowerShell entre apostrophes.
func PSQuote(s string) string { return "'" + strings.ReplaceAll(s, "'", "''") + "'" }

func utf16z(s string) *uint16 { p, _ := syscall.UTF16PtrFromString(s); return p }

func regOpenCreate(path string) (syscall.Handle, error) {
	var h syscall.Handle
	var disp uint32
	r, _, _ := procRegCreate.Call(hkeyCurrentUser, uintptr(unsafe.Pointer(utf16z(path))), 0, 0, 0, keyAllAccess, 0, uintptr(unsafe.Pointer(&h)), uintptr(unsafe.Pointer(&disp)))
	if r != 0 {
		return 0, syscall.Errno(r)
	}
	return h, nil
}

// RegSetStrings : écrit des valeurs texte (REG_SZ) et numériques (REG_DWORD) sous HKCU\path.
func RegSetValues(path string, strs map[string]string, dwords map[string]uint32) error {
	h, err := regOpenCreate(path)
	if err != nil {
		return err
	}
	defer procRegClose.Call(uintptr(h))
	for k, v := range strs {
		data := utf16.Encode([]rune(v + "\x00"))
		r, _, _ := procRegSet.Call(uintptr(h), uintptr(unsafe.Pointer(utf16z(k))), 0, regSZ, uintptr(unsafe.Pointer(&data[0])), uintptr(len(data)*2))
		if r != 0 {
			return syscall.Errno(r)
		}
	}
	for k, v := range dwords {
		val := v
		r, _, _ := procRegSet.Call(uintptr(h), uintptr(unsafe.Pointer(utf16z(k))), 0, regDWORD, uintptr(unsafe.Pointer(&val)), 4)
		if r != 0 {
			return syscall.Errno(r)
		}
	}
	return nil
}

// RegDeleteKey : supprime HKCU\path et tout son contenu.
func RegDeleteKey(path string) {
	procRegDelTree.Call(hkeyCurrentUser, uintptr(unsafe.Pointer(utf16z(path))))
}

// RegDeleteValue : supprime une valeur sous HKCU\path.
func RegDeleteValue(path, name string) {
	var h syscall.Handle
	if r, _, _ := procRegOpen.Call(hkeyCurrentUser, uintptr(unsafe.Pointer(utf16z(path))), 0, keyAllAccess, uintptr(unsafe.Pointer(&h))); r != 0 {
		return
	}
	defer procRegClose.Call(uintptr(h))
	procRegDelVal.Call(uintptr(h), uintptr(unsafe.Pointer(utf16z(name))))
}

// DefaultDataDir : %LOCALAPPDATA%\RH SERVICE X-CHANGE\data.
func DefaultDataDir(exeDir string) string {
	if base := os.Getenv("LOCALAPPDATA"); base != "" {
		return filepath.Join(base, ProductName, "data")
	}
	return filepath.Join(exeDir, "data")
}

const IsWindows = true

// DeleteDirLater : efface un dossier 2 secondes après la fin de ce programme (désinstallation).
func DeleteDirLater(dir string) error {
	cmdExe := filepath.Join(os.Getenv("SystemRoot"), "System32", "cmd.exe")
	cmd := exec.Command(cmdExe)
	cmd.Dir = filepath.Dir(cmdExe)
	cmd.SysProcAttr = &syscall.SysProcAttr{
		HideWindow:    true,
		CreationFlags: createNoWindow | detached,
		CmdLine:       `/d /c "ping -n 3 127.0.0.1 >nul & rmdir /s /q "` + dir + `""`,
	}
	return cmd.Start()
}
