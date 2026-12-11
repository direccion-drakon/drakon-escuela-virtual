const ink = '#332013';
const gold = '#a87125';
const paper = '#fff1d4';
let officialLogo;

function logo() {
 if (!officialLogo) {
  officialLogo = new Promise((resolve, reject) => {
   const image = new Image();
   image.onload = () => resolve(image);
   image.onerror = reject;
   image.src = 'logo-drakon.png';
  }).catch(error => {
   officialLogo = undefined;
   throw error;
  });
 }
 return officialLogo;
}

function wrap(ctx, text, x, y, width, step) {
 let line = '';
 for (const word of text.split(/\s+/)) {
  const next = line ? line + ' ' + word : word;
  if (line && ctx.measureText(next).width > width) {
   ctx.fillText(line, x, y);
   line = word;
   y += step;
  } else {
   line = next;
  }
 }
 if (line) ctx.fillText(line, x, y);
}

function arrow(ctx, x, y, endX, endY) {
 const angle = Math.atan2(endY-y, endX-x);
 ctx.beginPath();
 ctx.moveTo(x,y);
 ctx.lineTo(endX,endY);
 ctx.lineTo(endX-16*Math.cos(angle-.55),endY-16*Math.sin(angle-.55));
 ctx.moveTo(endX,endY);
 ctx.lineTo(endX-16*Math.cos(angle+.55),endY-16*Math.sin(angle+.55));
 ctx.stroke();
}

function profile(ctx, kind, center) {
 ctx.save();
 ctx.translate(center, 357);
 ctx.strokeStyle = ink;
 ctx.fillStyle = '#ecd2a5';
 ctx.lineWidth = 5;
 const outline = new Path2D('M-92 112 Q-111 55 -88 5 Q-62 -44 0 -46 Q67 -48 98 10 L105 33 L126 57 L109 67 L104 88 Q99 104 75 105 L64 131 M-92 112 Q-75 116 -74 131');
 ctx.fill(outline);
 ctx.stroke(outline);
 ctx.beginPath();
 ctx.ellipse(61,66,10,15,0,0,Math.PI*2);
 ctx.stroke();
 const line = {low:82,mid:57,high:30,zones:37,nape:101,layers:43}[kind];
 ctx.strokeStyle = gold;
 ctx.lineWidth = 6;
 if (line !== undefined) {
  ctx.setLineDash([12,7]);
  ctx.beginPath();
  ctx.moveTo(-93,line+12);
  ctx.quadraticCurveTo(-18,line-10,48,line);
  ctx.stroke();
  ctx.setLineDash([]);
 }
 if (kind === 'zones') {
  ctx.beginPath();
  ctx.moveTo(8,-44);
  ctx.quadraticCurveTo(-25,4,5,79);
  ctx.stroke();
 }
 if (kind === 'nape') arrow(ctx,-45,98,-45,47);
 if (kind.startsWith('layers-')) {
  const slope=Number(kind.at(-1))-1;
  for (const [i,x] of [-65,-26,16].entries()) arrow(ctx,x,40,x+15,-5+slope*(i-1)*18);
 }
 ctx.restore();
}

