"""Offline checks of the narrowly-scoped web assets for Play preparation.
Run from a checkout of app-play-preparacion-20261216:
  python3 app-play/test_app_assets.py
No real certificates or existing school data are used.
"""
from pathlib import Path
import importlib.util
import json
import shutil
import tempfile

root = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("drakon_build", root / "scripts/firebase-production-build.py")
b = importlib.util.module_from_spec(spec)
spec.loader.exec_module(b)

assert "manifest.webmanifest" in b.REQUIRED
assert set(b.APP_ICONS) <= b.REQUIRED
assert all(b.permitted(path) for path in ["manifest.webmanifest", *b.APP_ICONS, b.ASSET_LINKS])
assert all(not b.permitted(path) for path in [".well-known/other.json", ".git/config", ".env", "app-assets/unknown.png", "app-play/README.md", "app-play/feature-1024x500.png"])
assert 'rel="manifest" href="/manifest.webmanifest"' in (root / "index.html").read_text()
assert 'id="eliminar-cuenta"' in (root / "aviso-privacidad.html").read_text()
for page in ("index.html", "cuenta.html", "partners.html"):
    assert "aviso-privacidad.html#eliminar-cuenta" in (root / page).read_text()
host = json.loads((root / "firebase-production.json").read_text())["hosting"]
assert "**/.*" not in host["ignore"]
assert "**/.drakon-production-generated" in host["ignore"]

def rejects(fn):
    try:
        fn()
    except (SystemExit, ValueError):
        return
    raise AssertionError("Invalid candidate accepted")

with tempfile.TemporaryDirectory() as folder:
    folder = Path(folder)
    shutil.copy(root / "manifest.webmanifest", folder)
    shutil.copytree(root / "app-assets", folder / "app-assets")
    paths = ["manifest.webmanifest", *b.APP_ICONS]
    b.validate_app_assets(folder, paths)
    # Invalid manifest: external start URL.
    manifest = json.loads((folder / "manifest.webmanifest").read_text())
    manifest["start_url"] = "https://example.invalid/"
    (folder / "manifest.webmanifest").write_text(json.dumps(manifest))
    rejects(lambda: b.validate_app_assets(folder, paths))
    shutil.copy(root / "manifest.webmanifest", folder)
    # Invalid icon: 192px passed off as 512px.
    shutil.copy(folder / "app-assets/icon-192.png", folder / "app-assets/icon-512.png")
    rejects(lambda: b.validate_app_assets(folder, paths))
    shutil.copy(root / "app-assets/icon-512.png", folder / "app-assets/icon-512.png")
    # Negative DAL cases: unknown package and obvious mock fingerprint.
    dal = folder / b.ASSET_LINKS
    dal.parent.mkdir()
    stmt = [{"relation":["delegate_permission/common.handle_all_urls"], "target":{
        "namespace":"android_app", "package_name":b.APP_PACKAGE,
        "sha256_cert_fingerprints":[":".join(["00"] * 32)]
    }}]
    dal.write_text(json.dumps(stmt))
    rejects(lambda: b.validate_app_assets(folder, paths + [b.ASSET_LINKS]))
    stmt[0]["target"]["package_name"] = "invalid.example"
    stmt[0]["target"]["sha256_cert_fingerprints"] = [":".join(f"{k:02X}" for k in range(32))]
    dal.write_text(json.dumps(stmt))
    rejects(lambda: b.validate_app_assets(folder, paths + [b.ASSET_LINKS]))
    # Synthetic, structurally valid example in temp dir only; not a real certificate.
    stmt[0]["target"]["package_name"] = b.APP_PACKAGE
    dal.write_text(json.dumps(stmt))
    b.validate_app_assets(folder, paths + [b.ASSET_LINKS])
print("OK: manifest, exact icon dimensions, allowlist, deletion link release scope, invalid manifest/icon, DAL exclusions and structural validation. No certificate or deployment performed.")
