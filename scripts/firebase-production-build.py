"""Build a functional DRAKON static release, not a diagnostic preview.
Run from a clean checkout of the authorized release branch.
No backend mutations; never publish the repository root.
"""
from pathlib import Path, PurePosixPath
import os, re, json, shutil, subprocess, tempfile, base64, binascii, struct
ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "firebase-portal-production"
MARKER = ".drakon-production-generated"
TOKEN = "DRAKON PORTAL PRODUCTION V1"
WEB = {".html", ".js", ".mjs", ".css", ".png", ".jpg", ".jpeg", ".webp", ".svg", ".woff", ".woff2", ".ico"}
ROOT_HTML = {
    "administracion.html", "aula.html", "autorizacion-tutor.html", "aviso-privacidad.html", "certificacion.html", "constancia.html",
    "constancias-batalla.html", "contenidos.html", "correo.html", "cuenta.html",
    "expediente.html", "ficha-inscripcion.html", "gestion.html", "index.html", "prueba-app.html",
    "inscripcion-formal.html", "partners.html", "verificar-constancia.html",
    "verificar-recibo.html",
}
ROOT_RUNTIME = {
    "agenda-diaria.js", "config-entorno.js", "cuenta.css", "cuenta.js",
    "manifest.webmanifest", "estilos.css", "ficha-inscripcion.mjs", "ingreso-alumno.css", "ingreso-publico.mjs",
    "logo-conocer.png", "logo-drakon.png", "logo-icsd.png", "menu-perfil.mjs",
    "recibo-imprimible.js", "supabase-js.min.js", "version-drakon.json",
}
APP_ICONS = {"app-assets/icon-192.png": 192, "app-assets/icon-512.png": 512, "app-assets/icon-maskable-512.png": 512}
TEST_ASSETS = {"src/pruebas-app/prueba.css", "src/pruebas-app/prueba.js", "src/pruebas-app/documento-demo.pdf"}
ASSET_LINKS = ".well-known/assetlinks.json"
APP_PACKAGE = "mx.com.drakon.escuela"
REQUIRED = ROOT_HTML | ROOT_RUNTIME | set(APP_ICONS) | TEST_ASSETS | {"aula-real/config.mjs", "vendor/supabase-2.119.2.js", "src/partners/verificar-recibo.mjs"}

def permitted(path):
    if path == ASSET_LINKS or path in APP_ICONS or path in TEST_ASSETS:
        return True
    p = PurePosixPath(path)
    if not p.parts or p.is_absolute() or ".." in p.parts or any(x.startswith(".") for x in p.parts):
        return False
    if len(p.parts) == 1:
        return path in ROOT_HTML or path in ROOT_RUNTIME or bool(re.fullmatch(r"cuenta-acceso-v\d+\.js", path))
    return p.parts[0] in {"aula-real", "vendor", "src"} and (p.suffix.lower() in WEB or path == "vendor/ec1136-pdf/LICENSES.txt")

PROJECT_REF = "dhfhkmkzceeclyfostde"
PROJECT_URL = f"https://{PROJECT_REF}.supabase.co"
PUBLIC_KEY = re.compile(r"sb_publishable_[A-Za-z0-9_-]{16,}")
SECRET_KEY = re.compile(r"sb_secret_[A-Za-z0-9_-]{8,}")
JWT = re.compile(r"eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+")

def is_public_key(key):
    # Supabase modern browser key or legacy JWT explicitly scoped to anon.
    if PUBLIC_KEY.fullmatch(key):
        return True
    if not JWT.fullmatch(key):
        return False
    try:
        payload = key.split(".")[1]
        claims = json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))
        return isinstance(claims, dict) and claims.get("role") == "anon" and claims.get("ref") == PROJECT_REF
    except (ValueError, TypeError, UnicodeError, binascii.Error):
        return False

def validate_client_config(data, rel):
    # Inspect actual configured values, not comments mentioning forbidden keys.
    # Never log keys. Reject real secret literals or any non-anon JWT anywhere.
    url_key = re.findall(r"""\burl["']?\s*:\s*["']([^"']+)["']""", data)
    key_field = "publishableKey" if rel == "aula-real/config.mjs" else "anonKey"
    keys = re.findall(r"""\b""" + key_field + r"""["']?\s*:\s*["']([^"']+)["']""", data)
    if (url_key != [PROJECT_URL] or len(keys) != 1 or not is_public_key(keys[0])
        or "preview-no-backend" in data or SECRET_KEY.search(data)
        or any(not is_public_key(token) for token in JWT.findall(data))):
        raise SystemExit("Configuración de cliente inesperada: " + rel)

def validate_app_assets(root, paths):
    manifest = json.loads((root / "manifest.webmanifest").read_text(encoding="utf-8"))
    if any(manifest.get(k) != v for k, v in {
        "id": "/", "start_url": "/", "scope": "/", "display": "standalone", "short_name": "DRAKON"
    }.items()):
        raise SystemExit("Manifiesto DRAKON inesperado.")
    expected_icons = {("/" + path, f"{size}x{size}", "image/png",
                      "maskable" if "maskable" in path else "any")
                      for path, size in APP_ICONS.items()}
    if {(i["src"], i["sizes"], i["type"], i["purpose"]) for i in manifest.get("icons", [])} != expected_icons:
        raise SystemExit("Iconos del manifiesto DRAKON inesperados.")
    for path, size in APP_ICONS.items():
        with (root / path).open("rb") as f:
            head = f.read(24)
        if (len(head) != 24 or head[:8] != b"\x89PNG\r\n\x1a\n" or
            head[12:16] != b"IHDR" or struct.unpack(">II", head[16:24]) != (size, size)):
            raise SystemExit("Icono PNG inválido: " + path)
    # No dummy assetlinks.json when the signing certificates are still unknown.
    if ASSET_LINKS in paths:
        statements = json.loads((root / ASSET_LINKS).read_text(encoding="utf-8"))
        if not isinstance(statements, list) or len(statements) != 1:
            raise SystemExit("Digital Asset Links no reconocido: revisar asociación.")
        item = statements[0]
        target = item.get("target", {})
        hashes = target.get("sha256_cert_fingerprints", [])
        if (item.get("relation") != ["delegate_permission/common.handle_all_urls"] or
            target.get("namespace") != "android_app" or target.get("package_name") != APP_PACKAGE or
            not isinstance(hashes, list) or not hashes or
            any(not isinstance(h, str) or not re.fullmatch(r"[A-Fa-f0-9]{2}(?::[A-Fa-f0-9]{2}){31}", h)
                or len(set(h.replace(":", "").lower())) == 1 for h in hashes) or
            len({h.upper() for h in hashes}) != len(hashes)):
            raise SystemExit("Digital Asset Links inválido; confirmar certificado real de firma.")
        # Structural check only: verify public fingerprints with signed APK / Play App Signing.

