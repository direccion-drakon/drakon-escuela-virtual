const ink = '#352013';
const gold = '#a66e23';
const paper = '#fff1d6';
const modules = new Map();
let officialLogo;

function loadImage(src) {
 return new Promise((resolve,reject)=>{
  const img=new Image();
  img.onload=()=>resolve(img);
  img.onerror=()=>reject(Error('No se pudo cargar la ilustración.'));
  img.src=src;
 });
}

function logo() {
 if(!officialLogo) officialLogo=loadImage('logo-drakon.png').catch(error=>{
  officialLogo=undefined;
  throw error;
 });
 return officialLogo;
}

function illustrations(module) {
 if(!modules.has(module)) {
  const name=String(module).padStart(2,'0');
  const promise=import('./ilustraciones/aula-ilustraciones-m'+name+'.mjs').catch(error=>{
   modules.delete(module);
   throw error;
  });
  modules.set(module,promise);
 }
 return modules.get(module);
}

function textLines(ctx, value, width) {
 const lines=[];
 let line='';
 for(const word of value.split(/\s+/)){
  const next=line ? line+' '+word : word;
  if(line&&ctx.measureText(next).width>width){
   lines.push(line);
   line=word;
  }else line=next;
 }
 if(line) lines.push(line);
 return lines;
}

function drawLines(ctx, value, x, y, width, lineHeight) {
 textLines(ctx,value,width).forEach((line,i)=>ctx.fillText(line,x,y+i*lineHeight));
}

function drawIllustration(ctx,img,x,y,width,height,tile) {
 // Keep complete heads, hands and tools visible. Use the parchment for remaining space.
 const tw=tile===undefined||tile===-1?img.naturalWidth:img.naturalWidth/2;
 const th=tile===undefined?img.naturalHeight:img.naturalHeight/4;
 const sx=tile===undefined?0:tile===-1?2:(tile%2)*tw+2;
 const sy=tile===undefined?0:tile===-1?2:Math.floor(tile/2)*th+2;
 const sw=tile===undefined?tw:tw-4;
 const sh=tile===undefined?th:th-4;
 const scale=Math.min(width/sw,height/sh);
 const w=sw*scale,h=sh*scale;
 ctx.fillStyle='#efd5a9';
 ctx.fillRect(x,y,width,height);
 ctx.drawImage(img,sx,sy,sw,sh,x+(width-w)/2,y+(height-h)/2,w,h);
 ctx.strokeStyle=gold;
 ctx.lineWidth=3;
 ctx.strokeRect(x,y,width,height);
}

function label(ctx, x, y, width, height, title, detail, stacked) {
 const fill=ctx.createLinearGradient(x,y,x+width,y);
 fill.addColorStop(0,'#f0d09a');
 fill.addColorStop(.75,paper);
 fill.addColorStop(1,'#f8e6bf');
 ctx.fillStyle=fill;
 ctx.beginPath();
 ctx.roundRect(x,y,width,height,15);
 ctx.fill();
 ctx.strokeStyle=gold;
 ctx.lineWidth=2;
 ctx.stroke();
 ctx.fillStyle=ink;
 ctx.font='bold italic 36px Georgia, serif';
 if(stacked){
  ctx.fillText(title,x+28,y+51);
  ctx.font='30px Georgia, serif';
  drawLines(ctx,detail,x+401,y+49,width-433,34);
 }else{
  drawLines(ctx,title,x+23,y+51,width-46,35);
  ctx.font='29px Georgia, serif';
  drawLines(ctx,detail,x+23,y+106,width-46,35);
 }
}

export async function renderStudyDiagram(data,module,session) {
 const [emblem,collection]=await Promise.all([logo(),illustrations(module)]);
 const compare=session===33;
 const standalone=compare||session===46;
 const src=standalone?collection.comparison:collection.default;
 const tile=module===6?[-1,2,3,4,5,0,6,7][(session-1)%8]:(session-1)%8;
 if(!src) throw Error('No hay ilustración para esta sesión.');
 const img=await loadImage(src);
 const canvas=document.createElement('canvas');
 canvas.width=1140;
 canvas.height=1375;
 const ctx=canvas.getContext('2d');
 if(!ctx) throw Error('No se pudo preparar el apoyo visual.');

 const parchment=ctx.createLinearGradient(0,0,1140,1375);
 parchment.addColorStop(0,'#f4d39f');
 parchment.addColorStop(.43,'#fff0d1');
 parchment.addColorStop(1,'#e9c18a');
 ctx.fillStyle=parchment;
 ctx.fillRect(0,0,1140,1375);
 ctx.strokeStyle=gold;
 ctx.lineWidth=5;
 ctx.strokeRect(16,16,1108,1343);
 ctx.lineWidth=2;
 ctx.strokeRect(25,25,1090,1325);

 ctx.save();
 ctx.beginPath();
 ctx.arc(110,105,64,0,Math.PI*2);
 ctx.clip();
 ctx.drawImage(emblem,46,41,128,128);
 ctx.restore();
 ctx.fillStyle=ink;
 ctx.font='bold 33px Georgia, serif';
 ctx.fillText('DRAKON · MÓDULO '+module+' · S'+String(session).padStart(2,'0'),205,93);
 ctx.strokeStyle=gold;
 ctx.lineWidth=3;
 ctx.beginPath();ctx.moveTo(205,122);ctx.lineTo(1058,122);ctx.stroke();

 ctx.textAlign='center';
 ctx.font='bold italic 72px Georgia, serif';
 const title=textLines(ctx,data.titulo,1000);
 title.forEach((line,i)=>ctx.fillText(line,570,220+i*69));
 ctx.textAlign='start';

 const y=title.length>1 ? 320 : 273;
 const imageHeight=compare?520:630;
 drawIllustration(ctx,img,60,y,1020,imageHeight,standalone?undefined:tile);

 if(compare) {
  for(const [i,[heading,detail]] of data.nodos.entries()){
   label(ctx,60+i*345,y+imageHeight+44,330,185,heading,detail,false);
  }
 }else{
  for(const [i,[heading,detail]] of data.nodos.entries()){
   label(ctx,60,y+imageHeight+26+i*106,1020,92,heading,detail,true);
  }
 }
 ctx.strokeStyle=gold;
 ctx.lineWidth=2;
 ctx.beginPath();ctx.moveTo(80,1285);ctx.lineTo(1060,1285);ctx.stroke();
 ctx.fillStyle=ink;
 ctx.font='italic 31px Georgia, serif';
 ctx.textAlign='center';
 ctx.fillText('Observa la lámina antes de resolver el ejercicio en casa.',570,1322);
 return canvas.toDataURL('image/png');
}
