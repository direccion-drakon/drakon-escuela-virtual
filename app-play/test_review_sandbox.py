"""Browser/regression tests for the isolated reviewer experience, not the real backend."""
from pathlib import Path
from functools import partial
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
import threading
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]
CSP="default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'none'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"
class Handler(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Content-Security-Policy", CSP)
        super().end_headers()
    def log_message(self,*args): pass

def main():
    source=(ROOT/"src/pruebas-app/revisor.js").read_text()
    assert not any(word in source.lower() for word in ("fetch(", "xmlhttprequest", "websocket", "sendbeacon", "document.cookie", "http://", "https://", "service_role", ".from("))
    server=ThreadingHTTPServer(("127.0.0.1",0),partial(Handler,directory=str(ROOT)))
    threading.Thread(target=server.serve_forever,daemon=True).start()
    base="http://127.0.0.1:"+str(server.server_port)
    requests=[]; errors=[]
    try:
        with sync_playwright() as p:
            opts={"headless":True,"args":["--no-sandbox"]}
            if Path("/usr/lib/chromium/chromium").exists(): opts["executable_path"]="/usr/bin/chromium"
            browser=p.chromium.launch(**opts)
            ctx=browser.new_context(viewport={"width":360,"height":780})
            ctx.route("**/*",lambda r: r.continue_() if r.request.url.startswith(base+"/") else r.abort())
            page=ctx.new_page()
            page.on("request",lambda r:requests.append((r.method,r.url)))
            page.on("pageerror",lambda e:errors.append(str(e)))
            page.goto(base+"/prueba-app.html")
            role=lambda v:page.locator('[data-review-role="'+v+'"]').click()
            btn=lambda id:page.locator("#review-"+id)
            role("alumno")
            assert btn("enroll").is_disabled() and btn("theory").is_disabled()
            role("asociado")
            assert btn("report-pay").is_disabled()
            btn("refer").click()
            assert btn("refer").is_disabled()
            role("direccion")
            assert btn("confirm-pay").is_disabled()
            btn("approve").click()
            role("alumno")
            btn("student-site").select_option("Tepalcatepec")
            btn("student-turn").select_option("Vespertino")
            btn("enroll").click()
            page.locator('input[name=review-answer][value=incorrect]').check()
            btn("theory").click()
            assert "incorrecta" in btn("status").inner_text()
            page.locator('input[name=review-answer][value=correct]').check()
            btn("theory").click()
            assert "Módulo 2 bloqueado" in btn("panel").inner_text()
            btn("evidence").click()
            role("instructor")
            assert btn("practical").is_disabled()
            btn("attendance").click()
            btn("practical").click()
            assert "aún no está aprobada" in btn("status").inner_text()
            for i in range(3):btn("criterion-"+str(i)).check()
            btn("practical").click()
            assert "ha desbloqueado" in btn("status").inner_text()
            role("alumno")
            assert "Módulo 2 desbloqueado" in btn("panel").inner_text()
            role("asociado")
            btn("report-pay").click()
            role("direccion")
            btn("confirm-pay").click()
            btn("issue-doc").click()
            btn("add-content").click()
            assert btn("settle").is_enabled()
            btn("settle").click()
            role("asociado")
            assert "Liquidada" in btn("panel").inner_text() and "$200" in btn("panel").inner_text()
            page.reload()
            assert btn("panel").get_by_text("Liquidada").is_visible()
            for width in (320,360,768,1280):
                page.set_viewport_size({"width":width,"height":780})
                for r in ("alumno","instructor","direccion","asociado"):
                    role(r)
                    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"),f"overflow {width} {r}"
            page.on("dialog",lambda d:d.accept())
            btn("reset").click()
            assert page.evaluate("localStorage.getItem('drakon-review-sandbox-v2') === null")
            role("direccion")
            assert btn("approve").is_disabled()
            role("asociado");btn("refer").click();role("direccion");btn("reject").click()
            assert btn("approve").is_disabled();role("alumno");assert btn("enroll").is_disabled()
            assert not errors, errors
            assert all(method=="GET" and url.startswith(base+"/") for method,url in requests),requests
            browser.close()
    finally:server.shutdown();server.server_close()
    print(f"PASS: 4 roles; pre-enrollment approval/rejection; academic gating; evidence, attendance, assessment; simulated payment, commission, settlement; persistence, reset; widths 320/360/768/1280; {len(requests)} local GET requests only; no page errors")
if __name__=="__main__":main()