def build():
    if subprocess.run(["git", "diff", "--quiet", "HEAD", "--"], cwd=ROOT).returncode:
        raise SystemExit("Usa un checkout limpio; hay cambios en archivos rastreados.")
    paths = subprocess.check_output(["git","ls-files","-z"],cwd=ROOT).decode().split("\0")
    selected = {p for p in paths if permitted(p)}
    if REQUIRED - selected:
        raise SystemExit("Faltan recursos: " + ", ".join(sorted(REQUIRED - selected)))
    validate_app_assets(ROOT, paths)
    # No legal draft or placeholder can enter a public production build.
    notice = (ROOT / "aviso-privacidad.html").read_text(encoding="utf-8")
    version = re.search(r'data-aprobado="si"\s+data-version="(\d{4}-\d{2}-\d{2}-r\d+)"', notice)
    if not version or "pendiente de aprobación" in notice.lower():
        raise SystemExit("Aviso de privacidad sin aprobación institucional documentada: no publicar.")
    legal = json.loads((ROOT / "legal" / (version.group(1) + ".json")).read_text(encoding="utf-8"))
    import html
    if legal.get("version") != version.group(1) or any("<p>" + html.escape(p, quote=True).replace("&#x27;", "&#39;") + "</p>" not in notice for p in legal["textos"]["privacidad"].split("\n\n")):
        raise SystemExit("El aviso no coincide con la versión institucional archivada.")
    tutor = (ROOT / "autorizacion-tutor.html").read_text(encoding="utf-8")
    if f'data-aprobado="si" data-version="{version.group(1)}"' not in tutor:
        raise SystemExit("La autorización de tutor no coincide con la versión institucional.")
    # New root pages/runtime must receive an explicit release review.
    unknown = {p for p in paths if p and "/" not in p and PurePosixPath(p).suffix.lower() in WEB and p not in selected}
    if unknown:
        raise SystemExit("Revisar nuevos archivos web raíz: " + ", ".join(sorted(unknown)))
    if OUT.exists() and (OUT.is_symlink() or not (OUT / MARKER).is_file() or (OUT / MARKER).read_text() != TOKEN):
        raise SystemExit("Salida previa no reconocida: no se elimina.")
    revision = subprocess.check_output(["git","rev-parse","HEAD"],cwd=ROOT,text=True).strip()
    with tempfile.TemporaryDirectory(prefix=".firebase-production-",dir=ROOT) as tmp:
        stage = Path(tmp) / "public"
        stage.mkdir()
        for rel in sorted(selected):
            src = ROOT / rel
            if src.is_symlink() or not src.is_file() or not src.resolve().is_relative_to(ROOT):
                raise SystemExit("Recurso inválido: " + rel)
            dst = stage / rel
            dst.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(src,dst)
        (stage/"_includes").mkdir()
        shutil.copyfile(ROOT/"_includes/modulos-drakon.html",stage/"_includes/modulos-drakon.html")
        subprocess.run(["python3",str(ROOT/"scripts/netlify-render.py")],cwd=stage,env={**os.environ,"COMMIT_REF":revision},check=True)
        shutil.rmtree(stage/"_includes")
        for page in stage.glob("*.html"):
            data=page.read_text(encoding="utf-8")
            if "{% include" in data or "{{ site.github.build_revision }}" in data or data.startswith("---") or "VISTA DE PRUEBA DRAKON" in data:
                raise SystemExit("Página no procesada o de prueba: "+page.name)
        # Preserve production client configuration; public anonymous keys only.
        for rel in ("aula-real/config.mjs","config-entorno.js"):
            data=(stage/rel).read_text(encoding="utf-8")
            validate_client_config(data, rel)
        (stage/"version-drakon.json").write_text(json.dumps({"revision":revision,"hosting":"firebase"},ensure_ascii=False)+"\n",encoding="utf-8")
        files=[p for p in stage.rglob("*") if p.is_file()]
        if any(not permitted(p.relative_to(stage).as_posix()) for p in files):
            raise SystemExit("Archivo de salida fuera de lista permitida.")
        total=sum(p.stat().st_size for p in files)
        if total > 25*1024*1024:
            raise SystemExit("Salida superior a 25 MiB: revisar cuota y recursos.")
        (stage/MARKER).write_text(TOKEN,encoding="utf-8")
        if OUT.exists(): shutil.rmtree(OUT)
        stage.rename(OUT)
        print(f"Portal funcional: {len(files)} archivos / {total} bytes / revisión {revision}")
        print("No contiene SQL, docs internos, funciones de servidor, .git ni archivos de configuración secretos.")

if __name__ == "__main__":
    build()
