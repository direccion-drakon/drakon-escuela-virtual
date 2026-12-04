// Periodo calendario institucional: zona centro de México.
export function periodoComision(fecha){
 if(!Number.isFinite(fecha)||!Number.isFinite(new Date(fecha).getTime()))throw Error('Fecha inválida');
 const partes=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Mexico_City',year:'numeric',month:'2-digit'}).formatToParts(new Date(fecha));
 return partes.find(p=>p.type==='year').value+'-'+partes.find(p=>p.type==='month').value;
}