function artwork(ctx, type) {
 const profileKinds = ['zones','nape','layers','fade','low','mid','high'];
 if (profileKinds.includes(type)) {
  if (type === 'fade') ['low','mid','high'].forEach((kind,i)=>profile(ctx,kind,237+i*363));
  else if (type === 'layers') {
   [237,600,963].forEach((center,i)=>profile(ctx,'layers-'+i,center));
  } else profile(ctx,type,570);
  return true;
 }
 ctx.strokeStyle=gold;
 ctx.lineWidth=5;
 if (type==='symmetry') {
  ctx.beginPath();ctx.ellipse(570,400,106,102,0,0,Math.PI*2);ctx.stroke();
  ctx.setLineDash([10,9]);arrow(ctx,570,317,570,481);ctx.setLineDash([]);
  arrow(ctx,467,402,542,402);arrow(ctx,673,402,598,402);
 } else if(type==='swirl') {
  ctx.beginPath();
  for(let i=0;i<95;i++){
   const angle=i/7;
   const radius=i*1.1;
   const x=570+radius*Math.cos(angle),y=405+radius*Math.sin(angle);
   if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);
  }
  ctx.stroke();
  arrow(ctx,650,458,627,490);
 } else if(type==='razor') {
  ctx.strokeStyle=ink;
  ctx.beginPath();ctx.moveTo(130,454);ctx.quadraticCurveTo(246,416,339,439);ctx.quadraticCurveTo(244,482,130,454);ctx.stroke();
  ctx.beginPath();ctx.moveTo(134,450);ctx.lineTo(287,346);ctx.lineTo(322,368);ctx.lineTo(173,448);ctx.stroke();
  ctx.strokeRect(525,331,125,142);ctx.strokeRect(543,352,88,97);
  ctx.fillStyle='#8e392b';ctx.fillRect(896,359,129,115);ctx.strokeRect(885,345,151,18);
 } else if(type==='step') {
  profile(ctx,'',570);
  ctx.strokeStyle=gold;
  ctx.beginPath();ctx.moveTo(479,423);ctx.lineTo(537,423);ctx.lineTo(537,395);ctx.lineTo(618,395);ctx.stroke();
  ctx.beginPath();ctx.arc(537,411,31,0,Math.PI*2);ctx.stroke();
 } else if(type==='direction') {
  profile(ctx,'',360);profile(ctx,'',780);
  arrow(ctx,307,385,368,335);arrow(ctx,709,347,807,357);
 } else if(type==='beards') {
  profile(ctx,'',360);profile(ctx,'',780);
  ctx.strokeStyle=gold;
  ctx.beginPath();ctx.moveTo(425,425);ctx.quadraticCurveTo(449,437,458,447);ctx.stroke();
  ctx.beginPath();ctx.moveTo(837,410);ctx.quadraticCurveTo(862,435,883,449);ctx.quadraticCurveTo(866,465,849,469);ctx.stroke();
 } else if(type==='tool') {
  ctx.strokeStyle=ink;
  for(const x of [538,604]){
   ctx.beginPath();ctx.ellipse(x,456,33,30,0,0,Math.PI*2);ctx.stroke();
  }
  arrow(ctx,560,431,629,326);arrow(ctx,586,431,519,326);
  ctx.fillStyle=gold;ctx.beginPath();ctx.arc(573,411,8,0,Math.PI*2);ctx.fill();
 } else return false;
 return true;
}

export async function renderStudyDiagram(data, module, session) {
 const emblem=await logo();
 const canvas=document.createElement('canvas');
 canvas.width=1140;
 canvas.height=875;
 const ctx=canvas.getContext('2d');
 if(!ctx)throw Error('No se pudo preparar el apoyo visual.');
 const background=ctx.createLinearGradient(0,0,1140,875);
 background.addColorStop(0,'#fff0d2');
 background.addColorStop(.53,'#f3d6a8');
 background.addColorStop(1,'#fff4dd');
 ctx.fillStyle=background;
 ctx.fillRect(0,0,1140,875);
 ctx.strokeStyle=gold;
 ctx.lineWidth=5;
 ctx.strokeRect(15,15,1110,845);
 ctx.strokeStyle='#c89646';
 ctx.lineWidth=2;
 ctx.strokeRect(25,25,1090,825);

 ctx.save();
 ctx.beginPath();
 ctx.arc(106,106,61,0,Math.PI*2);
 ctx.clip();
 ctx.drawImage(emblem,45,45,122,122);
 ctx.restore();

 ctx.fillStyle=ink;
 ctx.font='bold 31px Georgia, serif';
 ctx.fillText('DRAKON · MÓDULO '+module+' · S'+String(session).padStart(2,'0'),192,91);
 ctx.strokeStyle=gold;
 ctx.lineWidth=3;
 ctx.beginPath();ctx.moveTo(192,120);ctx.lineTo(1070,120);ctx.stroke();
 ctx.font='bold italic 68px Georgia, serif';
 wrap(ctx,data.titulo,68,230,1000,64);

 const illustrated=artwork(ctx,data.tipo);
 const y=illustrated?537:385;
 const height=244;
 const wide=324;
 for(const [index,[heading,detail]] of data.nodos.entries()){
  const x=56+index*354;
  ctx.fillStyle=paper;
  ctx.fillRect(x,y,wide,height);
  ctx.strokeStyle=gold;
  ctx.lineWidth=3;
  ctx.strokeRect(x,y,wide,height);
  ctx.fillStyle=ink;
  ctx.font='bold 33px Georgia, serif';
  wrap(ctx,heading,x+17,y+55,wide-34,37);
  ctx.font='27px Georgia, serif';
  wrap(ctx,detail,x+17,y+143,wide-34,34);
  if(data.tipo==='flow'&&index<2)arrow(ctx,x+wide+1,y+height/2,x+wide+27,y+height/2);
 }
 ctx.fillStyle=ink;
 ctx.font='italic 26px Georgia, serif';
 ctx.fillText('Consulta la lámina y resuelve el ejercicio en tu cuaderno.',59,825);
 return canvas.toDataURL('image/png');
}
