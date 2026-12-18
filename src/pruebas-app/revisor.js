/* DRAKON — isolated demonstration, synthetic records only.
 * No API client, external URL, credentials, uploads, or real school writes. */
(() => {
  "use strict";
  const KEY = "drakon-review-sandbox-v2";
  const ROLES = ["alumno", "instructor", "direccion", "asociado"];
  const SEDES = ["Apatzingán","Buenavista","Tepalcatepec"];
  const TURNOS = ["Matutino","Vespertino"];
  const MODULES = [
    "Bases, herramientas e higiene", "Recepción, diagnóstico y preparación",
    "Fundamentos del corte", "Cortes clásicos", "Degradados / fades",
    "Navaja, afeitado y barba", "Cortes actuales, texturizado y estilo",
    "Práctica integradora, cliente y emprendimiento + EC1136"
  ];
  const seed = () => ({role:"alumno",paused:false,otherGroup:false,bankB:false, sede:SEDES[0], turno:TURNOS[0], referred:false, approved:false,
    enrolled:false, theory:false, evidence:false, attendance:false, practical:false,
    paid:false, paymentReported:false, settled:false, preregRejected:false,
    module:1, contentAdded:false, sampleDoc:false, noteRead:false, version:2});
  const flags = Object.keys(seed()).filter(k => typeof seed()[k] === "boolean");
  let state=seed(), storage=true;
  try {
    const old=JSON.parse(localStorage.getItem(KEY)||"null");
    if(old && old.version===2){
      for(const k of flags) state[k]=old[k]===true;
      if(ROLES.includes(old.role)) state.role=old.role;
      if(SEDES.includes(old.sede)) state.sede=old.sede;
      if(TURNOS.includes(old.turno)) state.turno=old.turno;
      if(old.module===2 && state.theory && state.practical) state.module=2;
      // Do not accept inconsistent fabricated transitions from storage.
      if(!state.referred || state.preregRejected){state.approved=false;}
      if(!state.approved){state.enrolled=false;}
      if(!state.enrolled){for(const k of ["theory","evidence","attendance","practical","paid","paymentReported","settled","sampleDoc"]) state[k]=false;state.module=1;}
      if(!state.theory||!state.evidence||!state.attendance){state.practical=false;state.module=1;}
      if(!state.paymentReported)state.paid=false;
      if(!state.paid)state.settled=false;
    }
  } catch {storage=false;}
  const $=id=>document.getElementById(id);
  const panel=$("review-panel"), status=$("review-status");
  if(!panel||!status)return;
  function make(tag,text,cls){
    const e=document.createElement(tag);
    if(text!==undefined)e.textContent=text;
    if(cls)e.className=cls;
    return e;
  }
  function save(){
    if(storage)try{localStorage.setItem(KEY,JSON.stringify(state));}catch{storage=false;}
    $("review-storage").textContent=storage?"Los cambios de este recorrido se conservan solamente en este dispositivo.":"El navegador no admite almacenamiento local: los cambios durarán hasta cerrar o recargar esta pantalla.";
  }
  function message(text){status.textContent=text;status.hidden=false;}
  function transition(action, text){
    if(!action())return;
    save();render();message(text);
  }
  function card(title,description,children=[]){
    const c=make("section",undefined,"review-card");
    c.append(make("h3",title));
    if(description)c.append(make("p",description));
    c.append(...children);panel.append(c);return c;
  }
  function btn(id,text,action,disabled=false,secondary=false){
    const b=make("button",text,secondary?"secondary":"primary");b.type="button";b.id=id;b.disabled=disabled;
    b.addEventListener("click",action);return b;
  }
  function statGroup(values){
    const g=make("div",undefined,"review-summary");
    for(const [label,value] of values){const c=make("div",label,"review-stat");c.append(make("strong",String(value)));g.append(c);}
    return g;
  }
  function options(id,label,values,current,change,disabled=false){
    const l=make("label",label);const s=make("select");s.id=id;s.disabled=disabled;
    for(const value of values){const o=make("option",value);o.value=value;s.append(o);}
    s.value=current;s.addEventListener("change",()=>change(s.value));l.append(s);return l;
  }
  function action(id,text,guard,fn,result){
    return btn(id,text,()=>transition(()=>{if(!guard())return false;fn();return true;},result),!guard());
  }
  function check(id,text){const l=make("label",undefined,"review-check");const e=make("input");e.type="checkbox";e.id=id;l.append(e,make("span",text));return l;}
  function documentLink(){
    const a=make("a","Descargar PDF ficticio","secondary");a.href="/src/pruebas-app/documento-demo.pdf";a.download="DRAKON-documento-demo.pdf";return a;
  }
  function overview(){
    panel.append(statGroup([["Prerregistro",state.preregRejected?"Rechazado":state.approved?"Aprobado":state.referred?"Pendiente":"Sin iniciar"],
    ["Inscripción",state.enrolled?"Completa":"Pendiente"],["Módulo habilitado",state.module],["Pago simulado",state.paid?"Confirmado":state.paymentReported?"Por revisar":"Pendiente"]]));
  }
  function record(){
    card("Expediente · DEMO-001",state.sede+" · "+state.turno,[statGroup([
      ["Inscripción",state.enrolled?"Completa":"Pendiente"],["Asistencia",state.attendance?"Presente":"Pendiente"],
      ["Teoría",state.theory?"Aprobada":"Pendiente"],["Práctica M1",state.practical?"Aprobada":"Pendiente"],
      ["Avance",state.practical?"1 de 8 módulos":"0 de 8 módulos"]])]);
  }
  function student(){
    if(state.paused){card("Acceso suspendido","Reactiva DEMO-001 en Administración.");return;}
    record();
    card("Mi cuenta · alumno ficticio","ALUMNO DEMO-001 · sin correo, CURP, teléfono ni identidad real. Perfil exclusivamente local.");
    card("Ficha de inscripción de ejemplo",!state.approved?"Inicia como Asociado y envía un prerregistro; después cambia a Administración y apruébalo.":"Prerregistro autorizado. Selecciona sede y turno; el sistema guarda una ficha ficticia.",
      [options("review-student-site","Sede",SEDES,state.sede,v=>{if(SEDES.includes(v)){state.sede=v;save();}},state.enrolled),
       options("review-student-turn","Turno",TURNOS,state.turno,v=>{if(TURNOS.includes(v)){state.turno=v;save();}},state.enrolled),
       action("review-enroll",state.enrolled?"Ficha guardada":"Guardar ficha local",()=>state.approved&&!state.enrolled,()=>state.enrolled=true,"Ficha ficticia guardada.")]);
    const list=make("ul");
    MODULES.forEach((m,i)=>list.append(make("li","Módulo "+(i+1)+" · "+m+" — "+(i===0?"Disponible de ejemplo":i===1&&state.module===2?"Desbloqueado":"Bloqueado"))));
    card("Aula virtual · ocho módulos","El avance depende de la evaluación teórica y práctica de ejemplo. El contenido de este recorrido es una muestra, no el aula real.",[list]);
    const question=make("fieldset");question.append(make("legend","¿Qué debes comprobar antes de utilizar las herramientas?"));
    for(const [value,label] of [["incorrect","Que no haya tiempo para preparar el puesto"],["correct","Organización, limpieza y revisión de herramientas"]]){
      const l=make("label",undefined,"choice");const r=make("input");r.type="radio";r.name="review-answer";r.value=value;r.disabled=!state.enrolled;l.append(r,make("span",label));question.append(l);
    }
    card("Módulo 1 · preparar el área de trabajo","Lee: una estación ordenada y herramientas revisadas son necesarias antes de comenzar la práctica supervisada. Evaluación de ejemplo al terminar el módulo.",
      [question,btn("review-theory",state.theory?"Teoría aprobada":"Calificar evaluación teórica",()=>{
        if(!state.enrolled||state.theory)return;
        const selected=document.querySelector('input[name="review-answer"]:checked');
        if(!selected){message("Selecciona una respuesta.");return;}
        if(selected.value!=="correct"){message("Respuesta incorrecta. Revisa el contenido y vuelve a intentar.");return;}
        transition(()=>{state.theory=true;return true;},"Evaluación teórica aprobada. El instructor aún debe evaluar la práctica.");
      },!state.enrolled||state.theory),
      action("review-evidence",state.evidence?"Evidencia de muestra registrada":"Registrar evidencia ficticia",()=>state.enrolled&&state.theory&&!state.evidence,()=>state.evidence=true,"Evidencia ficticia registrada sin subir archivos.")]);
    card("Progreso académico",state.module===2?"Módulo 2 desbloqueado: recepción, diagnóstico y preparación.":"Módulo 2 bloqueado hasta aprobar la teoría y la evaluación práctica del instructor.",
      [statGroup([["Teoría",state.theory?"Aprobada":"Pendiente"],["Práctica",state.practical?"Aprobada":"Pendiente"],["Asistencia",state.attendance?"Registrada":"Pendiente"]])]);
    card("Expediente y documentos","El PDF de muestra no contiene datos personales ni tiene validez oficial.",[documentLink()]);
  }
  function instructor(){
    const selected=state.otherGroup?TURNOS.find(t=>t!==state.turno):state.turno;
    card("Grupos",state.sede,[options("review-group","Grupo",TURNOS,selected,v=>{
      if(TURNOS.includes(v)){state.otherGroup=v!==state.turno;save();render();}
    })]);
    if(state.otherGroup){card("Grupo "+selected,"Sin alumnos de ejemplo en este turno.");return;}
    record();
    card("Instructor de demostración","Sede: "+state.sede+" · Grupo "+state.turno+". Solo se presenta el expediente ficticio ALUMNO DEMO-001.");
    card("Contenido y asistencia","Consulta la planeación de ejemplo: teoría en casa, preparación del área, práctica con supervisión y evaluación del módulo.",
      [documentLink(),action("review-attendance",state.attendance?"Asistencia registrada":"Registrar asistencia de ejemplo",()=>state.enrolled&&!state.attendance,()=>state.attendance=true,"Asistencia local registrada.")]);
    const checks=["Prepara el área y material","Comprueba higiene y seguridad","Ejecuta la práctica supervisada"];
    const cs=checks.map((x,i)=>check("review-criterion-"+i,x));
    card("Guía de observación y lista de cotejo",state.evidence?"Evidencia ficticia disponible. Marca los criterios que se cumplen; los tres son obligatorios en este ejercicio.":"Completa primero la ficha, teoría y evidencia desde Alumno.",
      [statGroup([["Teoría",state.theory?"Aprobada":"Pendiente"],["Evidencia",state.evidence?"Disponible":"Pendiente"],["Asistencia",state.attendance?"Presente":"Pendiente"]]),...cs,
       btn("review-practical",state.practical?"Práctica aprobada":"Guardar evaluación práctica",()=>{
         if(!state.enrolled||!state.theory||!state.evidence||!state.attendance)return;
         if(!checks.every((_,i)=>$("review-criterion-"+i).checked)){message("La práctica aún no está aprobada. Marca todos los criterios cumplidos.");return;}
         transition(()=>{state.practical=true;state.module=2;return true;},"Práctica aprobada. El módulo 2 se ha desbloqueado para el alumno.");
       },!state.theory||!state.evidence||!state.attendance||state.practical)]);
    card("Recursos del curso","Consulta una muestra de material, instrucciones del instructor y el estado de la evaluación automática.",[documentLink()]);
  }
  function admin(){
    record();
    card("Gestión de usuarios","ALUMNO DEMO-001 · "+(state.paused?"Suspendido":"Activo"),[
      action("review-toggle",state.paused?"Reactivar alumno":"Suspender alumno",()=>true,()=>state.paused=!state.paused,"Acceso de ejemplo actualizado.")]);
    card("Panel de Dirección General","Modo de demostración. Sin vínculos con alumnos reales, sistemas de pago o cuentas administrativas.",[statGroup([["Prerregistros",state.referred&&!state.approved&&!state.preregRejected?1:0],["Alumnos de ejemplo",state.enrolled?1:0],["Módulos aprobados",state.practical?1:0]])]);
    card("Inscripciones y autorizaciones",state.referred?"Referencia: DEMO-001 · "+state.sede+" · "+state.turno+".":"Todavía no hay prerregistros. Registra uno desde Asociado.",
      [action("review-approve",state.approved?"Prerregistro autorizado":"Autorizar prerregistro",()=>state.referred&&!state.approved&&!state.preregRejected,()=>state.approved=true,"Prerregistro ficticio autorizado. Cambia a Alumno para guardar la ficha."),
       action("review-reject",state.preregRejected?"Prerregistro rechazado":"Rechazar prerregistro",()=>state.referred&&!state.approved&&!state.preregRejected,()=>state.preregRejected=true,"Prerregistro ficticio rechazado. Puedes reiniciar el expediente.")]);
    card("Control escolar y contenidos","Consulta avance del expediente ficticio, sin acceso a expedientes reales.",
      [statGroup([["Alumno",state.enrolled?"DEMO-001":"Pendiente"],["Asistencia",state.attendance?"1":"0"],["Evaluación",state.practical?"Aprobada":"Pendiente"]]),
       action("review-add-content",state.contentAdded?"Material ficticio agregado":"Agregar material de muestra",()=>!state.contentAdded,()=>state.contentAdded=true,"Se agregó un recurso de muestra de manera local."), documentLink()]);
    card("Pagos de alumnos y recibos","Cuota de inscripción ficticia: $400 MXN. No hay cobro, transferencia bancaria ni consumo de dinero.",
      [action("review-confirm-pay",state.paid?"Pago confirmado (simulado)":"Confirmar pago de ejemplo",()=>state.enrolled&&state.paymentReported&&!state.paid,()=>state.paid=true,"Pago local confirmado; comisión de inscripción ficticia de $200 generada."),
       action("review-issue-doc",state.sampleDoc?"Documento ficticio preparado":"Preparar recibo de muestra",()=>state.paid&&!state.sampleDoc,()=>state.sampleDoc=true,"Documento de ejemplo preparado. No es un comprobante válido."), ...(state.sampleDoc?[documentLink()]:[])]);
    card("Comisiones y liquidaciones","Comisión de inscripción simulada conforme al esquema de DRAKON; no se mueve dinero.",
      [statGroup([["Comisión generada",state.paid?"$200":"$0"],["Pendiente de liquidación",state.paid&&!state.settled?"$200":"$0"]]),
      action("review-settle",state.settled?"Liquidación registrada":"Registrar liquidación ficticia",()=>state.paid&&!state.settled,()=>state.settled=true,"Liquidación de ejemplo registrada sin pago real.")]);
  }
  function partner(){
    const banks=["Banco DEMO A · CLABE ficticia A","Banco DEMO B · CLABE ficticia B"];
    card("Cuenta de liquidación","Titular ASOCIADO DEMO-001. Selecciona una cuenta simulada.",[
      options("review-bank","Cuenta ficticia",banks,banks[Number(state.bankB)],v=>{
        if(banks.includes(v)){state.bankB=v===banks[1];save();render();message("Cuenta de ejemplo actualizada.");}
      })]);
    card("Mi ficha de asociado de demostración","ASOCIADO DEMO-001 · "+state.sede+". Sin datos bancarios reales ni credenciales.",
      [options("review-partner-site","Sede de referencia",SEDES,state.sede,v=>{if(SEDES.includes(v)&&!state.referred){state.sede=v;save();}},state.referred)]);
    card("Registrar referido",state.referred?"Referido ficticio DEMO-001 registrado. Consulta su avance en el resumen.":"Se registrará un referido sintético, sin nombre, teléfono o correo de una persona.",
      [action("review-refer",state.referred?"Referido registrado":"Crear prerregistro ficticio",()=>!state.referred,()=>state.referred=true,"Prerregistro de ejemplo creado. Cambia a Administración para autorizarlo.")]);
    card("Confirmación de pago de referido","Inscripción ficticia de $400 MXN. Envia únicamente una confirmación local; Dirección General confirma el estado en este recorrido.",
      [action("review-report-pay",state.paymentReported?"Confirmación registrada":"Reportar pago ficticio",()=>state.enrolled&&!state.paymentReported,()=>state.paymentReported=true,"Confirmación de ejemplo registrada para Dirección General.")]);
    card("Mis comisiones y liquidaciones","Importes de muestra. No se solicita CLABE ni se ejecuta una transferencia.",
      [statGroup([["Comisión generada",state.paid?"$200":"$0"],["Liquidada",state.settled?"$200":"$0"]]),documentLink()]);
    card("Mi publicidad y credencial","Vista de recursos de ejemplo. El PDF no corresponde a una credencial real.",[documentLink()]);
  }
  const view={alumno:student,instructor,direccion:admin,asociado:partner};
  function render(){
    panel.replaceChildren();
    document.querySelectorAll("[data-review-role]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.reviewRole===state.role)));
    overview();view[state.role]();
  }
  document.querySelectorAll("[data-review-role]").forEach(b=>b.addEventListener("click",()=>{
    if(!ROLES.includes(b.dataset.reviewRole))return;
    state.role=b.dataset.reviewRole;save();render();status.hidden=true;
  }));
  $("review-reset").addEventListener("click",()=>{
    if(!window.confirm("¿Restablecer solo el expediente ficticio de demostración?"))return;
    state=seed();try{localStorage.removeItem(KEY);}catch{storage=false;}
    render();message("Expediente ficticio restablecido. No se ha modificado ningún dato de la escuela.");
  });
  render();
  if(!storage)save();
})();
