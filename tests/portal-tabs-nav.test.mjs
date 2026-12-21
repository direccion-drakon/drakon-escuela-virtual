import assert from 'node:assert/strict';
let focused=null;
class E {
 constructor(tag='section',id='',text=''){this.tagName=tag.toUpperCase();this.id=id;this.textContent=text;this.children=[];this.parentNode=null;this.attrs=new Map();this.dataset={};this.hidden=false;this.events={};this.style={};this.className='';this.classList={toggle:(key,on)=>{if(on)this.attrs.set('class:'+key,'');else this.attrs.delete('class:'+key);}};}
 get parentElement(){return this.parentNode}
 get firstElementChild(){return this.children[0]}
 get nextElementSibling(){return this.parentNode?.children[this.parentNode.children.indexOf(this)+1]}
 append(...nodes){for(let n of nodes){n.parentNode=this;this.children.push(n)}}
 insertBefore(n,other){n.parentNode=this;this.children.splice(this.children.indexOf(other),0,n)}
 replaceChildren(){for(let n of this.children)n.parentNode=null;this.children=[]}
 remove(){if(this.parentNode){const p=this.parentNode;p.children=p.children.filter(x=>x!==this);this.parentNode=null}}
 setAttribute(k,v){this.attrs.set(k,String(v))}
 getAttribute(k){return this.attrs.get(k)??null}
 hasAttribute(k){return this.attrs.has(k)}
 removeAttribute(k){if(k==='id')this.id='';this.attrs.delete(k)}
 toggleAttribute(k,force){if(force)this.attrs.set(k,'');else this.attrs.delete(k)}
 addEventListener(k,fn){this.events[k]=fn}
 focus(){focused=this}
 scrollIntoView(){}
 contains(n){return this===n||this.children.some(c=>c.contains(n))}
 matches(q){return q.split(',').some(x=>x.toUpperCase()===this.tagName)}
 querySelector(q){return flatten(this).slice(1).find(n=>n.matches(q))||null}
}
globalThis.Element=E;
globalThis.HTMLAnchorElement=class extends E{};
const flatten=e=>[e,...e.children.flatMap(flatten)];
let main=new E('main');
globalThis.document={documentElement:{dataset:{}},createElement:t=>new E(t),getElementById:id=>flatten(main).find(e=>e.id===id)||null,querySelectorAll:q=>flatten(main).filter(n=>q.includes('"'+n.dataset.dkAccountGroup+'"')),addEventListener(){},removeEventListener(){},get activeElement(){return focused}};
globalThis.window={addEventListener(){},removeEventListener(){}};
globalThis.location={hash:'',href:'https://local.test/cuenta.html',pathname:'/cuenta.html'};
globalThis.requestAnimationFrame=fn=>fn();
let check=0;function ok(value){assert.ok(value);check++}
const {mountPortalTabs,accountTabs}=await import('../aula-real/portal-tabs.mjs');
const {mountPanelInstructor}=await import('../aula-real/panel-instructor-v1.mjs');
const visible=n=>!n.hidden&&!n.hasAttribute('data-dk-tab-hidden')&&(!n.parentElement||visible(n.parentElement));
let agenda=new E('section','agendaDia'),tracking=new E('section','seguimiento'),personal=new E('section','personal');main.append(agenda,personal,tracking);
for(const role of ['alumno','direccion']){
 personal.replaceChildren();tracking.replaceChildren();
 const keys=role==='alumno'?['inicio','modulos','materiales','evaluaciones','calificaciones','trabajos','indicaciones','constancias']:['inicio','personal','modulos','materiales','evaluaciones','avance','diario','indicaciones','constancias'];
 const sections=keys.map(k=>{const e=new E();e.dataset.dkAccountGroup=k;const parent=role==='direccion'&&['inicio','personal'].includes(k)?personal:tracking;parent.append(e);return e});
 const nav=accountTabs(role,{hasFicha:true});ok(nav.active==='inicio');
 for(const [i,k] of keys.entries()){ok(nav.select(k));ok(visible(sections[i]));ok(sections.filter(visible).length===1);}
 sections[2].hidden=true;nav.select(keys[2]);ok(!visible(sections[2]));ok(sections[2].hidden);
 nav.destroy();ok(main.children.every(n=>n.className!=='dk-portal-tabs'));ok(sections.every(n=>!n.hasAttribute('data-dk-tab-hidden')));
}
tracking.replaceChildren();personal.replaceChildren();
const host=new E('section');tracking.append(host);
let mounts=0,destroyed=0;
const view=await mountPanelInstructor(host,Array.from({length:5},(_,i)=>['Apartado '+i,async section=>{mounts++;section.append(new E('input'));return{destroy(){destroyed++}}}]),{overview:agenda});
ok(mounts===1);
for(let i=0;i<5;i++){await view.open(i);ok(visible(document.getElementById('instructor-apartado-'+i)));ok(host.children[1].children.filter(visible).length===1);}
ok(mounts===5);await view.open(0);ok(mounts===5);view.destroy();ok(destroyed===5);ok(!host.children.length);ok(visible(agenda));
console.log('PASS '+check+' verificaciones de selección, exclusividad, estado independiente, montaje diferido y limpieza.');
let observers=[];
globalThis.MutationObserver=class {constructor(cb){this.cb=cb;observers.push(this);}observe(){}};
const signal=()=>{for(const o of observers)o.cb()};
const {setupPartnerTabs,setupAdminTabs}=await import('../aula-real/portal-tabs.mjs');
const mk=(tag,id,text)=>new E(tag,id,text);
const card=(title,id='')=>{const e=mk('div',id);e.append(mk('h3','',title));return e};
function click(key){const b=flatten(main).find(n=>n.dataset.dkTab===key);ok(b);b.events.click();ok(b.getAttribute('aria-pressed')==='true')}
main=new E('main');agenda=mk('section','agendaDia');const curso=mk('div','curso'),sedes=mk('div','sedes'),panel=mk('div','panel');
main.append(agenda,curso,sedes,panel);panel.hidden=true;
const ficha=card('Mi ficha de asociado'),numeros=mk('h2','','Mis números'),grid=mk('div','','Números'),referidos=card('Registrar un referido (preinscripción)'),lista=card('Mis referidos'),comisiones=card('Mis comisiones'),liq=card('Mis liquidaciones'),pagos=card('Confirmación de pagos de referidos'),publicidad=card('Mi publicidad'),credencial=card('Mi credencial');
panel.append(ficha,numeros,grid,referidos,lista,comisiones,liq,pagos,publicidad,credencial);
setupPartnerTabs();ok(!flatten(main).some(n=>n.className==='dk-portal-tabs'));panel.hidden=false;signal();
for(const [key,expected] of [['inicio',numeros],['referidos',lista],['pagos',pagos],['comisiones',liq],['publicidad',curso],['perfil',credencial]]){click(key);ok(visible(expected));}
click('pagos');ok(!visible(ficha)&&!visible(curso)&&!visible(comisiones));panel.hidden=true;signal();ok(visible(curso));ok(!flatten(main).some(n=>n.className==='dk-portal-tabs'));
observers=[];main=new E('main');const admin=mk('div','panel');main.append(admin);admin.hidden=true;
const ag=mk('section','agendaDia'),dashboard=mk('section','dgVista'),al=mk('h2','dgAlumnos','Control de alumnos'),ins=mk('h2','dgInscripciones','Inscripciones'),pr=mk('h2','','Progreso académico'),soc=mk('h2','dgSocios','DRAKON Partners'),deny=mk('div','avisoPartnersNoDG'),partner=mk('div','seccionPartners');
const cards=['Indicadores de dirección','Asociados','Preinscripciones','Pagos de alumnos','Comisiones','Periodos de liquidación','Control contable de la escuela','Campañas de publicidad','Auditoría de Partners'].map(t=>card(t));
partner.append(...cards);admin.append(ag,dashboard,al,card('Alumnos registrados'),ins,card('Listado'),pr,card('Avance'),soc,deny,partner);deny.hidden=true;
setupAdminTabs();ok(!flatten(main).some(n=>n.className==='dk-portal-tabs'));admin.hidden=false;signal();
for(const [key,expected] of [['inicio',dashboard],['alumnos',al],['inscripciones',ins],['academico',pr],['asociados',cards[1]],['pagos',cards[3]],['finanzas',cards[4]],['publicidad',cards[8]]]){click(key);ok(visible(expected));}
click('pagos');ok(!visible(cards[8])&&!visible(al));partner.hidden=true;ok(!visible(cards[3]));admin.hidden=true;signal();ok(!flatten(main).some(n=>n.className==='dk-portal-tabs'));
console.log('PASS '+check+' verificaciones totales: incluye las pestañas de Asociados y Administración y sus puertas de acceso.');
