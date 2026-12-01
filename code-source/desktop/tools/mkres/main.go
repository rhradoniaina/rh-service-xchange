// mkres : génère l'icône Windows (rhx.ico) et les ressources liées aux .exe (fichier .syso :
// icône, manifeste, informations de version), sans aucun outil externe.
//
//	go run ./tools/mkres -ico assets/rhx.ico -syso cmd/app/rsrc_windows_amd64.syso \
//	    -desc "RH SERVICE X-CHANGE" -name RH-SERVICE-XCHANGE.exe
//
// Le .syso est un objet COFF (amd64) contenant une section .rsrc ; l'éditeur de liens de Go
// l'intègre automatiquement à l'exécutable Windows du paquet où il se trouve.
package main

import (
	"bytes"
	"encoding/binary"
	"flag"
	"fmt"
	"image/png"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"unicode/utf16"

	"rhx/desktop/rhx"
)

var sizes = []int{16, 20, 24, 32, 40, 48, 64, 128, 256}

type img struct {
	size int
	data []byte
}

func loadPNGs(dir string) []img {
	var out []img
	for _, n := range sizes {
		b, err := os.ReadFile(filepath.Join(dir, fmt.Sprintf("icon-%d.png", n)))
		must(err)
		cfg, err := png.DecodeConfig(bytes.NewReader(b))
		must(err)
		if cfg.Width != n || cfg.Height != n {
			must(fmt.Errorf("icon-%d.png : %dx%d", n, cfg.Width, cfg.Height))
		}
		out = append(out, img{n, b})
	}
	return out
}

func must(err error) {
	if err != nil {
		fmt.Fprintln(os.Stderr, "mkres :", err)
		os.Exit(1)
	}
}

func dim(n int) byte {
	if n >= 256 {
		return 0
	}
	return byte(n)
}

// ---------- fichier .ico (images PNG, Windows Vista et suivants) ----------
func writeICO(path string, imgs []img) {
	var b bytes.Buffer
	le := binary.LittleEndian
	binary.Write(&b, le, [3]uint16{0, 1, uint16(len(imgs))})
	off := 6 + 16*len(imgs)
	for _, im := range imgs {
		b.Write([]byte{dim(im.size), dim(im.size), 0, 0})
		binary.Write(&b, le, uint16(1))
		binary.Write(&b, le, uint16(32))
		binary.Write(&b, le, uint32(len(im.data)))
		binary.Write(&b, le, uint32(off))
		off += len(im.data)
	}
	for _, im := range imgs {
		b.Write(im.data)
	}
	must(os.WriteFile(path, b.Bytes(), 0o644))
}

// ---------- VERSIONINFO ----------
func u16z(s string) []byte {
	u := utf16.Encode([]rune(s + "\x00"))
	b := make([]byte, len(u)*2)
	for i, v := range u {
		binary.LittleEndian.PutUint16(b[2*i:], v)
	}
	return b
}

func pad4(b *bytes.Buffer) {
	for b.Len()%4 != 0 {
		b.WriteByte(0)
	}
}

// node : bloc VERSIONINFO (wLength, wValueLength, wType, szKey, valeur, enfants).
func node(key string, value []byte, valueLen int, text bool, children ...[]byte) []byte {
	var b bytes.Buffer
	b.Write([]byte{0, 0, 0, 0, 0, 0})
	b.Write(u16z(key))
	pad4(&b)
	b.Write(value)
	pad4(&b)
	for _, c := range children {
		b.Write(c)
		pad4(&b)
	}
	out := b.Bytes()
	// La longueur n'inclut pas le bourrage final du dernier enfant.
	l := len(out)
	binary.LittleEndian.PutUint16(out[0:], uint16(l))
	binary.LittleEndian.PutUint16(out[2:], uint16(valueLen))
	t := uint16(0)
	if text {
		t = 1
	}
	binary.LittleEndian.PutUint16(out[4:], t)
	return out
}

func versionParts() [4]uint16 {
	var v [4]uint16
	for i, p := range strings.Split(rhx.Version, ".") {
		if i < 4 {
			n, _ := strconv.Atoi(p)
			v[i] = uint16(n)
		}
	}
	return v
}

