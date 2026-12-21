import {randomUUID} from 'node:crypto';
import {send,originAllowed,configError,authorized,readJson,getCatalog,updateCatalog,uploadPass,uploadInvitationCover,validImage} from '../server/admin-shared.js';
// IDs del catálogo base de src/data/catalog.ts. Las nuevas altas se validan contra el JSON.
const baseIds=new Set(["zyc-invitacion","boda-zya","invitacion-boda-ayj","invitacion-romina-xv","inv-minecraft","valeria-xv-invitacion","scarlett-invitacion-xv","invtiacion-xv-mayte","bernardo-xv","gael-confirmacion","boda-f-y-a","saida-invitacion-xv-year","dylan-bautizo-invitacion","liamsantiagocumple"]);
const baseUrls=new Map([["zyc-invitacion","https://zyc-invitacion.netlify.app/"],["boda-zya","https://boda-zya.netlify.app/"],["invitacion-boda-ayj","https://invitacion-boda-ayj.netlify.app/"],["invitacion-romina-xv","https://invitacion-romina-xv.netlify.app/"],["inv-minecraft","https://inv-minecraft.netlify.app/"],["valeria-xv-invitacion","https://valeria-xv-invitacion.netlify.app/"],["scarlett-invitacion-xv","https://scarlett-invitacion-xv.netlify.app/"],["invtiacion-xv-mayte","https://invtiacion-xv-mayte.netlify.app/"],["bernardo-xv","https://bernardo-xv.netlify.app/"],["gael-confirmacion","https://gael-confirmacion.netlify.app/"],["boda-f-y-a","https://boda-f-y-a.netlify.app/"],["saida-invitacion-xv-year","https://saida-invitacion-xv-year.netlify.app/"],["dylan-bautizo-invitacion","https://dylan-bautizo-invitacion.netlify.app/"],["liamsantiagocumple","https://liamsantiagocumple.netlify.app/"]]);
const allowedCategories=new Set(['Bodas','XV años','Celebraciones','Sacramentos','Infantiles','Revelación','Baby Shower']);
const safeUrl=(value)=>{try{const url=new URL(value);if(url.protocol!=='https:'||!url.hostname.includes('.')||url.username||url.password||url.port)return null;return url.href;}catch{return null;}};
const defaultName=(url)=>{const host=new URL(url).hostname.replace(/^www\./,'').split('.')[0];return host.replace(/[-_]+/g,' ').replace(/\b\w/g,c=>c.toUpperCase()).slice(0,90)||'Invitación';};
export default async function handler(req,res){
  if(!['GET','POST','DELETE'].includes(req.method))return send(res,405,{error:'Método no permitido.'});
  if(req.method!=='GET'&&!originAllowed(req))return send(res,403,{error:'Origen no permitido.'});
  const error=configError();if(error)return send(res,503,{error});
  if(!authorized(req))return send(res,401,{error:'Debes iniciar sesión.'});
  try{
    if(req.method==='GET'){const {data}=await getCatalog();return send(res,200,data);}
    if(req.method==='DELETE'){
      const {type,id}=await readJson(req,1000);
      if(!['invitaciones','pases'].includes(type)||typeof id!=='string'||!/^[0-9a-f-]{36}$/.test(id))return send(res,400,{error:'Datos incorrectos.'});
      const result=await updateCatalog(data=>{const old=data[type].length;data[type]=data[type].filter(item=>item.id!==id);if(type==='invitaciones'&&Array.isArray(data.destacados))data.destacados=data.destacados.filter(x=>x!==id);return data[type].length!==old;});
      return send(res,result.updated?200:404,result.updated?{ok:true}:{error:'No se encontró el trabajo.'});
    }
    const body=await readJson(req,3_700_000);
    if(body.type==='destacados'){
      const ids=body.ids;
      if(!Array.isArray(ids)||ids.length>12||ids.some(id=>typeof id!=='string'||id.length>90)||new Set(ids).size!==ids.length)return send(res,400,{error:'Selecciona hasta 12 invitaciones distintas.'});
      let invalid=false;
      const result=await updateCatalog(data=>{
        invalid=ids.some(id=>!baseIds.has(id)&&!data.invitaciones.some(item=>item.id===id));
        if(invalid)return false;
        if(JSON.stringify(data.destacados||[])===JSON.stringify(ids))return false;
        data.destacados=ids;
      });
      if(invalid)return send(res,400,{error:'Una invitación ya no existe. Actualiza la lista.'});
      return send(res,200,{ok:true,destacados:result.data.destacados||[]});
    }
    if(body.type==='editar_invitacion'){
      const id=body.id,url=safeUrl(body.url),category=body.category;
      const name=typeof body.name==='string'?body.name.trim():'';
      if(typeof id!=='string'||(!baseIds.has(id)&&!/^[0-9a-f-]{36}$/i.test(id))||!url||!allowedCategories.has(category)||!name||name.length>90)return send(res,400,{error:'Indica nombre, categoría y URL HTTPS válida.'});
      const isBase=baseIds.has(id);
      const duplicate=(data)=>data.invitaciones.some(x=>x.id!==id&&x.url===url)||[...baseUrls].some(([key,value])=>key!==id&&(data.ediciones?.[key]?.url||value)===url);
      const {data:existing}=await getCatalog();
      if(!isBase&&!existing.invitaciones.some(x=>x.id===id))return send(res,404,{error:'No se encontró la invitación.'});
      if(duplicate(existing))return send(res,409,{error:'Esa URL ya corresponde a otra invitación.'});
      let cover;
      if(body.cover!=null&&body.cover!==''){
        const match=typeof body.cover==='string'&&body.cover.match(/^data:image\/(?:jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/);
        if(!match)return send(res,400,{error:'La portada debe ser JPG, PNG o WEBP.'});
        if(match[1].length>3_400_000)return send(res,413,{error:'La portada es demasiado grande.'});
        const buffer=Buffer.from(match[1],'base64'),ext=validImage(buffer);
        if(!ext)return send(res,400,{error:'La portada no es válida o supera 2.5 MB.'});
        cover=await uploadInvitationCover(randomUUID(),buffer,ext);
      }
      let problem=0;
      await updateCatalog(data=>{
        problem=0;
        if(duplicate(data)){problem=409;return false;}
        const item=data.invitaciones.find(x=>x.id===id);
        if(!isBase&&!item){problem=404;return false;}
        const changes={name,category,url,...(cover?{cover}:{})};
        if(isBase){data.ediciones=data.ediciones||{};data.ediciones[id]={...data.ediciones[id],...changes};}
        else Object.assign(item,changes);
      });
      if(problem)return send(res,problem,{error:problem===409?'Esa URL ya corresponde a otra invitación.':'No se encontró la invitación.'});
      return send(res,200,{ok:true});
    }
    if(body.type==='invitacion'){
      const url=safeUrl(body.url),category=body.category;
      const name=(typeof body.name==='string'?body.name.trim():'')|| (url?defaultName(url):'');
      if(!url||!allowedCategories.has(category)||name.length>90)return send(res,400,{error:'Indica una URL HTTPS válida, nombre y categoría.'});
      const {data:existing}=await getCatalog();
      if(existing.invitaciones.some(x=>x.url===url))return send(res,409,{error:'Esa invitación ya existe.'});
      const item={id:randomUUID(),name,category,url,createdAt:new Date().toISOString()};
      if(body.cover!=null&&body.cover!==''){
        if(typeof body.cover!=='string'||!body.cover.startsWith('data:image/'))
          return send(res,400,{error:'La portada debe ser JPG, PNG o WEBP.'});
        const match=body.cover.match(/^data:image\/(?:jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/);
        if(!match)return send(res,400,{error:'La portada no tiene un formato válido.'});
        if(match[1].length>3_400_000)return send(res,413,{error:'La portada es demasiado grande.'});
        const buffer=Buffer.from(match[1],'base64'),ext=validImage(buffer);
        if(!ext)return send(res,400,{error:'La portada no es válida o supera 2.5 MB.'});
        item.cover=await uploadInvitationCover(item.id,buffer,ext);
      }
      await updateCatalog(data=>{if(data.invitaciones.length>=150)throw new Error('Límite de invitaciones alcanzado.');if(data.invitaciones.some(x=>x.url===url))throw new Error('Esa invitación ya existe.');data.invitaciones.push(item);});
      return send(res,201,{ok:true,item});
    }
    if(body.type==='pase'){
      if(typeof body.image!=='string'||!/^data:image\/(?:jpeg|png|webp);base64,/.test(body.image))return send(res,400,{error:'Sube una imagen JPG, PNG o WEBP.'});
      const base64=body.image.split(',')[1];
      if(base64.length>3_400_000||!/^[A-Za-z0-9+/]+={0,2}$/.test(base64))return send(res,413,{error:'La imagen es demasiado grande.'});
      const buffer=Buffer.from(base64,'base64'),ext=validImage(buffer);
      if(!ext)return send(res,400,{error:'La imagen no es válida o supera 2.5 MB.'});
      const id=randomUUID();const image=await uploadPass(id,buffer,ext);const item={id,image};
      await updateCatalog(data=>{if(data.pases.length>=150)throw new Error('Límite de pases alcanzado.');data.pases.push(item);});
      return send(res,201,{ok:true,item});
    }
    return send(res,400,{error:'Tipo de trabajo no válido.'});
  }catch(e){
    const message=e instanceof Error?e.message:'Error inesperado.';
    const status=e?.status===503||e?.status===429?503:[401,403,502].includes(e?.status)?502:500;
    return send(res,status,{error:message});
  }
}
