// DRAKON: navigation only. Never change application's hidden attributes,
// mount/unmount controllers, authentication, permissions or persisted data.
let serial=0;
const HIDDEN='data-dk-tab-hidden';
const isElement=node=>node instanceof Element;
export function mountPortalTabs(anchor, definitions, {initial, label='Apartados del portal', onSelect, links=[]}={}) {
 if(!anchor?.parentNode) return null;
 const tabs=definitions.map(d=>({...d,nodes:[...new Set((d.nodes||[]).filter(isElement))]})).filter(d=>d.nodes.length);
 if(!tabs.length)return null;
 const id='dk-portal-'+ ++serial;
 const nav=document.createElement('nav');
 nav.className='dk-portal-tabs';nav.setAttribute('aria-label',label);
 const track=document.createElement('div');track.className='dk-portal-tab-track';nav.append(track);
 const all=[...new Set(tabs.flatMap(d=>d.nodes))];
 const original=new Map(all.map(n=>[n,{hidden:n.hasAttribute(HIDDEN),id:n.id}]));
 const ids=new Map(all.map((n,i)=>{if(!n.id)n.id=id+'-panel-'+i;return[n,n.id]}));
 let active=null,destroyed=false;
 const buttons=tabs.map(d=>{
  const button=document.createElement('button');button.type='button';button.className='dk-portal-tab';
  button.textContent=d.label;button.dataset.dkTab=d.key;
  button.setAttribute('aria-pressed','false');
  button.setAttribute('aria-controls',d.nodes.map(n=>ids.get(n)).join(' '));
  button.addEventListener('click',()=>select(d.key));
  track.append(button);return button;
 });
 for(const link of links){const a=document.createElement('a');a.className='dk-portal-tab dk-portal-link';a.href=link.href;a.textContent=link.label;track.append(a);}
 function select(key,{notify=true,focus=false}={}){
  if(destroyed)return false;
  const index=tabs.findIndex(d=>d.key===key);if(index<0)return false;
  const d=tabs[index];const previous=active;active=key;
  for(const n of all)n.toggleAttribute(HIDDEN,!d.nodes.includes(n));
  buttons.forEach((b,i)=>{b.setAttribute('aria-pressed',String(i===index));b.classList.toggle('dk-active',i===index);});
  // Keep the active tab visible in the mobile scroll track, including programmatic jumps.
  if(track.scrollWidth>track.clientWidth&&buttons[index].getBoundingClientRect){
   const viewport=track.getBoundingClientRect(),button=buttons[index].getBoundingClientRect();
   if(button.left<viewport.left)track.scrollLeft+=button.left-viewport.left;
   else if(button.right>viewport.right)track.scrollLeft+=button.right-viewport.right;
  }
  if(focus)buttons[index].focus({preventScroll:true});
  if(notify&&previous!==key)onSelect?.(key);
  return true;
 }
 track.addEventListener('keydown',event=>{
  const index=buttons.indexOf(document.activeElement);
  if(index<0)return;
  const next=event.key==='ArrowRight'?(index+1)%buttons.length:event.key==='ArrowLeft'?(index+buttons.length-1)%buttons.length:event.key==='Home'?0:event.key==='End'?buttons.length-1:-1;
  if(next<0)return;event.preventDefault();select(tabs[next].key,{focus:true});buttons[next].scrollIntoView({block:'nearest',inline:'nearest'});
 });
 function openHash(){
  let name;try{name=decodeURIComponent(location.hash.slice(1));}catch{return false;}
  if(!name)return false;
  const target=document.getElementById(name);if(!target)return false;
  const d=tabs.filter(t=>t.nodes.some(n=>n===target||n.contains(target))).sort((a,b)=> {
   // Prefer the deepest matching content (e.g. Pagos inside Partners).
   const depth=x=>Math.max(...x.nodes.filter(n=>n===target||n.contains(target)).map(n=>{let i=0;while(n.parentElement){i++;n=n.parentElement}return i;}));
   return depth(b)-depth(a);
  })[0];
  if(!d)return false;
  select(d.key);requestAnimationFrame(()=>target.scrollIntoView({block:'start'}));return true;
 }
 const onHash=()=>openHash();window.addEventListener('hashchange',onHash);
 const onLink=e=>{const a=e.composedPath().find(n=>n instanceof HTMLAnchorElement);if(!a)return;const url=new URL(a.href,location.href);if(url.pathname===location.pathname&&url.hash&&url.hash===location.hash)openHash();};
 document.addEventListener('click',onLink);
 anchor.parentNode.insertBefore(nav,anchor);
 select(initial||tabs[0].key,{notify:false});openHash();
 return {select,openHash,get active(){return active;},destroy(){if(destroyed)return;destroyed=true;window.removeEventListener('hashchange',onHash);document.removeEventListener('click',onLink);for(const [n,old] of original){n.toggleAttribute(HIDDEN,old.hidden);if(!old.id&&n.id===ids.get(n))n.removeAttribute('id');}nav.remove();}};
}
const d=(key,label,...nodes)=>({key,label,nodes:nodes.flat()});
const h=(element)=>element?.matches('h2,h3')?element.textContent.trim():element?.querySelector('h2,h3')?.textContent.trim();
const get=(id)=>document.getElementById(id);
// Static pages: explicitly wait for their existing authorization gate, and
// tear down presentation on logout. Existing hidden state always wins.
function watchPanel(panel, start){
 if(!panel)return;let controller=null;
 const update=()=>{if(panel.hidden){controller?.destroy();controller=null;}else if(!controller)controller=start();};
 const observer=new MutationObserver(update);observer.observe(panel,{attributes:true,attributeFilter:['hidden']});update();
}
export function setupPartnerTabs(){
 const panel=get('panel');watchPanel(panel,()=>{
  const children=[...panel.children];const byHeading=title=>children.find(n=>h(n)===title);
  const numbers=byHeading('Mis números');
  return mountPortalTabs(get('agendaDia')||panel,[
   d('inicio','Inicio',get('agendaDia'),numbers,numbers?.nextElementSibling),
   d('referidos','Referidos',byHeading('Registrar un referido (preinscripción)'),byHeading('Mis referidos')),
   d('pagos','Pagos',byHeading('Confirmación de pagos de referidos')),
   d('comisiones','Comisiones',byHeading('Mis comisiones'),byHeading('Mis liquidaciones')),
   d('publicidad','Publicidad',byHeading('Mi publicidad'),get('curso'),get('sedes')),
   d('perfil','Mi perfil',byHeading('Mi ficha de asociado'),byHeading('Mi credencial'))
  ],{label:'Apartados del asociado'});
 });
}
export function setupAdminTabs(){
 const panel=get('panel');watchPanel(panel,()=>{
  const kids=[...panel.children];const heading=title=>kids.find(n=>h(n)===title);
  const alumnos=get('dgAlumnos'),inscripciones=get('dgInscripciones'),progreso=kids.find(n=>n.matches('h2')&&h(n)?.startsWith('Progreso académico')),socios=get('dgSocios'),partners=get('seccionPartners');
  if(!alumnos||!inscripciones||!progreso||!socios||!partners)return null;
  const range=(a,b)=>kids.slice(kids.indexOf(a),kids.indexOf(b));
  const cards=[...partners.children],card=title=>cards.find(n=>h(n)===title);
  const shared=[socios,get('avisoPartnersNoDG'),partners];
  return mountPortalTabs(panel.firstElementChild,[
   d('inicio','Inicio',kids.slice(0,kids.indexOf(alumnos))),
   d('alumnos','Alumnos',range(alumnos,inscripciones)),
   d('inscripciones','Inscripciones',range(inscripciones,progreso)),
   d('academico','Avance académico',range(progreso,socios)),
   d('asociados','Asociados',shared,kids.slice(kids.indexOf(socios)+1,kids.indexOf(partners)).filter(n=>n!==get('avisoPartnersNoDG')),card('Indicadores de dirección'),card('Asociados'),card('Preinscripciones')),
   d('pagos','Pagos',shared,card('Pagos de alumnos')),
   d('finanzas','Finanzas',shared,card('Comisiones'),card('Periodos de liquidación'),card('Control contable de la escuela')),
   d('publicidad','Publicidad y auditoría',shared,card('Campañas de publicidad'),card('Auditoría de Partners'))
  ],{label:'Áreas de Dirección General'});
 });
}
export function accountTabs(role,{hasFicha=false}={}){
 const agenda=get('agendaDia'),personal=get('personal'),tracking=get('seguimiento');
 const nodes=key=>[...document.querySelectorAll('[data-dk-account-group="'+key+'"]')];
 const group=(key,label,...extra)=>d(key,label,...extra,nodes(key));
 const student=role==='alumno';
 const items=student?[
  group('inicio','Inicio',agenda,tracking),group('modulos','Módulos',tracking),
  group('materiales','Materiales',tracking),group('evaluaciones','Evaluaciones',tracking),
  group('calificaciones','Calificaciones',tracking),group('trabajos','Trabajos',tracking),
  group('indicaciones','Indicaciones',tracking),group('constancias','Constancias',tracking)
 ]:[
  group('inicio','Inicio',agenda,personal),group('personal','Personal',personal),
  group('modulos','Lecciones',tracking),group('materiales','Materiales',tracking),
  group('evaluaciones','Evaluaciones',tracking),group('avance','Avance',tracking),
  group('diario','Registro diario',tracking),group('indicaciones','Indicaciones',tracking),
  group('constancias','Constancias',tracking)
 ];
 return mountPortalTabs(agenda,items,{label:student?'Apartados del alumno':'Apartados de Dirección General',links:student?(hasFicha?[{label:'Mi ficha',href:'ficha-inscripcion.html'}]:[]):[{label:'Administración',href:'administracion.html'}]});
}
// No initializer opens private content before its existing gate.
const page=document.documentElement.dataset.dkPortal;
if(page==='asociado')setupPartnerTabs();
if(page==='administracion')setupAdminTabs();
if(page==='aula-legacy'){
 const panel=get('aula');
 watchPanel(panel,()=>mountPortalTabs(panel.firstElementChild,[
  d('modulos','Módulos',get('navModulos'),get('modulos'),get('panelEvaluacion')),
  d('avance','Mi progreso',get('resumenProgreso'))
 ],{label:'Aula virtual'}));
}