func versionInfo(desc, name string) []byte {
	v := versionParts()
	ms := uint32(v[0])<<16 | uint32(v[1])
	ls := uint32(v[2])<<16 | uint32(v[3])
	var ffi bytes.Buffer
	for _, x := range []uint32{0xFEEF04BD, 0x00010000, ms, ls, ms, ls, 0x3F, 0, 0x00040004, 1, 0, 0, 0} {
		binary.Write(&ffi, binary.LittleEndian, x)
	}
	ver := fmt.Sprintf("%d.%d.%d.%d", v[0], v[1], v[2], v[3])
	strs := [][2]string{
		{"CompanyName", rhx.Publisher},
		{"FileDescription", desc},
		{"FileVersion", ver},
		{"InternalName", strings.TrimSuffix(name, ".exe")},
		{"LegalCopyright", "© 2026 RH Service — usage interne"},
		{"OriginalFilename", name},
		{"ProductName", rhx.ProductName},
		{"ProductVersion", rhx.Version},
	}
	var kids [][]byte
	for _, kv := range strs {
		val := u16z(kv[1])
		kids = append(kids, node(kv[0], val, len(val)/2, true))
	}
	table := node("040C04B0", nil, 0, true, kids...)
	sfi := node("StringFileInfo", nil, 0, true, table)
	tr := make([]byte, 4)
	binary.LittleEndian.PutUint16(tr[0:], 0x040C) // français
	binary.LittleEndian.PutUint16(tr[2:], 0x04B0) // Unicode
	vfi := node("VarFileInfo", nil, 0, true, node("Translation", tr, 4, false))
	return node("VS_VERSION_INFO", ffi.Bytes(), ffi.Len(), false, sfi, vfi)
}

