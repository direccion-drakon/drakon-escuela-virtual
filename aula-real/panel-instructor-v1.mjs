export async function mountPanelInstructor(host, panels) {
 const nav=document.createElement('nav');
 nav.setAttribute('aria-label','Apartados del instructor');
 nav.style.cssText='display:flex;flex-wrap:wrap;gap:.55rem;margin:1rem 0';
 const heading=document.createElement('h2');
 heading.textContent='Panel del instructor';
 const content=document.createElement('div');
 host.append(heading,nav,content);
 let live=true;
 const mounted=new Map();
 const sections=panels.map(([name,mount],index)=>{
  const button=document.createElement('button');
  button.type='button';
  button.textContent=name;
  button.setAttribute('aria-controls','instructor-apartado-'+index);
  nav.append(button);
  const section=document.createElement('section');
  section.id='instructor-apartado-'+index;
  section.hidden=true;
  content.append(section);
  button.onclick=()=>open(index);
  return {button,section,mount};
 });
 async function open(index){
  if(!live)return;
  sections.forEach(({button,section},i)=>{
   button.setAttribute('aria-pressed',String(i===index));
   button.style.outline=i===index?'2px solid #b8872f':'';
   section.hidden=i!==index;
  });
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
 return {open,destroy(){live=false;for(const c of mounted.values())c?.destroy();host.replaceChildren();}};
}
