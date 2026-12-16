const host=location.hostname;
document.getElementById('host').textContent=host;
document.getElementById('proveedor').textContent=host.endsWith('.onrender.com')?'Render · prueba estática':host.endsWith('.web.app')||host.endsWith('.firebaseapp.com')?'Firebase Hosting · prueba estática':'Hospedaje de prueba';
document.getElementById('js').textContent='HTML, estilos y JavaScript: cargados correctamente.';
document.getElementById('refresh').addEventListener('click',()=>{const u=new URL(location.href);u.searchParams.set('prueba',Date.now());location.replace(u.href)});