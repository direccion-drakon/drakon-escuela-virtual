"""Smoke test the isolated tester module. Optional --browser exercises it in Chromium."""
from pathlib import Path
import argparse, json, re, threading, tempfile
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from functools import partial
ROOT = Path(__file__).resolve().parents[1]
PAGE = ROOT / "prueba-app.html"
PDF = ROOT / "src/pruebas-app/documento-demo.pdf"

def structural():
    text = PAGE.read_text(encoding="utf-8")
    js = (ROOT / "src/pruebas-app/prueba.js").read_text(encoding="utf-8")
    assert 'noindex,nofollow' in text
    assert 'No necesitas iniciar sesión' in text and 'no modifican ningún expediente' in text
    assert '/prueba-app.html' in (ROOT/"index.html").read_text(encoding="utf-8")
    assert all('name="'+task+'"' in text for task in ("agenda","leccion","ficha","documentos"))
    assert PDF.read_bytes().startswith(b"%PDF-") and PDF.stat().st_size < 100_000
    assert all(word not in js.lower() for word in ("fetch(", "xmlhttprequest", "supabase", "sendbeacon", "document.cookie"))
    assert 'localStorage' in js and 'mailto:direccion@drakon.com.mx' in js
    config=json.loads((ROOT/"firebase-production.json").read_text())
    assert {"source":"/prueba-app","destination":"/prueba-app.html"} in config["hosting"]["rewrites"]
    for route in ("/prueba-app","/prueba-app.html"):
        header=next(item for item in config["hosting"]["headers"] if item["source"]==route)
        csp=next(h["value"] for h in header["headers"] if h["key"]=="Content-Security-Policy")
        assert "connect-src 'none'" in csp and "form-action 'none'" in csp
    print("Estructura, privacidad local, PDF y rutas: OK")

def browser():
    from playwright.sync_api import sync_playwright
    class Handler(SimpleHTTPRequestHandler):
        def end_headers(self):
            if self.path.split("?")[0] == "/prueba-app.html":
                self.send_header("Content-Security-Policy","default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'none'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'")
            super().end_headers()
        def log_message(self,*args): pass
    server=ThreadingHTTPServer(("127.0.0.1",0),partial(Handler,directory=str(ROOT)))
    threading.Thread(target=server.serve_forever,daemon=True).start()
    base="http://127.0.0.1:"+str(server.server_port)
    try:
        with sync_playwright() as p:
            opts={"headless":True}
            if Path("/usr/bin/chromium").exists(): opts["executable_path"]="/usr/bin/chromium"
            chromium=p.chromium.launch(**opts)
            context=chromium.new_context(viewport={"width":360,"height":780},accept_downloads=True)
            context.route("**/*",lambda r:r.continue_() if r.request.url.startswith(base+"/") else r.abort())
            page=context.new_page()
            errors=[]
            page.on("pageerror",lambda e:errors.append(str(e)))
            page.goto(base+"/prueba-app.html")
            assert page.locator("#progress-text").inner_text()=="0 de 4"
            page.locator("#sede").select_option("Buenavista")
            page.locator("#consultar").click()
            assert "Buenavista" in page.locator("#agenda-result").inner_text() and "Apatzingán" not in page.locator("#agenda-result").inner_text()
            page.locator("#rol").select_option("direccion")
            page.locator("#consultar").click()
            assert "Tepalcatepec" in page.locator("#agenda-result").inner_text() and page.locator("#agenda-result li").count()==6
            page.locator('input[name=agenda][value=ok]').check()
            page.locator("summary").click()
            page.locator('input[name=respuesta][value=a]').check()
            page.locator("#ejercicio button").click()
            assert "Intenta de nuevo" in page.locator("#respuesta-result").inner_text()
            page.locator('input[name=respuesta][value=b]').check()
            page.locator("#ejercicio button").click()
            assert "Correcto" in page.locator("#respuesta-result").inner_text()
            page.locator('input[name=leccion][value=ok]').check()
            page.locator("#ficha-form button").click()
            assert page.locator("#ficha-result").is_hidden()
            page.locator("#ficha-sede").select_option("Tepalcatepec")
            page.locator("#ficha-horario").select_option("Vespertino")
            page.locator("#ficha-form button").click()
            assert "Tepalcatepec" in page.locator("#ficha-result").inner_text()
            page.locator('input[name=ficha][value=ok]').check()
            with page.expect_download() as download:
                page.get_by_role("link",name="Descargar PDF de prueba").click()
            assert download.value.path().read_bytes().startswith(b"%PDF-")
            page.locator("#pdf-file").set_input_files(str(PDF))
            assert "No se leyó ni envió" in page.locator("#file-result").inner_text()
            page.locator('input[name=documentos][value=fail]').check()
            assert page.locator("#progress-text").inner_text()=="4 de 4"
            page.locator("#observaciones").fill("Prueba técnica sin datos personales")
            page.locator("#dispositivo").fill("Android de demostración")
            assert page.locator("#correo").get_attribute("href").startswith("mailto:direccion@drakon.com.mx?")
            with page.expect_download() as report: page.locator("#exportar").click()
            assert "PDF: Incidencia" in report.value.path().read_text()
            page.reload()
            assert page.locator("#progress-text").inner_text()=="4 de 4"
            assert page.locator("#observaciones").input_value()=="Prueba técnica sin datos personales"
            assert "Tepalcatepec" in page.locator("#ficha-result").inner_text()
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
            # Wider viewport and a phone narrower than most Android devices.
            for width in (320,768,1280):
                page.set_viewport_size({"width":width,"height":820})
                assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), width
            page.on("dialog",lambda d:d.accept())
            page.locator("#reiniciar").click()
            assert page.locator("#progress-text").inner_text()=="0 de 4" and page.locator("#observaciones").input_value()==""
            assert page.evaluate("localStorage.getItem('drakon-app-test-local-v1') === null")
            assert not errors, errors
            chromium.close()
        print("Chromium: agenda, ejercicio, ficha, descarga/selección PDF, reporte, persistencia y borrado; anchos 320/360/768/1280: OK")
    finally:
        server.shutdown();server.server_close()

if __name__=="__main__":
    parser=argparse.ArgumentParser();parser.add_argument("--browser",action="store_true")
    args=parser.parse_args();structural()
    if args.browser: browser()
