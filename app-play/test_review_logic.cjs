// End-to-end state-transition tests using a local DOM double; browser test is separate.
const assert=require("node:assert/strict"), fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const source=fs.readFileSync(path.join(__dirname,"../src/pruebas-app/revisor.js"),"utf8");
assert(!/(fetch\(|XMLHttpRequest|WebSocket|sendBeacon|document\.cookie|https?:\/\/|service_role)/i.test(source));
class Node {
  constructor(tag){this.tag=tag;this.children=[];this._text="";this.dataset={};this.listeners={};this.attrs={};this.value="";this.checked=false;this.hidden=false;this.disabled=false;}
  set textContent(v){this._text=String(v);this.children=[]}
  get textContent(){return this._text+this.children.map(x=>x.textContent).join(" ")}
  append(...n){this.children.push(...n)}
  replaceChildren(...n){this.children=n;this._text=""}
  setAttribute(k,v){this.attrs[k]=String(v)}
  addEventListener(k,v){this.listeners[k]=v}
  click(){if(!this.disabled)this.listeners.click?.({currentTarget:this})}
  event(name){this.listeners[name]?.({currentTarget:this})}
  descendants(){return [this,...this.children.flatMap(n=>n.descendants())]}
}
let cache={};let root,docNodes,buttons,find;
function start(){
  root=new Node("root");
  const panel=Object.assign(new Node("div"),{id:"review-panel"});
  const status=Object.assign(new Node("p"),{id:"review-status"});
  const storage=Object.assign(new Node("p"),{id:"review-storage"});
  const reset=Object.assign(new Node("button"),{id:"review-reset"});
  buttons=["alumno","instructor","direccion","asociado"].map(role=>Object.assign(new Node("button"),{dataset:{reviewRole:role}}));
  root.append(panel,status,storage,reset,...buttons);
  find=id=>root.descendants().find(n=>n.id===id);
  const doc={
    getElementById:find,
    createElement:t=>new Node(t),
    querySelectorAll:s=>s==="[data-review-role]"?buttons:[],
    querySelector:s=>s==='input[name="review-answer"]:checked'?root.descendants().find(n=>n.name==="review-answer"&&n.checked):null,
  };
  const localStorage={getItem:k=>cache[k]||null,setItem:(k,v)=>cache[k]=v,removeItem:k=>delete cache[k]};
  vm.runInNewContext(source,{document:doc,localStorage,window:{confirm:()=>true},JSON,Object,Array,String});
}
const role=r=>buttons.find(x=>x.dataset.reviewRole===r).click();
const get=id=>{const e=find("review-"+id);assert(e,"missing "+id);return e};
const click=id=>get(id).click();
const text=()=>get("panel").textContent;
const choose=v=>{const n=root.descendants().find(n=>n.name==="review-answer"&&n.value===v);assert(n);root.descendants().filter(n=>n.name==="review-answer").forEach(n=>n.checked=false);n.checked=true}
start();
assert(get("enroll").disabled&&get("theory").disabled);
role("asociado");assert(get("report-pay").disabled);click("refer");assert(get("refer").disabled);
role("direccion");assert(get("confirm-pay").disabled);click("approve");
role("alumno");get("student-site").value="Tepalcatepec";get("student-site").event("change");get("student-turn").value="Vespertino";get("student-turn").event("change");
click("enroll");assert(get("student-site").disabled);choose("incorrect");click("theory");assert.match(get("status").textContent,/incorrecta/);
choose("correct");click("theory");assert.match(text(),/Módulo 2 bloqueado/);click("evidence");
role("instructor");assert(get("practical").disabled);click("attendance");click("practical");assert.match(get("status").textContent,/aún no está aprobada/);
for(let i=0;i<3;i++)get("criterion-"+i).checked=true;
click("practical");assert.match(get("status").textContent,/desbloqueado/);
role("alumno");assert.match(text(),/Módulo 2 desbloqueado/);
role("asociado");click("report-pay");role("direccion");click("confirm-pay");click("issue-doc");click("add-content");click("settle");
role("asociado");assert.match(text(),/Liquidada.*\$200/);start();assert.match(text(),/Liquidada.*\$200/);click("reset");assert(!cache["drakon-review-sandbox-v2"]);
role("direccion");assert(get("approve").disabled);role("asociado");click("refer");role("direccion");click("reject");assert(get("approve").disabled);role("alumno");assert(get("enroll").disabled);
console.log("PASS: four profiles, approvals/rejections, enrollment, theory, evidence, attendance, checklist gating, unlock, payment/commission settlement, persistence/reset and no network API (DOM double).");
click("reset");role("direccion");click("toggle");role("alumno");assert.match(text(),/Acceso suspendido/);role("direccion");click("toggle");role("alumno");assert.match(text(),/Expediente/);
role("instructor");get("group").value="Vespertino";get("group").event("change");assert.match(text(),/Sin alumnos/);get("group").value="Matutino";get("group").event("change");assert.match(text(),/Expediente/);
role("asociado");get("bank").value="Banco DEMO B · CLABE ficticia B";get("bank").event("change");start();assert.match(get("bank").value,/DEMO B/);click("reset");role("asociado");assert.match(get("bank").value,/DEMO A/);console.log("PASS groups, file, account suspension/reactivation, bank selection, reset");
