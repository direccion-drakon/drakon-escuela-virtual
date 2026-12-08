// Solo el usuario introduce su contraseña en la página. No se registra ni se devuelve.
export function createPasswordActions(client,origin){
 const u=new URL(origin);if(u.protocol!=='https:'&&!['localhost','127.0.0.1'].includes(u.hostname))throw Error('El acceso requiere HTTPS.');
 return {
 async request(email){if(typeof email!=='string'||email.length>254||!/^\S+@\S+\.\S+$/.test(email.trim()))throw Error('Escribe tu correo del centro.');const {error}=await client.auth.resetPasswordForEmail(email.trim(),{redirectTo:u.origin+'/cuenta.html'});if(error)throw Error('No se pudo enviar el correo. Espera un momento y vuelve a intentar.');return 'Si el correo está registrado, recibirás un enlace para elegir tu contraseña. Revisa también spam.'},
 async save(password,confirmation){if(typeof password!=='string'||password.length<12||new TextEncoder().encode(password).length>72)throw Error('Usa una contraseña de al menos 12 caracteres que no sea demasiado larga.');if(password!==confirmation)throw Error('Las dos contraseñas deben ser iguales.');const {data,error:authError}=await client.auth.getUser();if(authError||!data?.user)throw Error('Abre el enlace más reciente del correo para elegir tu contraseña.');const {error}=await client.auth.updateUser({password});if(error)throw Error(error.name==='AuthWeakPasswordError'?'Elige una contraseña más difícil de adivinar.':'No se pudo guardar. Abre el enlace más reciente del correo y vuelve a intentar.');return 'Tu contraseña quedó guardada. Ya puedes iniciar sesión con tu correo.'}
 };
}
