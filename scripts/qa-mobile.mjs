import { chromium } from 'playwright';
import assert from 'node:assert/strict';
const target=process.env.CAZAMI_QA_URL||'http://127.0.0.1:4321/';
const browser=await chromium.launch({headless:true});
try {
 for(const width of [320,375,390,430,600,768,1024,1440]){
  const page=await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce'});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  try{
   await page.goto(target,{waitUntil:'domcontentloaded'});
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
   await page.locator('.cz-next').click();
   await page.waitForFunction(()=>document.querySelector('#cz-counter').textContent.startsWith('02 /'));
   await page.locator('.cz-prev').click();
   await page.waitForFunction(()=>document.querySelector('#cz-counter').textContent.startsWith('01 /'));
   await page.locator('[data-cz-filter="Bodas"]').click();
   const categories=await page.locator('[data-cz-card]:not([hidden])').evaluateAll(nodes=>nodes.map(n=>n.dataset.category));
   assert.ok(categories.length>0&&categories.every(x=>x==='Bodas'),'Filtro incorrecto');
   assert.equal(await page.locator('.cz-pause').getAttribute('aria-pressed'),'true','No se respeta movimiento reducido');
   await page.locator('[data-cz-filter="Todas"]').click();
   assert.equal(await page.locator('[data-cz-card]:not([hidden])').count(),await cards.count());
   assert.ok(await page.locator('.cz-contact').getAttribute('href').then(x=>x.startsWith('https://wa.me/')));
   assert.ok(await page.locator('#passes-rail .pass-card').count()>=6);
   assert.deepEqual(errors,[]);
   if(process.env.CAZAMI_SCREENSHOTS==='1')await page.screenshot({path:'qa-cazami-'+width+'.png',fullPage:true});
   console.log('QA galería OK '+width+'px');
  }finally{await page.close();}
 }
}finally{await browser.close();}
