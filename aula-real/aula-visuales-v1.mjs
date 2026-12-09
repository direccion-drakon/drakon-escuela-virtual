const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// SVGs are rendered only as images. Allow geometry/text, never active content or network references.
export function safeDiagram(source){
 if(typeof source!=='string'||source.length>30000)return null;
 const doc=new DOMParser().parseFromString(source,'image/svg+xml'),svg=doc.documentElement;
 if(svg.localName!=='svg'||doc.querySelector('parsererror'))return null;
 const tags=new Set(['svg','path','ellipse','rect','g','circle','text','line','polyline','polygon']),attrs=new Set(['xmlns','viewBox','d','x','y','x1','y1','x2','y2','cx','cy','r','rx','ry','width','height','fill','fill-opacity','stroke','stroke-width','stroke-dasharray','text-anchor','points','transform','font-family','font-size','role','aria-label']);
 for(const el of [...svg.querySelectorAll('*')]){if(!tags.has(el.localName)){el.remove();continue}for(const a of [...el.attributes])if(!attrs.has(a.name)||/url\s*\(|javascript:|https?:|data:/i.test(a.value))el.removeAttribute(a.name);if(el.localName==='text'){el.setAttribute('font-family','system-ui,sans-serif');el.setAttribute('font-size','20')}}
 for(const a of [...svg.attributes])if(!attrs.has(a.name))svg.removeAttribute(a.name);
 return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(svg));
}
export function renderVisualReview(host,payload){
 host.replaceChildren();if(payload?.schema!==1||!Array.isArray(payload.resources))return;
 const section=document.createElement('section'),heading=document.createElement('h3');heading.textContent='Apoyos de esta lección para revisar';section.append(heading);
 const intro=document.createElement('p');intro.textContent='Disponibles para instructor y Dirección General. Conservan las condiciones de cada actividad.';section.append(intro);
 for(const r of payload.resources.slice(0,8)){
  const box=document.createElement('details'),title=document.createElement('summary');title.textContent=String(r.id||'Recurso')+' · '+String(r.title||'');box.append(title);
  const scope=document.createElement('p');scope.textContent=r.scope||'';box.append(scope);
  for(const c of (r.cards||[]).slice(0,32)){
   const article=document.createElement('article'),h=document.createElement('h4'),text=document.createElement('p');h.textContent=c.heading||'';text.textContent=c.text||'';article.style.cssText='background:#fff;color:#172633;border:2px solid #b79550;border-radius:10px;padding:18px;margin:16px 0;font-size:18px;line-height:1.65';article.append(h);
   const url=safeDiagram(c.diagram);if(url){const img=document.createElement('img');img.src=url;img.alt=c.heading||'Diagrama de apoyo';img.style.cssText='display:block;width:100%;max-width:420px;height:auto;margin:12px auto';article.append(img)}article.append(text);box.append(article);
  }
  if(Array.isArray(r.notes)){const list=document.createElement('ul');for(const [a,b] of r.notes.slice(0,20)){const li=document.createElement('li');li.textContent=a+': '+b;list.append(li)}box.append(list)}
  const limit=document.createElement('p');limit.textContent=r.limit||'';box.append(limit);section.append(box);
 }
 host.append(section);
}
