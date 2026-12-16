"""Build an isolated, read-only Firebase visual preview from tracked DRAKON web assets.

Run in a clean checkout of pruebas-hospedaje-20261216. The existing
firebase.json and live hosting-smoke directory are never touched.
"""
from pathlib import Path, PurePosixPath
import os, re, json, shutil, subprocess, tempfile

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "firebase-portal-preview"
MARKER = ".drakon-preview-generated"
TOKEN = "DRAKON VISUAL PREVIEW V1"
WEB_EXTENSIONS = {".html", ".js", ".mjs", ".css", ".png", ".jpg", ".jpeg", ".webp", ".svg", ".woff", ".woff2", ".ico"}
ASSET_DIRS = {"aula-real", "vendor", "src"}
ROOT_HTML = {
    "administracion.html", "aula.html", "certificacion.html", "constancia.html",
    "constancias-batalla.html", "contenidos.html", "correo.html", "cuenta.html",
    "expediente.html", "ficha-inscripcion.html", "gestion.html", "index.html",
    "inscripcion-formal.html", "partners.html", "verificar-constancia.html",
    "verificar-recibo.html",
}
ROOT_RUNTIME = {
    "agenda-diaria.js", "config-entorno.js", "cuenta.css", "cuenta.js",
    "estilos.css", "ficha-inscripcion.mjs", "ingreso-alumno.css", "ingreso-publico.mjs",
    "logo-conocer.png", "logo-drakon.png", "logo-icsd.png", "menu-perfil.mjs",
    "recibo-imprimible.js", "supabase-js.min.js", "version-drakon.json",
}
REQUIRED = {"index.html", "cuenta.html", "partners.html", "gestion.html",
            "ficha-inscripcion.html", "agenda-diaria.js", "aula-real/config.mjs",
            "vendor/supabase-2.119.2.js", "logo-drakon.png"}
BANNER = """<div role="status" style="position:relative;z-index:10000;background:#fff2b9;color:#18140b;padding:10px 12px;font:600 14px/1.4 system-ui,sans-serif;text-align:center">
VISTA DE PRUEBA DRAKON · Solo revisión visual. No inicies sesión ni ingreses datos reales. El acceso, los formularios y los servicios externos están deshabilitados.
</div>"""
META_CSP = """<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'none'; form-action 'none'; frame-src 'none'; object-src 'none'; base-uri 'self'; media-src 'self' blob: data:"><meta name="robots" content="noindex,nofollow,noarchive">"""
GUARD = """<script>
document.addEventListener('submit',function(event){event.preventDefault();event.stopImmediatePropagation();},true);
document.addEventListener('click',function(event){const link=event.target.closest('a[href]');if(link && link.origin!==location.origin){event.preventDefault();event.stopImmediatePropagation();}},true);
document.addEventListener('DOMContentLoaded',function(){
document.querySelectorAll('input[type=password],input[type=email],input[type=file],form button[type=submit],form button:not([type])').forEach(function(el){el.disabled=true;});
});
</script>"""

def permitted(path):
    p = PurePosixPath(path)
    if not p.parts or p.is_absolute() or ".." in p.parts or any(x.startswith(".") for x in p.parts):
        return False
    if len(p.parts) == 1:
        return path in ROOT_HTML or path in ROOT_RUNTIME or re.fullmatch(r"cuenta-acceso-v\d+\.js", path) is not None
    return p.parts[0] in ASSET_DIRS and (p.suffix.lower() in WEB_EXTENSIONS or path == "vendor/ec1136-pdf/LICENSES.txt")

