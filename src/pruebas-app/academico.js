// Acceso académico de revisión Google Play: entorno aislado, datos ficticios, sin red.
(function(){
var modulos=["M1 Fundamentos","M2 Herramientas e higiene","M3 Corte clásico","M4 Degradado","M5 Barba y ritual","M6 Diseño y acabado","M7 Servicio profesional","M8 Certificación EC1136"];
var root=document.getElementById("academico-revision"); if(!root) return;
var estado=JSON.parse(localStorage.getItem("drakon-revision-academica")||"{}");
function guardar(){localStorage.setItem("drakon-revision-academica",JSON.stringify(estado));}
function render(){
 var html="<h2>Contenido académico de revisión</h2><p>8 módulos y 64 sesiones con materiales de muestra, evaluación teórica y práctica, lista de cotejo, evidencias y avance ficticios. Sin datos reales ni conexión al backend.</p>";
 modulos.forEach(function(m,i){
  var desbloqueado=i===0||estado["m"+(i-1)];
  html+="<details "+(desbloqueado?"":"") +"><summary>"+m+(desbloqueado?"":" (se desbloquea al completar el módulo anterior)")+"</summary>";
  if(desbloqueado){
   for(var s=1;s<=8;s++){var n=i*8+s;var cod="S"+(n<10?"0":"")+n;
    html+="<div class='sesion'><strong>"+cod+"</strong> Sesión "+n+" de 64 · Material de muestra: guía PDF, mapa visual, video de lección y manual. Evaluación teórica de 4 preguntas, práctica con lista de cotejo y guía de observación. Evidencia y calificación ficticias: "+(estado[cod]?"registradas, avance guardado":"pendientes")+". <button type='button' data-sesion='"+cod+"'>Registrar evidencia ficticia</button></div>";}
   html+="<button type='button' data-modulo='"+i+"'>Completar módulo y desbloquear el siguiente</button>";
  }
  html+="</details>";
 });
 html+="<p>Avance académico ficticio: "+Object.keys(estado).filter(function(k){return k[0]==="S";}).length+" de 64 sesiones con evidencia.</p><button type='button' id='academico-reiniciar'>Reiniciar demostración académica</button>";
 root.innerHTML=html;
 root.querySelectorAll("[data-sesion]").forEach(function(b){b.onclick=function(){estado[b.dataset.sesion]=true;guardar();render();};});
 root.querySelectorAll("[data-modulo]").forEach(function(b){b.onclick=function(){estado["m"+b.dataset.modulo]=true;guardar();render();};});
 var r=document.getElementById("academico-reiniciar"); if(r) r.onclick=function(){estado={};guardar();render();};
}
render();
})();
