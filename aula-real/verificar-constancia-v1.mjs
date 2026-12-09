import {config} from './config.mjs';
const estado=document.getElementById('estado');
const detalle=document.getElementById('detalle');
const codigo=new URLSearchParams(location.search).get('codigo')??'';
async function verificar() {
  if(!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(codigo)){
    estado.textContent='Abre el enlace del QR que aparece en tu constancia.';
    return;
  }
  const response=await fetch(config.url+'/rest/v1/rpc/aula_verificar_constancia',{
    method:'POST',
    headers:{apikey:config.publishableKey,'Content-Type':'application/json'},
    body:JSON.stringify({p_codigo:codigo})
  });
  if(!response.ok) throw new Error('Verificación no disponible en este momento.');
  const registro=await response.json();
  if(!registro){estado.textContent='Folio no encontrado.';return;}
  estado.textContent=registro.prueba?'Registro de prueba, sin validez.':registro.vigente?'Constancia vigente de Grupo Drakon Shop Barber S.A.S.':'La constancia ya no está vigente.';
  for(const [etiqueta,valor] of [['Folio',registro.folio],['Fecha de emisión',registro.fecha]]){
    const dt=document.createElement('dt');
    const dd=document.createElement('dd');
    dt.textContent=etiqueta;
    dd.textContent=valor;
    detalle.append(dt,dd);
  }
}
verificar().catch(error=>{estado.textContent=error.message;});
