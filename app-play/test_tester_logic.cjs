// Unit smoke test for isolated browser logic using a minimal DOM double.
// This is not an Android device/browser rendering test.
const assert=require("node:assert/strict"), fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const original=fs.readFileSync(path.join(__dirname,"../src/pruebas-app/prueba.js"),"utf8");
class Elem {
  constructor(id=""){this.id=id;this.value="";this.hidden=true;this.checked=false;this.dataset={};this.listeners={};this.children=[];this.textContent="";}
  addEventListener(name,handler){this.listeners[name]=handler;}
  event(name,extras={}){this.listeners[name]?.({currentTarget:this,preventDefault(){},...extras});}
  append(node){this.children.push(node);}
  replaceChildren(...nodes){this.children=nodes;}
  remove(){}
  click(){this.event("click");}
  reset(){this.value="";}
}
const nodes=new Map(),get=id=>{if(!nodes.has(id))nodes.set(id,new Elem(id));return nodes.get(id);};
const radios={};
for(const t of ["agenda","leccion","ficha","documentos"]){radios[t]=["ok","fail"].map(value=>Object.assign(new Elem(),{value}));}
let cache={},downloadText=null;
function launch(){
  const doc={getElementById:get,createElement:()=>new Elem(),body:new Elem(),querySelectorAll:s=>radios[s.match(/name="([^"]+)"/)[1]]};
  const localStorage={getItem:key=>cache[key]||null,setItem:(k,v)=>cache[k]=v,removeItem:k=>delete cache[k]};
  vm.runInNewContext(original,{document:doc,localStorage,window:{confirm:()=>true},Date,FormData:class{get(){return get("ejercicio").value}},Blob:class{constructor(parts){downloadText=parts.join("")}},URL:{createObjectURL:()=>"blob:mock",revokeObjectURL(){}},setTimeout:()=>0,encodeURIComponent,Math,JSON,Array,Object});
}
launch();
assert.equal(get("progress-text").textContent,"0 de 4");
get("sede").value="Buenavista";get("rol").value="alumno";get("turno").value="matutino";
get("consultar").click();assert.match(get("agenda-result").children[1].children[0].textContent,/Buenavista/);assert.equal(get("agenda-result").children[1].children.length,1);
get("rol").value="direccion";get("consultar").click();assert.equal(get("agenda-result").children[1].children.length,6);
get("ejercicio").value="a";get("ejercicio").event("submit");assert.match(get("respuesta-result").textContent,/Intenta/);
get("ejercicio").value="b";get("ejercicio").event("submit");assert.match(get("respuesta-result").textContent,/Correcto/);
get("ficha-sede").value="Tepalcatepec";get("ficha-horario").value="Vespertino";get("ficha-form").event("submit");assert.match(get("ficha-result").textContent,/Tepalcatepec/);
get("pdf-file").files=[{name:"demo.pdf",type:"application/pdf",size:2000}];get("pdf-file").event("change");assert.match(get("file-result").textContent,/No se leyó ni envió/);
for(const t of Object.keys(radios)){const r=radios[t][t==="documentos"?1:0];r.checked=true;r.event("change");}
assert.equal(get("progress-text").textContent,"4 de 4");
get("observaciones").value="PDF no abre";get("observaciones").event("input");get("exportar").click();
assert.match(downloadText,/PDF: Incidencia/);assert.match(downloadText,/PDF no abre/);assert.match(get("correo").href,/^mailto:direccion@drakon.com.mx/);
launch();assert.equal(get("progress-text").textContent,"4 de 4");assert.equal(get("observaciones").value,"PDF no abre");
get("reiniciar").click();assert.equal(get("progress-text").textContent,"0 de 4");assert.equal(Object.keys(cache).length,0);
console.log("Lógica JavaScript: filtros demo, ejercicio, ficha local, selección PDF, reporte, recuperación y borrado: OK (DOM simulado).");
