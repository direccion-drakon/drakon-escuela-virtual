const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const src=fs.readFileSync(__dirname+'/../ficha-inscripcion.mjs','utf8').replace(/^import .*;$/m,'const config={url:"https://mock.invalid",publishableKey:"fake"};');
function fixture(mode='invite',query=''){
  function el(){return {hidden:true,disabled:false,textContent:'',value:'',checked:false,children:[],append(...x){this.children.push(...x)},replaceChildren(...x){this.children=x},querySelector(){return this.button||(this.button=el())},querySelectorAll(){return []},click(){},reset(){},scrollIntoView(){}}}
  const nodes={},get=id=>nodes[id]||(nodes[id]=el());
  const form=get('ficha');form.elements=Object.fromEntries(['nombre','correo','edad','nacimiento'].map(x=>[x,el()]));
  const pass=get('contrasena');pass.elements={clave:el(),confirmar:el()};
  let state={estado:'invitada',nombre:'Persona ficticia',correo:'demo@example.invalid',password:false,prueba:true,version_textos:'PRUEBA-NO-LEGAL',documentos:{}},docs=[],calls=[];
  if(mode==='tutor'){state.estado='revision_tutor';state.password=true}
  if(mode==='real'){state.prueba=false;state.password=true;state.textos=null}
  if(mode==='completa'){state.estado='completa';state.password=true;state.matricula='DRK-TEST'}
  const api={auth:{getUser:async()=>({data:{user:mode==='guest'?null:{id:'fake'}},error:null}),updateUser:async()=>{calls.push('updateUser');if(mode==='fail')return {error:Error('Error de autenticación simulado')};state.password=true;return {error:null}},getSession:async()=>({data:{session:{access_token:'fake'}}}),signOut:async()=>({})},rpc:async(n,p)=>{calls.push(n);if(n==='drakon_ingreso_estado')return {data:{...state},error:null};if(n==='drakon_ingreso_documento')return state.password?{data:p.p_tipo,error:null}:{error:Error('Completa primero tu acceso')};if(n==='drakon_ingreso_guardar'){if(docs.length!==3||!state.password)return {error:Error('Faltan requisitos')};state.estado='completa';state.matricula='DRK-TEST';return {data:{estado:'completa'}}}if(n==='aula_contexto')return {data:{rol:'alumno'}};throw Error(n)},storage:{from:()=>({upload:async p=>{docs.push(p);return {error:null}}})}};
  const ctx={document:{getElementById:get,createElement(type){let x=el();if(type==='canvas'){x.getContext=()=>({fillRect(){},fillText(){}});x.toBlob=cb=>cb(new Blob(['fake'],{type:'image/png'}))}return x}},window:{supabase:{createClient:()=>api}},location:{search:query},URLSearchParams,URL,Blob,fetch:async()=>({ok:true,blob:async()=>new Blob(['%PDF-1.4 fake'],{type:'application/pdf'})}),setTimeout,clearTimeout,Date,console};
  const ready=vm.runInNewContext('(async()=>{'+src+'})()',ctx);
  return {nodes,get,pass,ready,calls,docs,check:()=>({password:!get('contrasena').hidden,ficha:!get('ficha').hidden,aula:!get('aula').hidden,pdf:!get('descargarPdf').hidden,status:get('estado').textContent}),save:async(a,b)=>{pass.elements.clave.value=a;pass.elements.confirmar.value=b;await pass.onsubmit({preventDefault(){},currentTarget:pass})}}
}
(async()=>{let testCount=0;
 let f=fixture('guest');await f.ready;assert.equal(f.check().ficha,false);assert.equal(f.check().aula,false);testCount++;
 f=fixture();await f.ready;assert.equal(f.check().password,true);assert.equal(f.check().ficha,false);assert.equal(f.check().aula,false);testCount++;
 await f.save('Ficticia123456','Distinta12345');assert.match(f.check().status,/no coinciden/);assert.equal(f.calls.includes('updateUser'),false);assert.equal(f.check().ficha,false);testCount++;
 await f.save('Ficticia123456','Ficticia123456');assert.equal(f.check().password,false);assert.equal(f.check().ficha,true);assert.equal(f.check().aula,false);testCount++;
 await f.get('pruebaAuto').onclick();assert.match(f.check().status,/Prueba completada/);assert.match(f.check().status,/PDF comprobado/);assert.equal(f.check().aula,true);assert.equal(f.check().pdf,true);assert.equal(f.docs.length,3);testCount++;
 f=fixture('fail');await f.ready;await f.save('Ficticia123456','Ficticia123456');assert.match(f.check().status,/Error de autenticación/);assert.equal(f.check().ficha,false);assert.equal(f.check().aula,false);testCount++;
 f=fixture('tutor');await f.ready;assert.match(f.check().status,/Dirección General debe comprobar/);assert.equal(f.check().aula,false);testCount++;
 f=fixture('real');await f.ready;assert.match(f.check().status,/textos institucionales/);assert.equal(f.check().ficha,false);assert.equal(f.check().aula,false);testCount++;
 f=fixture('completa');await f.ready;assert.equal(f.check().aula,true);assert.equal(f.check().pdf,true);testCount++;
 f=fixture('invite','?prueba=1');await f.ready;assert.equal(f.check().password,true);assert.equal(f.calls.includes('drakon_ingreso_guardar'),false);assert.equal(f.check().aula,false);testCount++;
 console.log(testCount+' escenarios de lógica pasaron con DOM y backend simulados; no se escribió ningún dato real.');
})().catch(e=>{console.error(e);process.exit(1)});