func manifest(name string) []byte {
	v := versionParts()
	return []byte(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<assembly xmlns="urn:schemas-microsoft-com:asm.v1" manifestVersion="1.0">
  <assemblyIdentity type="win32" name="RHService.XChange.` + strings.TrimSuffix(name, ".exe") + `" version="` + fmt.Sprintf("%d.%d.%d.%d", v[0], v[1], v[2], v[3]) + `" processorArchitecture="amd64"/>
  <description>` + rhx.ProductName + `</description>
  <dependency><dependentAssembly><assemblyIdentity type="win32" name="Microsoft.Windows.Common-Controls" version="6.0.0.0" processorArchitecture="*" publicKeyToken="6595b64144ccf1df" language="*"/></dependentAssembly></dependency>
  <trustInfo xmlns="urn:schemas-microsoft-com:asm.v3"><security><requestedPrivileges><requestedExecutionLevel level="asInvoker" uiAccess="false"/></requestedPrivileges></security></trustInfo>
  <compatibility xmlns="urn:schemas-microsoft-com:compatibility.v1"><application><supportedOS Id="{8e0f7a12-bfb3-4fe8-b9a5-48fd50a15a9a}"/></application></compatibility>
  <application xmlns="urn:schemas-microsoft-com:asm.v3"><windowsSettings>
    <dpiAware xmlns="http://schemas.microsoft.com/SMI/2005/WindowsSettings">true/pm</dpiAware>
    <dpiAwareness xmlns="http://schemas.microsoft.com/SMI/2016/WindowsSettings">PerMonitorV2</dpiAwareness>
  </windowsSettings></application>
</assembly>
`)
}

// ---------- objet COFF avec section .rsrc ----------
type leaf struct {
	typ, id, lang uint32
	data          []byte
}

func writeSyso(path string, leaves []leaf) {
	le := binary.LittleEndian
	// Arbre : type → nom (ID) → langue.
	types := map[uint32]map[uint32][]leaf{}
	for _, l := range leaves {
		if types[l.typ] == nil {
			types[l.typ] = map[uint32][]leaf{}
		}
		types[l.typ][l.id] = append(types[l.typ][l.id], l)
	}
	sortedKeys := func(m map[uint32]map[uint32][]leaf) []uint32 {
		var k []uint32
		for x := range m {
			k = append(k, x)
		}
		sort.Slice(k, func(i, j int) bool { return k[i] < k[j] })
		return k
	}
	// Taille des répertoires : 16 octets + 8 par entrée.
	dirSize := func(n int) int { return 16 + 8*n }
	off := dirSize(len(types))
	typeOff := map[uint32]int{}
	nameOff := map[[2]uint32]int{}
	for _, t := range sortedKeys(types) {
		typeOff[t] = off
		off += dirSize(len(types[t]))
	}
	for _, t := range sortedKeys(types) {
		ids := sortedIDs(types[t])
		for _, id := range ids {
			nameOff[[2]uint32{t, id}] = off
			off += dirSize(len(types[t][id]))
		}
	}
	entryOff := map[*leaf]int{}
	var ordered []*leaf
	for _, t := range sortedKeys(types) {
		for _, id := range sortedIDs(types[t]) {
			for i := range types[t][id] {
				l := &types[t][id][i]
				entryOff[l] = off
				ordered = append(ordered, l)
				off += 16
			}
		}
	}
	dataOff := map[*leaf]int{}
	for _, l := range ordered {
		off = (off + 7) &^ 7
		dataOff[l] = off
		off += len(l.data)
	}
	sec := make([]byte, (off+7)&^7)
	putDir := func(at, n int) {
		le.PutUint16(sec[at+14:], uint16(n)) // NumberOfIdEntries
	}
	putDir(0, len(types))
	for i, t := range sortedKeys(types) {
		le.PutUint32(sec[16+8*i:], t)
		le.PutUint32(sec[16+8*i+4:], uint32(typeOff[t])|0x80000000)
	}
	var relocs []uint32
	for _, t := range sortedKeys(types) {
		ids := sortedIDs(types[t])
		putDir(typeOff[t], len(ids))
		for i, id := range ids {
			at := typeOff[t] + 16 + 8*i
			le.PutUint32(sec[at:], id)
			le.PutUint32(sec[at+4:], uint32(nameOff[[2]uint32{t, id}])|0x80000000)
			ls := types[t][id]
			putDir(nameOff[[2]uint32{t, id}], len(ls))
			for j := range ls {
				l := &types[t][id][j]
				at2 := nameOff[[2]uint32{t, id}] + 16 + 8*j
				le.PutUint32(sec[at2:], l.lang)
				le.PutUint32(sec[at2+4:], uint32(entryOff[l]))
				e := entryOff[l]
				le.PutUint32(sec[e:], uint32(dataOff[l])) // RVA, corrigée par la relocation
				le.PutUint32(sec[e+4:], uint32(len(l.data)))
				relocs = append(relocs, uint32(e))
				copy(sec[dataOff[l]:], l.data)
			}
		}
	}
	// En-tête COFF + 1 section + relocations + table des symboles.
	var b bytes.Buffer
	const hdr, shdr = 20, 40
	rawPtr := hdr + shdr
	relPtr := rawPtr + len(sec)
	symPtr := relPtr + 10*len(relocs)
	binary.Write(&b, le, uint16(0x8664)) // AMD64
	binary.Write(&b, le, uint16(1))
	binary.Write(&b, le, uint32(0))
	binary.Write(&b, le, uint32(symPtr))
	binary.Write(&b, le, uint32(1))
	binary.Write(&b, le, uint16(0))
	binary.Write(&b, le, uint16(0))
	b.Write([]byte(".rsrc\x00\x00\x00"))
	binary.Write(&b, le, uint32(0))
	binary.Write(&b, le, uint32(0))
	binary.Write(&b, le, uint32(len(sec)))
	binary.Write(&b, le, uint32(rawPtr))
	binary.Write(&b, le, uint32(relPtr))
	binary.Write(&b, le, uint32(0))
	binary.Write(&b, le, uint16(len(relocs)))
	binary.Write(&b, le, uint16(0))
	binary.Write(&b, le, uint32(0x40000040)) // INITIALIZED_DATA | MEM_READ
	b.Write(sec)
	for _, r := range relocs {
		binary.Write(&b, le, r)
		binary.Write(&b, le, uint32(0))
		binary.Write(&b, le, uint16(3)) // IMAGE_REL_AMD64_ADDR32NB
	}
	b.Write([]byte(".rsrc\x00\x00\x00"))
	binary.Write(&b, le, uint32(0))
	binary.Write(&b, le, uint16(1))
	binary.Write(&b, le, uint16(0))
	b.WriteByte(3) // IMAGE_SYM_CLASS_STATIC
	b.WriteByte(0)
	binary.Write(&b, le, uint32(4)) // table des chaînes vide
	must(os.WriteFile(path, b.Bytes(), 0o644))
}

func sortedIDs(m map[uint32][]leaf) []uint32 {
	var k []uint32
	for x := range m {
		k = append(k, x)
	}
	sort.Slice(k, func(i, j int) bool { return k[i] < k[j] })
	return k
}

func main() {
	assets := flag.String("assets", "assets", "dossier des PNG icon-<taille>.png")
	ico := flag.String("ico", "", "fichier .ico à écrire")
	syso := flag.String("syso", "", "fichier .syso à écrire")
	desc := flag.String("desc", rhx.ProductName, "description du fichier")
	name := flag.String("name", rhx.ExeName, "nom d'origine du fichier")
	flag.Parse()
	imgs := loadPNGs(*assets)
	if *ico != "" {
		writeICO(*ico, imgs)
	}
	if *syso == "" {
		return
	}
	const lang = 0x040C
	var leaves []leaf
	var grp bytes.Buffer
	binary.Write(&grp, binary.LittleEndian, [3]uint16{0, 1, uint16(len(imgs))})
	for i, im := range imgs {
		leaves = append(leaves, leaf{3, uint32(i + 1), lang, im.data}) // RT_ICON
		grp.Write([]byte{dim(im.size), dim(im.size), 0, 0})
		binary.Write(&grp, binary.LittleEndian, uint16(1))
		binary.Write(&grp, binary.LittleEndian, uint16(32))
		binary.Write(&grp, binary.LittleEndian, uint32(len(im.data)))
		binary.Write(&grp, binary.LittleEndian, uint16(i+1))
	}
	leaves = append(leaves,
		leaf{14, 1, lang, grp.Bytes()},              // RT_GROUP_ICON
		leaf{16, 1, lang, versionInfo(*desc, *name)}, // RT_VERSION
		leaf{24, 1, lang, manifest(*name)},           // RT_MANIFEST
	)
	writeSyso(*syso, leaves)
}
