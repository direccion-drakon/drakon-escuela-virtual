"""Local fixture using existing static HTML and the real tab module; no production account or backend."""
from pathlib import Path
from lxml import html
from playwright.sync_api import sync_playwright
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from threading import Thread
import tempfile, shutil, re
root=Path(__file__).resolve().parents[1]
artifacts=root/'qa-tabs-artifacts';artifacts.mkdir(exist_ok=True)
with tempfile.TemporaryDirectory() as tmp:
 p=Path(tmp);shutil.copytree(root/'aula-real',p/'aula-real')
 for filename in ['cuenta.css','estilos.css','logo-drakon.png','logo-icsd.png','logo-conocer.png']:
  if (root/filename).is_file():shutil.copyfile(root/filename,p/filename)
 for name in ['administracion','partners','aula']:
  dom=html.document_fromstring(re.sub(r'\A---.*?---\s*','',(root/(name+'.html')).read_text(),count=1,flags=re.S))
  for elem in dom.xpath('//script|//link[@rel="stylesheet"]'):
   elem.drop_tree()
  head=dom.xpath('//head')[0];head.append(html.Element('link',rel='stylesheet',href='estilos.css'));head.append(html.Element('link',rel='stylesheet',href='aula-real/portal-tabs.css'))
  head.append(html.Element('script',type='module',src='aula-real/portal-tabs.mjs'))
  (p/(name+'.html')).write_text(html.tostring(dom,encoding='unicode'))
 account='''<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="cuenta.css"><link rel="stylesheet" href="aula-real/portal-tabs.css"></head><body><header class="mast"><div><strong>DRAKON</strong><p>Aula de enseñanza</p></div><nav><a href="#">Inicio</a> · <a href="#">Mi credencial</a></nav></header><main class="wrap"><h1>Mi cuenta</h1><p>Perfil de prueba · Datos ficticios</p>
 <section id="agendaDia"><h2>Clases de hoy</h2><p>Barbería profesional · Grupo de demostración</p></section><section id="personal"></section><section id="seguimiento"></section>
 </main><script type="module">
 import {accountTabs} from './aula-real/portal-tabs.mjs';
 import {mountPanelInstructor} from './aula-real/panel-instructor-v1.mjs';
 const rol=new URLSearchParams(location.search).get('rol');const tracking=document.getElementById('seguimiento'),personal=document.getElementById('personal');
 if(rol==='instructor'){
  const host=document.createElement('section');tracking.append(host);
  window.c=await mountPanelInstructor(host,['Vista del alumno','Guía del instructor','Evaluación de conocimientos','Evaluación práctica del módulo','Asistencia y observación del taller'].map((n,i)=>[n,section=>{section.innerHTML='<h2>'+n+'</h2><div class="resource-card"><h3>Módulo 1 · Sesión S02</h3><p>Vista de prueba con contenido ficticio</p><label>Seleccionar alumno<input value="'+i+'"></label></div>';return {destroy(){}};}]),{overview:document.getElementById('agendaDia')});
 }else{
  for(let [group,target] of (rol==='alumno'?[['inicio',tracking],['modulos',tracking],['materiales',tracking],['evaluaciones',tracking],['calificaciones',tracking],['trabajos',tracking],['indicaciones',tracking],['constancias',tracking]]:[['inicio',personal],['personal',personal],['modulos',tracking],['materiales',tracking],['evaluaciones',tracking],['avance',tracking],['diario',tracking],['indicaciones',tracking],['constancias',tracking]])){
   const n=document.createElement('section');n.dataset.dkAccountGroup=group;n.innerHTML='<h2>'+({inicio:'Mi avance',personal:'Instructores y alumnos',modulos:'Lecciones de los ocho módulos',materiales:'Anexos de las sesiones',evaluaciones:'Evaluación final por unidad',calificaciones:'Evaluaciones del módulo',trabajos:'Mis trabajos',indicaciones:'Indicaciones del instructor',constancias:'Constancia de conclusión',avance:'Avance del alumno',diario:'Registro diario'}[group])+'</h2><div class="resource-card"><h3>Sesión S02 · Herramientas de barbería</h3><p>Contenido de demostración. Datos ficticios.</p><label>Campo de prueba<input value="inicial"></label><button>Consultar recurso</button></div>';target.append(n);
  }
  window.c=accountTabs(rol,{hasFicha:true});
 }
 </script></body></html>'''
 (p/'account.html').write_text(account)
 class Handler(SimpleHTTPRequestHandler):
  def __init__(self,*a,**kw):super().__init__(*a,directory=tmp,**kw)
  def log_message(self,*a):pass
 server=ThreadingHTTPServer(('127.0.0.1',0),Handler);Thread(target=server.serve_forever,daemon=True).start()
 base=f'http://127.0.0.1:{server.server_port}/'
 with sync_playwright() as playwright:
  browser=playwright.chromium.launch(args=['--no-sandbox','--disable-dev-shm-usage'])
  for width in [360,390,1280]:
   page=browser.new_page(viewport={'width':width,'height':844})
   err=[];page.on('pageerror',lambda e:err.append(str(e)))
   def visible(selector):return page.locator(selector).is_visible()
   def choose(key):page.locator('[data-dk-tab="'+key+'"]').click()
   def count_tabs(n):assert page.locator('.dk-portal-tab[data-dk-tab]').count()==n
   def evidence(name):
    page.locator('.dk-portal-tabs').scroll_into_view_if_needed()
    assert page.evaluate('document.characterSet') == 'UTF-8'
    assert page.evaluate('''() => {const track=document.querySelector(".dk-portal-tab-track"),active=track.querySelector(".dk-active");const t=track.getBoundingClientRect(),a=active.getBoundingClientRect();return a.left >= t.left-2 && a.right <= t.right+2}'''), 'La pestaña activa debe permanecer visible'
    page.screenshot(path=str(artifacts/f'{name}-{width}.png'),full_page=False)
    assert page.evaluate('document.querySelector(".dk-portal-tabs").getBoundingClientRect().width')<=width

   for role,keys in [('alumno',['inicio','modulos','materiales','evaluaciones','calificaciones','trabajos','indicaciones','constancias']),('direccion',['inicio','personal','modulos','materiales','evaluaciones','avance','diario','indicaciones','constancias'])]:
    page.goto(base+'account.html?rol='+role);page.wait_for_selector('.dk-portal-tabs')
    count_tabs(len(keys))
    for key in keys:
     choose(key)
     assert page.locator('[data-dk-account-group]:visible').count()==1, (role,key)
     assert visible('[data-dk-account-group="'+key+'"]')
    choose('materiales');evidence(role);page.locator('[data-dk-account-group="materiales"] input').fill('sin perder datos')
    choose('inicio');choose('materiales');assert page.locator('[data-dk-account-group="materiales"] input').input_value()=='sin perder datos'
    page.evaluate('window.c.destroy()');assert not page.locator('.dk-portal-tabs').count()
    print(f'PASS {role} {width}px: {len(keys)} tabs, exclusión, datos intactos y limpieza')
   page.goto(base+'account.html?rol=instructor');page.wait_for_selector('.dk-portal-tabs');count_tabs(6)
   for k in range(5):
    choose(str(k));page.wait_for_selector('#instructor-apartado-'+str(k)+' input');assert page.locator('[id^=instructor-apartado-]:visible').count()==1
   choose('inicio');assert visible('#agendaDia') and not page.locator('[id^=instructor-apartado-]:visible').count()
   page.evaluate('window.c.open(3)');page.wait_for_selector('#instructor-apartado-3 input');assert page.locator('[data-dk-tab="3"]').get_attribute('aria-pressed')=='true'
   evidence('instructor');page.evaluate('window.c.destroy()');assert not page.locator('.dk-portal-tabs').count()
   print(f'PASS instructor {width}px: 6 tabs, lazy mounts, salto a evaluación práctica')
   page.goto(base+'partners.html');page.wait_for_load_state('networkidle')
   assert page.locator('.dk-portal-tabs').count()==0
   page.evaluate('document.getElementById("panel").hidden=false;document.getElementById("agendaDia").hidden=false')
   page.wait_for_selector('.dk-portal-tabs');count_tabs(6)
   for key in ['inicio','referidos','pagos','comisiones','publicidad','perfil']:choose(key)
   assert visible('#tituloFichaAsociado')
   choose('pagos');assert not visible('#tituloFichaAsociado') and not visible('#curso');choose('referidos');evidence('asociado')
   page.evaluate('document.getElementById("panel").hidden=true');page.wait_for_selector('.dk-portal-tabs',state='detached');assert visible('#curso')
   print(f'PASS asociado {width}px: 6 tabs y cierre de sesión restituye portal público')
   page.goto(base+'administracion.html');page.wait_for_load_state('networkidle');assert page.locator('.dk-portal-tabs').count()==0
   page.evaluate('document.getElementById("panel").hidden=false;document.getElementById("seccionPartners").hidden=false;document.getElementById("dgVista").hidden=false')
   page.wait_for_selector('.dk-portal-tabs');count_tabs(8)
   for key in ['inicio','alumnos','inscripciones','academico','asociados','pagos','finanzas','publicidad']:choose(key)
   choose('alumnos');assert visible('#dgAlumnos') and not visible('#dgInscripciones');evidence('administracion')
   page.evaluate('location.hash="dgPagos"');page.wait_for_selector('#dgPagos');assert page.locator('[data-dk-tab="pagos"]').get_attribute('aria-pressed')=='true'
   page.evaluate('document.getElementById("seccionPartners").hidden=true');assert not visible('#dgPagos')
   page.evaluate('document.getElementById("panel").hidden=true');page.wait_for_selector('.dk-portal-tabs',state='detached')
   print(f'PASS administración {width}px: 8 tabs, enlace profundo y permisos intactos')
   page.goto(base+'aula.html');page.wait_for_load_state('networkidle');assert page.locator('.dk-portal-tabs').count()==0
   page.evaluate('document.getElementById("aula").hidden=false;document.getElementById("modulos").textContent="Módulos de demostración"');page.wait_for_selector('.dk-portal-tabs');count_tabs(2)
   choose('avance');assert visible('#resumenProgreso') and not visible('#modulos')
   choose('modulos');assert visible('#modulos') and not visible('#panelEvaluacion')
   page.evaluate('document.getElementById("panelEvaluacion").hidden=false');assert visible('#panelEvaluacion')
   print(f'PASS aula anterior {width}px: módulos y evaluación existente, progreso aparte')
   assert not err,err
   page.close()
  browser.close()
 server.shutdown()
