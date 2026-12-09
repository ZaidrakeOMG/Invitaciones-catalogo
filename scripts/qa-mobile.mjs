import { chromium, webkit, devices } from 'playwright';
import assert from 'node:assert/strict';
const target=process.env.CAZAMI_QA_URL||'http://127.0.0.1:4321/';
const desktop=[{width:320,height:568},{width:375,height:667},{width:390,height:844},{width:430,height:932},{width:600,height:900},{width:768,height:1024},{width:1024,height:768},{width:1440,height:900},{width:1920,height:1080}];
const cases=[
 {engine:chromium,name:'Chromium',contexts:[...desktop.map(viewport=>({viewport})),{...devices['Pixel 7']}]},
 {engine:webkit,name:'WebKit',contexts:[{viewport:{width:375,height:812},isMobile:true,hasTouch:true,deviceScaleFactor:3},{viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:3},{viewport:{width:768,height:1024},isMobile:true,hasTouch:true,deviceScaleFactor:2},{viewport:{width:1024,height:768},isMobile:true,hasTouch:true,deviceScaleFactor:2},{viewport:{width:1440,height:900}}]}
];
for(const {engine,name,contexts} of cases){
 const browser=await engine.launch({headless:true});
 try {
 for(const options of contexts){
  const width=options.viewport.width;
  const page=await browser.newPage({...options,reducedMotion:'reduce'});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  try{
   await page.route('https://open.er-api.com/v6/latest/MXN',route=>route.fulfill({json:{result:'success',base_code:'MXN',time_last_update_unix:Math.floor(Date.now()/1000)-60,time_next_update_unix:Math.floor(Date.now()/1000)+86400,rates:{MXN:1,USD:0.05,EUR:0.045,JPY:7.5,ARS:80,CLP:45}}}));
   await page.goto(target,{waitUntil:'domcontentloaded'});
   assert.equal((await page.locator('[data-price="invitation"]').textContent()).trim(),'$180 MXN');
   assert.equal((await page.locator('[data-price="passes"]').textContent()).trim(),'$100 MXN');
   assert.ok((await page.locator('.cz-pass-cta a').getAttribute('href')).startsWith('https://wa.me/'));
   const invitationPrice=page.locator('[data-price="invitation"]');
   assert.equal(await invitationPrice.count(),1);
   assert.equal(await invitationPrice.getAttribute('data-mxn'),'180');
   const passesPrice=page.locator('[data-price="passes"]');
   assert.equal(await passesPrice.count(),1);
   assert.equal(await passesPrice.getAttribute('data-mxn'),'100');
   assert.equal(await page.locator('#cz-generator-price').count(),1);
   assert.equal(await page.locator('#cz-invitation-price').count(),1);
   assert.equal(await page.locator('#cz-fx-result').count(),0,'No duplicar precios en el selector');
   for(const [code,rate] of [['USD',0.05],['ARS',80],['JPY',7.5],['CLP',45]]){
    await page.locator('#cz-currency').selectOption(code);
    const expected=await page.evaluate(({code,rate})=>[180,100].map(amount=>'≈ '+new Intl.NumberFormat('es-MX',{style:'currency',currency:code,currencyDisplay:'code'}).format(amount*rate)),{code,rate});
    assert.equal(await invitationPrice.textContent(),expected[0]);
    assert.equal(await passesPrice.textContent(),expected[1]);
    assert.ok(!(await passesPrice.textContent()).includes('NaN'));
   }
   await page.locator('#cz-currency').selectOption('MXN');
   assert.equal(await invitationPrice.textContent(),'$180 MXN');
   assert.equal(await passesPrice.textContent(),'$100 MXN');
   console.log('QA precios OK '+name+' '+width+'px (USD, ARS, JPY, CLP, MXN; ambos servicios)');
   const cards=page.locator('[data-cz-card]');
   assert.ok(await cards.count()>=26,'Faltan invitaciones');
   const first=cards.first();
   const href=await first.getAttribute('href');
   assert.ok(href?.startsWith('https://'),'El ejemplo no abre su sitio');
   assert.equal(await first.getAttribute('target'),'_blank');
   assert.ok(await page.locator('#examples-title').isVisible());
   const gallery=await page.locator('#cz-track').boundingBox();
   assert.ok(gallery.y<500,'Los ejemplos quedaron demasiado abajo');
   const dims=await page.evaluate(()=>({w:innerWidth,doc:document.documentElement.scrollWidth,track:document.querySelector('#cz-track').scrollWidth,client:document.querySelector('#cz-track').clientWidth}));
   assert.ok(dims.doc<=dims.w+2,'Desbordamiento horizontal');
   assert.ok(dims.track>dims.client,'No hay desplazamiento de galería');
   const minCard=width<=700?Math.min(width-60,475):width<=1100?Math.min(455,Math.max(335,width*.46-5)):Math.min(435,width*.30-5);
   const cover=await page.locator('.cz-current .cz-cover').boundingBox();
   assert.ok(cover.width>=minCard,'Invitación demasiado pequeña: '+cover.width+' < '+minCard);
   assert.ok(cover.height>cover.width*1.4,'Portada demasiado horizontal');
   await page.locator('.cz-next').click();
   await page.waitForFunction(()=>document.querySelector('#cz-counter').textContent.startsWith('02 /'));
   await page.waitForFunction(()=>{
    const track=document.querySelector('#cz-track').getBoundingClientRect();
    const card=document.querySelector('.cz-current').getBoundingClientRect();
    return Math.abs(track.left+track.width/2-card.left-card.width/2)<5;
   });
   await page.locator('.cz-prev').click();
   await page.waitForFunction(()=>document.querySelector('#cz-counter').textContent.startsWith('01 /'));
   await page.locator('[data-cz-filter="Bodas"]').click();
   const categories=await page.locator('[data-cz-card]:not([hidden])').evaluateAll(nodes=>nodes.map(n=>n.dataset.category));
   assert.ok(categories.length>0&&categories.every(x=>x==='Bodas'),'Filtro incorrecto');
   assert.equal(await page.locator('.cz-pause').getAttribute('aria-pressed'),'true','No se respeta movimiento reducido');
   await page.locator('[data-cz-filter="Todas"]').click();
   assert.equal(await page.locator('[data-cz-card]:not([hidden])').count(),await cards.count());
   assert.ok(await page.locator('.cz-contact').getAttribute('href').then(x=>x.startsWith('https://wa.me/')));
   const passPhotos=page.locator('#passes-rail [data-view-pass]');
   assert.ok(await passPhotos.count()>=6,'Faltan pases');
   assert.ok(await page.locator('#passes-rail').evaluate(el=>el.scrollWidth>el.clientWidth),'Carrusel de pases sin desplazamiento');
   assert.equal(await page.locator('.cz-pass-pause').getAttribute('aria-pressed'),'true');
   const passCover=await page.locator('.cz-pass-active .cz-pass-photo').boundingBox();
   assert.ok(passCover.width>=minCard,'Pase demasiado pequeño: '+passCover.width+' < '+minCard);
   assert.ok(passCover.height>passCover.width*1.4,'Pase vertical en marco horizontal');
   assert.equal(await page.locator('.cz-pass-active img').evaluate(el=>getComputedStyle(el).objectFit),'contain');
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'Desbordamiento después de la galería de pases');
   await page.locator('.cz-pass-next').click();
   await page.waitForFunction(()=>document.querySelector('#cz-pass-position').textContent.startsWith('2 /'));
   await page.waitForFunction(()=>{
    const rail=document.querySelector('#passes-rail').getBoundingClientRect(),card=document.querySelector('.cz-pass-active').getBoundingClientRect();
    return Math.abs(rail.left+rail.width/2-card.left-card.width/2)<5;
   });
   await page.locator('.cz-pass-prev').click();
   await page.waitForFunction(()=>document.querySelector('#cz-pass-position').textContent.startsWith('1 /'));
   const firstPass=await passPhotos.first().getAttribute('data-img');
   await passPhotos.first().click();
   assert.ok(await page.locator('#pass-dialog').isVisible(),'No se abrió la foto');
   assert.equal(await page.locator('#pass-dialog-image').getAttribute('src'),firstPass);
   await page.locator('#pass-view-next').click();
   assert.equal(await page.locator('#pass-dialog-image').getAttribute('src'),await passPhotos.nth(1).getAttribute('data-img'));
   await page.keyboard.press('ArrowLeft');
   assert.equal(await page.locator('#pass-dialog-image').getAttribute('src'),firstPass);
   await page.locator('#pass-dialog-close').click();
   assert.ok(!(await page.locator('#pass-dialog').isVisible()),'No se cerró la foto');
   await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
   if(width<=800){
    await page.locator('#menu-toggle').click();
    assert.ok(await page.locator('#navigation').isVisible(),'Menú móvil invisible');
    await page.locator('#menu-toggle').click();
   }
   assert.deepEqual(errors,[]);
   if(process.env.CAZAMI_SCREENSHOTS==='1')await page.screenshot({path:'qa-cazami-'+width+'.png',fullPage:true});
   console.log('QA galería OK '+name+' '+width+'px');

   // Admin: simular sesión y API; nunca escribir datos reales.
   await page.route('**/api/session',route=>route.fulfill({json:{authenticated:true,configurationRequired:false}}));
   const published=[];
   await page.route('**/api/items',async route=>{
    if(route.request().method()==='POST'){published.push(route.request().postDataJSON());return route.fulfill({status:201,json:{ok:true}});}
    return route.fulfill({json:{invitaciones:[],pases:[]}});
   });
   await page.goto(new URL('/admin/',target).href);
   await page.locator('#admin-content').waitFor({state:'visible'});
   const pasteImage=async()=>{
    await page.evaluate(()=>{
     const canvas=document.createElement('canvas');canvas.width=32;canvas.height=32;
     const ctx=canvas.getContext('2d');ctx.fillStyle='#ad7480';ctx.fillRect(0,0,32,32);
     const base64=canvas.toDataURL('image/png').split(',')[1];
     const bytes=Uint8Array.from(atob(base64),c=>c.charCodeAt(0));
     const file=new File([bytes],'captura.png',{type:'image/png'});
     const data=new DataTransfer();data.items.add(file);
     document.dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true}));
    });
   };
   await page.locator('#invite-url').fill('https://demo.example/');
   await pasteImage();
   assert.ok(await page.locator('#invite-cover-preview').isVisible());
   await page.locator('#invitation-form button[type=submit]').click();
   await page.waitForFunction(()=>document.querySelector('#admin-status').textContent.includes('guardadas'));
   assert.ok(/^data:image\//.test(published[0].cover));
   await page.locator('[data-tab="pases"]').click();
   await pasteImage();
   assert.ok(await page.locator('#pass-preview').isVisible());
   await page.locator('#pass-form button[type=submit]').click();
   await page.waitForFunction(()=>document.querySelector('#admin-status').textContent.includes('Pase guardado'));
   assert.ok(/^data:image\//.test(published[1].image));
   console.log('QA portapapeles OK '+name+' '+width+'px');

  }finally{await page.close();}
 }
}finally{await browser.close();}
}
