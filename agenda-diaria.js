/* DRAKON · Agenda del día. Solo presenta el resultado autorizado por el servidor. */
(function (root) {
  'use strict';
  const TZ = 'America/Mexico_City';
  const perfiles = {direccion_general:'Dirección General', administrador:'Administración', alumno:'Alumno', instructor:'Instructor', asociado:'Asociado'};
  const estados = {'Programada':'programada','En horario':'en-horario','Horario concluido':'concluido','Cancelada':'cancelada'};
  const css = `
    :host{display:block;margin:18px auto 24px;max-width:1160px;min-width:0;text-align:left;font:15px/1.5 system-ui,sans-serif;color:#f6f3ed;box-sizing:border-box}
    :host([hidden]){display:none!important} *{box-sizing:border-box}
    .agenda{min-width:0;overflow:hidden;border:1px solid #76613a;border-top:3px solid #d4af37;border-radius:14px;background:#181817;padding:clamp(14px,3vw,24px);box-shadow:0 5px 18px #0003}
    .head{display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;align-items:flex-start;margin-bottom:12px}
    h2{font:700 clamp(19px,3vw,28px)/1.2 system-ui,sans-serif;color:#f1cf76;margin:0 0 5px}
    p{margin:4px 0;color:#d4d0c7} small{color:#d4d0c7;display:block;overflow-wrap:anywhere;text-transform:none}
    button,a{font:600 13px/1.4 system-ui,sans-serif;color:#f1cf76;background:#28251d;border:1px solid #8d7442;border-radius:8px;padding:9px 12px;min-height:42px;text-decoration:none;cursor:pointer;max-width:100%}
    button:disabled{opacity:.6;cursor:wait} button:focus-visible,a:focus-visible{outline:2px solid #efcb73;outline-offset:2px}
    .list{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(235px,100%),1fr));gap:10px}
    .clase{min-width:0;padding:13px;border:1px solid #454139;border-radius:10px;background:#22211f;overflow-wrap:anywhere}
    .horas{font-weight:750;color:#fff;font-size:15px;font-variant-numeric:tabular-nums;display:block}
    h3{font-size:16px;margin:9px 0 3px;color:#f5e6bd;line-height:1.25}
    .estado{display:inline-block;margin-top:9px;padding:3px 8px;background:#393224;border:1px solid #6b582d;border-radius:12px;font-size:12px;color:#efd28d}
    .en-horario{background:#23382f;color:#9ae1b9;border-color:#4a7961}.concluido{background:#303030;color:#d1d1d1;border-color:#5d5d5d}.cancelada{background:#382525;color:#ffc0b4;border-color:#884d41}
    .empty{border:1px dashed #5b5140;border-radius:9px;padding:14px}.action{display:inline-flex;margin-top:10px}
    @media(max-width:360px){.agenda{padding:11px}.clase{padding:10px}.head{gap:7px}}
  `;
  function formatDay(s) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s||'')) return 'Hoy';
    return new Intl.DateTimeFormat('es-MX',{dateStyle:'full',timeZone:TZ}).format(new Date(s+'T12:00:00Z'));
  }
  function formatTime(s) {
    if(!s) return '—';
    const d=new Date(s);
    return Number.isFinite(d.getTime()) ? new Intl.DateTimeFormat('es-MX',{hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone:TZ}).format(d) : '—';
  }
  function node(tag, value, cls) {
    const e=document.createElement(tag);
    if(value!==undefined && value!==null)e.textContent=String(value);
    if(cls)e.className=cls;
    return e;
  }
  function mount(api, host) {
    if (!host || !api) return {refresh(){},clear(){},destroy(){}};
    const shadow=host.shadowRoot || host.attachShadow({mode:'open'});
    let seq=0, active=false, destroyed=false, owner=null;
    function clear() {
      ++seq;active=false;owner=null;host.hidden=true;host.style.display='none';shadow.replaceChildren();
    }
    function draw(data, pending=false, failed=false) {
      const style=node('style',css), wrap=node('div',null,'agenda'), head=node('div',null,'head'), heading=node('div');
      heading.append(node('h2','Clases programadas de hoy'));
      if(data?.fecha) heading.append(node('small', formatDay(data.fecha)+' · '+(perfiles[data.perfil]||'')+(data.sede?' · '+data.sede:'')));
      else heading.append(node('small','Horario de Ciudad de México'));
      const refreshBtn=node('button','Actualizar');refreshBtn.type='button';refreshBtn.disabled=pending;refreshBtn.addEventListener('click',refresh);
      head.append(heading,refreshBtn);wrap.append(head);
      const status=node('div');status.setAttribute('role','status');status.setAttribute('aria-live','polite');wrap.append(status);
      const classes=Array.isArray(data?.clases)?data.clases:[];
      if(pending)status.append(node('p','Consultando tus clases…'));
      else if(failed)status.append(node('p','No se pudo consultar la agenda. Inténtalo nuevamente.','empty'));
      else if(!classes.length)status.append(node('p', ['alumno','instructor'].includes(data?.perfil)?'No tienes clases asignadas para hoy.':'No hay clases programadas para hoy.','empty'));
      else{
        status.append(node('small',classes.length+(classes.length===1?' clase':' clases')));
        const list=node('div',null,'list');
        for(const cl of classes){
          const article=node('article',null,'clase');
          article.append(node('span',formatTime(cl.inicio)+' – '+formatTime(cl.fin),'horas'),node('h3',cl.grupo||(cl.pendiente_asignacion?'Grupo por asignar':'Grupo')),node('p','Sede: '+(cl.sede||'Sin sede')));
          if(cl.instructor)article.append(node('small','Instructor: '+cl.instructor));
          else if(cl.pendiente_asignacion&&['direccion_general','administrador'].includes(data.perfil))article.append(node('small','Instructor por asignar'));
          if(cl.pendiente_asignacion&&cl.estado!=='Cancelada')article.append(node('small','Horario institucional · asignación pendiente'));
          article.append(node('span',cl.estado||'Programada','estado '+(estados[cl.estado]||'programada')));
          list.append(article);
        }
        wrap.append(list);
      }
      if(data?.perfil==='direccion_general'){
        const a=node('a','Programar o gestionar clases','action');a.href='gestion.html#docentes';wrap.append(a);
      }
      shadow.replaceChildren(style,wrap);host.hidden=false;host.style.removeProperty('display');
    }
    async function refresh() {
      if(destroyed)return;
      active=true;const current=++seq;
      try {
        const user=await api.auth.getUser();
        if(destroyed||!active||current!==seq)return;
        if(user.error||!user.data?.user?.id){clear();return;}
        owner=user.data.user.id;
        draw(null,true,false);
        const result=await api.rpc('drakon_agenda_diaria');
        if(destroyed||!active||current!==seq)return;
        if(result.error){
          if(result.error.code==='42501'){clear();return;}
          throw result.error;
        }
        if(!result.data||!perfiles[result.data.perfil]){clear();return;}
        draw(result.data);
      } catch {
        if(!destroyed&&active&&current===seq)draw(null,false,true);
      }
    }
    const auth=api.auth.onAuthStateChange((event,session)=>{
      if(event==='SIGNED_OUT'||(owner&&session?.user?.id!==owner))clear();
    });
    const onVisible=()=>{if(active&&document.visibilityState==='visible')refresh();};
    const onShow=e=>{if(active&&e.persisted)refresh();};
    document.addEventListener('visibilitychange',onVisible);window.addEventListener('pageshow',onShow);
    clear();
    return {refresh,clear,destroy(){destroyed=true;clear();auth?.data?.subscription?.unsubscribe();document.removeEventListener('visibilitychange',onVisible);window.removeEventListener('pageshow',onShow);}};
  }
  root.DrakonAgenda={mount};
  if(typeof module==='object'&&module.exports)module.exports={mount,formatDay,formatTime};
})(typeof window==='undefined'?globalThis:window);
