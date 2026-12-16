(() => {
  "use strict";
  const key = "drakon-app-test-local-v1";
  const tasks = ["agenda", "leccion", "ficha", "documentos"];
  const labels = {agenda:"Horario",leccion:"Lección",ficha:"Ficha simulada",documentos:"PDF"};
  const $ = id => document.getElementById(id);
  const blank = () => ({verdicts:{}, observations:"", device:"", ficha:null});
  let state = blank(), storageAvailable = true;
  try {
    const previous = JSON.parse(localStorage.getItem(key) || "null");
    if (previous && typeof previous === "object") {
      for (const t of tasks) if (["ok","fail"].includes(previous.verdicts?.[t])) state.verdicts[t] = previous.verdicts[t];
      if (typeof previous.observations === "string") state.observations = previous.observations.slice(0,1000);
      if (typeof previous.device === "string") state.device = previous.device.slice(0,80);
      if (previous.ficha && ["Apatzingán","Buenavista","Tepalcatepec"].includes(previous.ficha.sede) &&
          ["Matutino","Vespertino"].includes(previous.ficha.horario)) state.ficha = previous.ficha;
    }
  } catch (_) { storageAvailable = false; }
  function save() {
    if (storageAvailable) try {localStorage.setItem(key, JSON.stringify(state));} catch (_) {storageAvailable = false;}
    $("save-status").textContent = storageAvailable ? "El avance queda en este dispositivo, no en los sistemas de la escuela." :
      "Este navegador no permite guardar el avance. Descarga tu reporte antes de cerrar.";
  }
  function show(el, text) {el.textContent = text; el.hidden = false;}
  const demo = {
    "Apatzingán": {matutino:"09:00–12:00 · Preparación de estación",vespertino:"16:00–19:00 · Práctica de corte (demo)"},
    "Buenavista": {matutino:"09:30–12:30 · Uso de herramientas",vespertino:"16:30–19:30 · Diseño de corte (demo)"},
    "Tepalcatepec": {matutino:"10:00–13:00 · Organización de materiales",vespertino:"15:30–18:30 · Práctica con instructor (demo)"}
  };
  const roles = {alumno:"Alumno",instructor:"Instructor",asociado:"Asociado",direccion:"Dirección General"};
  function renderAgenda() {
    const sede = $("sede").value, rol = $("rol").value, turno = $("turno").value;
    const result = $("agenda-result");
    const title = document.createElement("strong");
    title.textContent = "Horario ficticio · " + roles[rol];
    const list = document.createElement("ul");
    const sedes = rol === "direccion" ? Object.keys(demo) : [sede];
    const turnos = ["asociado","direccion"].includes(rol) ? ["matutino","vespertino"] : [turno];
    for (const s of sedes) for (const t of turnos) {
      const item = document.createElement("li"); item.textContent = s + " — " + demo[s][t]; list.append(item);
    }
    result.replaceChildren(title,list); result.hidden = false;
  }
  $("consultar").addEventListener("click", renderAgenda);
  $("ejercicio").addEventListener("submit", event => {
    event.preventDefault();
    const answer = new FormData(event.currentTarget).get("respuesta");
    show($("respuesta-result"), answer === "b" ? "Correcto. La estación debe estar organizada antes de iniciar la práctica." :
      "Intenta de nuevo. Lee la indicación de ejemplo y vuelve a comprobar.");
  });
  function renderFicha() {
    if (!state.ficha) {$("ficha-result").hidden = true; return;}
    $("ficha-sede").value = state.ficha.sede;
    $("ficha-horario").value = state.ficha.horario;
    show($("ficha-result"), "Ficha de demostración guardada en este dispositivo: " + state.ficha.sede + " · " + state.ficha.horario + ".");
    if (!storageAvailable) show($("ficha-result"), "Ficha de demostración preparada: " + state.ficha.sede + " · " + state.ficha.horario + ". El navegador no permite guardarla de forma persistente.");
  }
  $("ficha-form").addEventListener("submit", event => {
    event.preventDefault();
    if (!$("ficha-horario").value) return;
    state.ficha = {sede:$("ficha-sede").value,horario:$("ficha-horario").value};
    save(); renderFicha();
  });
  $("pdf-file").addEventListener("change", event => {
    const file = event.currentTarget.files?.[0];
    if (!file) {$("file-result").hidden = true; return;}
    const pdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
    show($("file-result"), pdf ? "El selector abrió correctamente un PDF (" + Math.max(1,Math.round(file.size/1024)) + " KB). No se leyó ni envió el archivo." :
      "El archivo elegido no parece ser un PDF. Selecciona solo el documento de demostración.");
  });
  function refresh() {
    let reviewed = 0;
    for (const t of tasks) {
      const selected = state.verdicts[t], badge = $("badge-"+t);
      reviewed += selected ? 1 : 0;
      badge.dataset.result = selected || "";
      badge.textContent = selected === "ok" ? "Funciona" : selected === "fail" ? "Incidencia" : "Por revisar";
      document.querySelectorAll('input[name="'+t+'"]').forEach(radio => {radio.checked = radio.value === selected;});
    }
    $("progress").value = reviewed; $("progress-text").textContent = reviewed + " de 4";
    $("observaciones").value = state.observations;
    $("dispositivo").value = state.device;
    renderFicha();
    setMail();
  }
  function report() {
    return [
      "DRAKON — Reporte voluntario de prueba de app",
      "Fecha: " + new Date().toLocaleString("es-MX",{timeZone:"America/Mexico_City"}),
      "Módulo de demostración: v1",
      ...tasks.map(t=>labels[t]+": "+(state.verdicts[t]==="ok"?"Funciona":state.verdicts[t]==="fail"?"Incidencia":"Sin revisar")),
      "Dispositivo/Android: " + (state.device.trim() || "No indicado"),
      "Observaciones: " + (state.observations.trim() || "Sin observaciones"),
      "Este reporte refleja lo indicado por el tester, no la inscripción ni el periodo de prueba de Google Play."
    ].join("\n");
  }
  function setMail() {
    $("correo").href = "mailto:direccion@drakon.com.mx?subject=" +
      encodeURIComponent("DRAKON — Comentarios de prueba de app") + "&body=" + encodeURIComponent(report());
  }
  for (const t of tasks) document.querySelectorAll('input[name="'+t+'"]').forEach(radio => radio.addEventListener("change", () => {
    if(radio.checked && ["ok","fail"].includes(radio.value)) {state.verdicts[t]=radio.value; save(); refresh();}
  }));
  for (const [id,field,max] of [["observaciones","observations",1000],["dispositivo","device",80]]) {
    $(id).addEventListener("input", ()=>{state[field]=$(id).value.slice(0,max); save(); setMail();});
  }
  $("correo").addEventListener("click",()=>{setMail(); $("report-status").textContent="Revisa el correo y decide si deseas enviarlo. Si no se abre tu aplicación de correo, descarga el reporte.";});
  $("exportar").addEventListener("click", ()=>{
    const url=URL.createObjectURL(new Blob([report()],{type:"text/plain;charset=utf-8"}));
    const a=document.createElement("a");a.href=url;a.download="DRAKON-reporte-prueba.txt";document.body.append(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),60000);
    $("report-status").textContent="Se solicitó la descarga del reporte. Comprueba la carpeta de descargas de tu dispositivo.";
  });
  $("reiniciar").addEventListener("click", ()=>{
    if (!window.confirm("¿Borrar tus resultados de prueba y comentarios guardados en este dispositivo?")) return;
    state=blank();
    try {localStorage.removeItem(key);} catch (_) {storageAvailable=false;}
    $("agenda-result").hidden=true;$("respuesta-result").hidden=true;$("file-result").hidden=true;$("ejercicio").reset();$("ficha-form").reset();$("pdf-file").value="";$("contenido-leccion").open=false;
    refresh();$("report-status").textContent="Avance local eliminado. Los reportes ya enviados o descargados no se eliminan.";
    $("save-status").textContent=storageAvailable?"El avance queda en este dispositivo, no en los sistemas de la escuela.":"Este navegador no permite guardar el avance.";
  });
  refresh(); save();
})();
