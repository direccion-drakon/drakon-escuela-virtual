import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import {PDFDocument,StandardFonts} from '../vendor/ec1136-pdf/pdf-lib.mjs';
import {generarPortafolio,faltantesPortafolio} from '../aula-real/ec1136-portafolio.mjs';
import {IEC,DIAGNOSTICO} from '../aula-real/ec1136-datos.mjs';
const fecha='2026-12-15T18:00:00Z',huella='a'.repeat(64),trazo='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAALQAAAAtCAIAAACIxtbuAAACXklEQVR4nO2b7XHDIAyGnV6X6CCdpHNmkgySMdIfvvMRhGR9YRvyPtcfydmAJF6EsNPb6/VaAGjxdbYB4LpAHIAF4gAsEAdggTgAC8QBWCAOwAJxABaIA7AcJ46f37/177ARg6ymDmRwOh5xfEK8SmV8gr9NbtZ3K2Wkno+7o5Wp4fFwUriyzZ2wZY7p15Dg4PS+UwzioNFRxmu7bVt8Fww0rYeej3uVLS5odle04pg7LtS7TRYfuJtsqMQRqRho2kghq1TUJIzy69yLpGJfHE1luDeIlJ2lOkq4uxIShqnVrOyII3jKSE8bnBQcE7abMKqrweF8Vh0JHVo6ysrK0Ew8d49PNJrA+Za+0oyuB3K3VYmDViOy4tAEQp5j4apVHELgrDENzkEPfeyKvrcKuYG+Ne3Prdjl6Vw/l/esnwVFNvtR8nzcq7HcwZHtoR4tsYlwPNxrZA69MiK5QemwSaaJCUYmqxTT9NCcVHfGNTWvxWF1211V6G/QG9NsRemxFxxQtShVkvj4/00cDtObc2zNCulbgH5bjWB6zZS4U5tONJGB3mqOckM9sc6Ix7GqDNz96EcRio/0Am73WVGWp+2aI/IMVC8vzTuXoJ+rL5Gycbf/8qv8LLXfeuvkoPmVPcUtjurmUw76cag+BnWE0j7KunHvSpc6PJugh9vy0hkWpZGQOZZYCp1jnY0rboHkzLHiDs24Md3yx7guULqIw8RWqYwe1tHtp+RsK0u3322AE8H/rQCWtMwB5gOZA7BAHIAF4gAsEAdggTgAC8QBWCAOwAJxABaIA7BAHIDlHz6lntji3XEHAAAAAElFTkSuQmCC';
const caso={id:'FICTICIO-001',nombre:'CANDIDATO FICTICIO',evaluador:'EVALUADOR FICTICIO'};
const firm=(rol,acuerdo)=>({rol,nombre:rol.toUpperCase()+' FICTICIO',fecha,huella,trazo,...(acuerdo?{acuerdo}:{})});
const doc=(tipo,contenido,resultado,firmas=[])=>({tipo,id:tipo+'-fixture',version:1,fecha,huella,contenido,resultado,firmas});
const firmado=[firm('candidato'),firm('evaluador')];
const encuesta=n=>Object.fromEntries(Array.from({length:n},(_,i)=>[i+1,'Respuesta ficticia']));
const docs=[
 doc('ficha',{nombre:caso.nombre,curp:'NO ES CURP REAL',renap:'No',derechos:'Sí',acuse:'Sí'},null,[firm('candidato')]),
 doc('diagnostico',Object.fromEntries(DIAGNOSTICO.map((q,i)=>[i+1,q[1][0][0]])),{aciertos:10},firmado),
 doc('ercep1',encuesta(7)),
 doc('plan',{evaluador:caso.evaluador,fecha:'2026-12-15',sede:'SEDE FICTICIA',criterios:'98.76 puntos y un reactivo por criterio'},null,firmado),
 doc('ercep2',encuesta(6)),
 doc('iec',{...Object.fromEntries(IEC.map(([n])=>[n,{valor:'SI',nota:'Observación ficticia'}])),via100:'Campo'},{puntos:100.18,juicio:'COMPETENTE',plan_id:'plan-fixture'},firmado),
 doc('ercep3',encuesta(8)),
 doc('cedula',{fecha:'2026-12-15',mejores:'Prueba',oportunidades:'Prueba',nocubiertos:'Ninguno',recomendaciones:'Prueba',observaciones:'Prueba'},{iec_id:'iec-fixture',puntos:100.18,juicio:'COMPETENTE'},[firm('evaluador'),firm('candidato','NO')]),
 doc('satisfaccion',encuesta(8))
];
const make=async label=>{const p=await PDFDocument.create();const pg=p.addPage([612,792]);pg.drawText(label,{x:40,y:720,font:await p.embedFont(StandardFonts.Helvetica),size:14});return await p.save()};
const plantillas=Object.fromEntries(await Promise.all(['triptico_pdf','caratula2_pdf','caratula3_pdf','contraportada_pdf'].map(async k=>[k,Buffer.from(await make(k)).toString('base64')])));
const anexos=[{id:'id',grupo:'identidad',tipo:'Identificación',ruta:'id.pdf',nota:'Identificación FICTICIA'},{id:'ev',grupo:'complementaria',tipo:'Evidencia',ruta:'ev.pdf',nota:'Evidencia FICTICIA'}];
const descargar=async ruta=>new Blob([await make('ANEXO DE PRUEBA '+ruta)],{type:'application/pdf'});
assert.deepEqual(faltantesPortafolio(docs,anexos),[]);
const sinAcuse=docs.map(d=>d.tipo==='ficha'?{...d,contenido:{...d.contenido,acuse:'No'}}:d);assert(faltantesPortafolio(sinAcuse,anexos).some(s=>s.includes('Acuse')));await assert.rejects(()=>generarPortafolio({caso,docs:sinAcuse,anexos,plantillas,descargar,final:true}),/Acuse/);
const sinRespuesta=docs.map(d=>d.tipo==='cedula'?{...d,firmas:firmado}:d);
assert(faltantesPortafolio(sinRespuesta,anexos).some(s=>s.includes('conformidad')));
await assert.rejects(()=>generarPortafolio({caso,docs:sinRespuesta,anexos,plantillas,descargar,final:true}),/conformidad/);
await assert.rejects(()=>generarPortafolio({caso,docs,anexos:[],plantillas,descargar,final:true}),/Faltan/);
const bytes=await generarPortafolio({caso,docs,anexos,plantillas,descargar,final:true});
const parsed=await PDFDocument.load(bytes);
assert(parsed.getPageCount()>20);
if(process.env.EC1136_TEST_PDF)await writeFile(process.env.EC1136_TEST_PDF,bytes);
console.log('Portafolio completo ficticio: '+parsed.getPageCount()+' páginas; inconformidad registrada sin bloquear cierre; omisiones bloqueadas.');
