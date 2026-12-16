// Run after npm run build. No account, Firebase emulator or external requests.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
(async()=>{
 const browser=await chromium.launch(process.env.NONO_CHROMIUM_PATH?{executablePath:process.env.NONO_CHROMIUM_PATH}:{});
 try{
  const origin='https://nono-web.ishyun1227.workers.dev';
  for(const width of [1366,390]){
   const page=await browser.newPage({locale:'ko-KR',viewport:{width,height:840}});
   await page.route('**/*',async route=>{
    const url=new URL(route.request().url());
    if(url.origin!==origin)return route.abort();
    const file=path.join('dist',url.pathname==='/'?'index.html':url.pathname);
    try{await fs.access(file);}catch{return route.abort();}
    await route.fulfill({path:file});
   });
   await page.goto(origin);
   for(const nested of [false,true]){
    if(nested)await page.reload();
    await page.locator('#nono-workbench-nav [data-mode="practice"]').click();
    if(nested)await page.evaluate(()=>{
     // Existing local random puzzle, plus another launcher update while
     // the synchronous picker change is being delivered.
     const picker=document.querySelector('#puzzle');
     PUZZLES.push({id:'random-large-hard',generated:true,size:25,difficulty:'어려움',name:'fixture'});
     picker.add(new Option('fixture','random-large-hard'));
     picker.addEventListener('change',()=>{
      if(picker.value==='random-large-hard')window.dispatchEvent(new Event('nono:reward-policy-ready'));
     });
    });
    for(const label of ['큼','어려움','작음','보통','어려움','큼']){
     await page.locator('.nono-apple-options').getByRole('button',{name:label,exact:true}).click();
     assert.equal(await page.locator('.nono-apple-random-slot button').count(),1,width+' '+label+' nested='+nested);
     assert.equal(await page.getByRole('button',{name:'새 랜덤 퍼즐 만들기',exact:true}).count(),1);
    }
    if(nested)assert.equal(await page.locator('#puzzle').inputValue(),'random-large-hard');
   }
   await page.close();
   console.log('Solo launcher OK:',width);
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
