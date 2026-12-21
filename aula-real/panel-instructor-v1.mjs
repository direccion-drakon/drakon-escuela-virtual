import {mountPortalTabs} from './portal-tabs.mjs?v=20261220-tabs';
export async function mountPanelInstructor(host, panels, {overview}={}) {
 const heading=document.createElement('h2');heading.textContent='Panel del instructor';
 const content=document.createElement('div');host.append(heading,content);
 const sections=panels.map(([name,mount],index)=>{
  const section=document.createElement('section');section.id='instructor-apartado-'+index;section.hidden=true;content.append(section);
  return {name,section,mount};
 });
 let live=true;
 const mounted=new Map();
 const defs=sections.map(({name,section},index)=>({key:String(index),label:name,nodes:[section,host]}));
 if(overview)defs.unshift({key:'inicio',label:'Inicio',nodes:[overview]});
 const nav=mountPortalTabs(overview||heading,defs,{initial:'0',label:'Apartados del instructor',onSelect:key=>{if(key!=='inicio')void open(Number(key));}});
 async function open(index){
  if(!live||!sections[index])return;
  nav?.select(String(index),{notify:false});
  sections.forEach(({section},i)=>{section.hidden=i!==index;});
  if(mounted.has(index))return sections[index].section;
  mounted.set(index,null);
  const {section,mount}=sections[index];
  try{
   const component=await mount(section);
   if(!live){component?.destroy();return;}
   mounted.set(index,component);
  }catch(error){
   if(live){section.textContent=error.message;mounted.delete(index);}
  }
  return section;
 }
 await open(0);
 return {open,destroy(){live=false;nav?.destroy();for(const c of mounted.values())c?.destroy();host.replaceChildren();}};
}
