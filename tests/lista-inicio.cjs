const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
const browser=await chromium.launch({args:['--no-sandbox']});
try{
const p=await browser.newPage({viewport:{width:393,height:852},isMobile:true,hasTouch:true});
p.setDefaultTimeout(2500);
p.on('pageerror',e=>console.log(e.message));
await p.setContent('<meta name="viewport" content="width=device-width,initial-scale=1"><body style="background:#f8f6ef"><div id="host"></div>');
await p.addScriptTag({path:require('path').join(__dirname,'../agenda-diaria.js')});
await p.evaluate(async()=>{
 const cl={grupo:'Barbería · Grupo A',sede:'Buenavista',inicio:'2026-12-22T16:00:00Z',fin:'2026-12-22T19:00:00Z',estado:'En horario'};
 window.info={perfil:'instructor',fecha:'2026-12-22',clases:[cl,{...cl,estado:'Cancelada'}]};
 const list=['Ana López','Daniel Pérez','Luis Torres','Rosa Díaz','Sara Pérez'].map((nombre,i)=>({id:'a'+i,nombre,disponible:i!==4,asistencia:i===3?'Retardo':null}));
 const api={auth:{getUser:async()=>({data:{user:{id:'1'}}}),onAuthStateChange:fn=>{window.authFn=fn}},rpc:async(n,d)=>{
 if(n==='drakon_agenda_diaria')return {data:info};
 if(n!=='aula_lista_inicio'||d.p_sesion!==1)throw Error();
 if(window.fail)return {error:true};
 window.last=d;
 return {data:list.map(x=>({...x,asistencia:d.p_marcas[x.id]||x.asistencia}))}
 }};
 window.ag=DrakonAgenda.mount(api,document.querySelector('#host'));await ag.refresh();
});
const tap=t=>p.getByText(t,{exact:true}).first().tap();
assert.equal(await p.locator('summary').count(),1);
await tap('Pasar lista');await p.locator('select').selectOption('1');
assert.equal(await p.locator('.persona').count(),5);
await tap('Falta');await tap('Marcar pendientes como presentes');
assert.equal(await p.locator('[aria-pressed=true]').count(),3);
await p.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
assert.equal(await p.locator('[aria-pressed=true]').count(),3);

for(let width of [320,360,393,768]){
 await p.setViewportSize({width,height:800});
 assert(await p.locator('.clase').first().evaluate(e=>e.scrollWidth<=e.clientWidth));
}
await p.evaluate(()=>window.fail=true);await tap('Guardar asistencia');
assert.equal(await p.locator('[aria-pressed=true]').count(),3);
await p.evaluate(()=>window.fail=false);await tap('Guardar asistencia');
assert.deepEqual(await p.evaluate(()=>last.p_marcas),{a0:'Falta',a1:'Presente',a2:'Presente'});
assert.equal(await p.locator('.opciones').count(),0);
for(let role of ['alumno','asociado','direccion_general']){
 await p.evaluate(async r=>{info.perfil=r;await ag.refresh()},role);
 assert.equal(await p.locator('summary').count(),0);
}
await p.evaluate(()=>authFn('SIGNED_OUT'));assert(await p.locator('#host').isHidden());
console.log('OK móvil, permisos UI, cancelación, restricciones, pendientes, error y guardado');
}finally{await browser.close()}
})()