def build():
    if subprocess.run(["git", "diff", "--quiet", "HEAD", "--"], cwd=ROOT).returncode != 0:
        raise SystemExit("Usa un checkout limpio; hay cambios en archivos rastreados.")
    paths = subprocess.check_output(["git", "ls-files", "-z"], cwd=ROOT).decode().split("\0")
    selected = {path for path in paths if permitted(path)}
    if not REQUIRED <= selected:
        raise SystemExit("Faltan archivos esenciales: " + ", ".join(sorted(REQUIRED-selected)))
    if OUT.exists() and (OUT.is_symlink() or not (OUT/MARKER).is_file() or (OUT/MARKER).read_text() != TOKEN):
        raise SystemExit("El directorio de salida existe pero no es una compilación de prueba reconocida.")
    revision = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()
    with tempfile.TemporaryDirectory(prefix=".firebase-portal-", dir=ROOT) as tmp:
        stage = Path(tmp) / "public"
        stage.mkdir()
        for rel in sorted(selected):
            src = ROOT / rel
            if src.is_symlink() or not src.is_file() or not src.resolve().is_relative_to(ROOT):
                raise SystemExit("Archivo no válido: "+rel)
            dst = stage / rel
            dst.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(src, dst)
        # Reuse the existing high-confidence Jekyll import-map transformation.
        (stage / "_includes").mkdir()
        shutil.copyfile(ROOT / "_includes/modulos-drakon.html", stage / "_includes/modulos-drakon.html")
        subprocess.run(["python3", str(ROOT / "scripts/netlify-render.py")], cwd=stage,
                       env={**os.environ, "COMMIT_REF":revision}, check=True)
        shutil.rmtree(stage / "_includes")
        # Fail closed even if HTTP headers are temporarily misconfigured.
        (stage / "aula-real/config.mjs").write_text(
            'export const config={url:"https://preview-no-backend.invalid",publishableKey:"preview-disabled"};\n', encoding="utf-8")
        (stage / "config-entorno.js").write_text(
            'globalThis.DRAKON_SUPABASE_CONFIG_ERROR="Vista de prueba sin conexión a datos";\n', encoding="utf-8")
        for page in stage.glob("*.html"):
            data = page.read_text(encoding="utf-8")
            data, head_count = re.subn(r"(<head\b[^>]*>)", lambda m:m.group(1)+META_CSP, data, count=1, flags=re.I)
            if not head_count:
                # Some existing pages use the legal HTML5 implicit head.
                data, head_count = re.subn(r"(<html\b[^>]*>)", lambda m:m.group(1)+META_CSP, data, count=1, flags=re.I)
            if not head_count: raise SystemExit("Sin etiqueta html/head: "+page.name)
            data, count = re.subn(r"(<body\b[^>]*>)", lambda m:m.group(1)+BANNER+GUARD, data, count=1, flags=re.I)
            if not count:
                # Mail and constancias-batalla use an implicit body.
                data, count = re.subn(r"(<(?:header|main)\b[^>]*>)", lambda m:"<body>"+BANNER+GUARD+m.group(1), data, count=1, flags=re.I)
            if not count: raise SystemExit("Sin contenido body: "+page.name)
            if "{% include" in data or "{{ site.github.build_revision }}" in data or data.startswith("---"):
                raise SystemExit("Plantilla sin procesar: "+page.name)
            page.write_text(data, encoding="utf-8")
        (stage / MARKER).write_text(TOKEN, encoding="utf-8")
        files = [p for p in stage.rglob("*") if p.is_file() and p.name != MARKER]
        forbidden = [p for p in files if not permitted(p.relative_to(stage).as_posix())]
        if forbidden: raise SystemExit("Archivos fuera de lista permitida")
        size = sum(p.stat().st_size for p in files)
        if size > 25*1024*1024: raise SystemExit("Vista previa superior a 25 MiB; revisar antes de publicar.")
        if OUT.exists(): shutil.rmtree(OUT)
        stage.rename(OUT)
        print(f"Vista visual preparada: {len(files)} archivos / {size} bytes / revision {revision}")
        print("No incluye SQL, documentación interna, funciones de backend, repositorio .git ni credenciales de acceso.")
        print("Publicar exclusivamente en canal temporal; verificar plan Spark sin facturación.")
if __name__ == "__main__":
    build()
