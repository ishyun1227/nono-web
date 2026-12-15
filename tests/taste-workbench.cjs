/* Real Chromium integration checks for the built game. Firebase is tested separately in emulators. */
const {chromium}=require('playwright');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../dist'),out=path.resolve(__dirname,'../test-results/taste');
fs.mkdirSync(out,{recursive:true});
const results=[];
const server=http.createServer((req,res)=>{
 const url=new URL(req.url,'http://localhost');const file=path.join(root,url.pathname==='/'?'index.html':url.pathname);
 if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return;}
 res.setHeader('Content-Type',({'.js':'text/javascript','.css':'text/css','.html':'text/html','.svg':'image/svg+xml','.wasm':'application/wasm'})[path.extname(file)]||'application/octet-stream');
 fs.readFile(file,(e,b)=>{res.statusCode=e?404:200;res.end(e?'Not found':b)});
});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({headless:true,...(process.env.NONO_CHROMIUM_PATH?{executablePath:process.env.NONO_CHROMIUM_PATH}:{})});
 try{
  const context=await browser.newContext({hasTouch:true});
  await context.route('**/firebase-config.js',r=>r.fulfill({body:'window.NONO_FIREBASE_CONFIG={};',contentType:'text/javascript'}));
  await context.addInitScript(()=>localStorage.setItem('nono-account-intro-v1','1'));
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
  for(const [width,height] of [[1440,900],[1024,768],[768,1024],[390,844],[320,740]]){
   await page.setViewportSize({width,height});await page.goto(url);await page.locator('#nono-apple-tab-select').waitFor({state:'attached'});
   const state=await page.evaluate(()=>{
    const box=s=>{const e=document.querySelector(s),r=e.getBoundingClientRect();return {x:r.x,y:r.y,right:r.right,bottom:r.bottom,width:r.width,height:r.height}};
    return {width:innerWidth,scrollWidth:document.documentElement.scrollWidth,nav:box('#nono-workbench-nav'),setup:box('#setup'),start:box('#play-alone'),resume:box('#nono-resume-view'),support:box('#nono-workbench-support'),ad:box('#nono-ad-sidebar'),choices:document.querySelectorAll('.nono-apple-choice[data-puzzle-id]').length};
   });
   assert.ok(state.scrollWidth<=width+1,'horizontal overflow '+JSON.stringify(state));
   assert.ok(state.choices>0,'real puzzle choices missing');
   assert.equal(await page.locator('#nono-resume-view').isVisible(),false,'empty resume section must not occupy the launcher');
   assert.equal(await page.locator('#nono-apple-tab-select').getAttribute('aria-selected'),'true');
   assert.equal(await page.locator('#nono-apple-tab-random').count(),1);
   assert.equal(await page.locator('.nono-apple-option').count(),8);
   assert.equal(await page.locator('.nono-apple-matrix').count(),0,'4x4 matrix must be removed');
   assert.equal(await page.locator('#home-view .nono-replay-recent').count(),0,'old Recent Plays section must not be mounted in home');
   if(width>=1200)assert.ok(state.nav.right<=state.setup.x&&state.setup.right<=state.support.x,'desktop hierarchy');
   assert.ok(state.start.width<210,'start action must not be full-width '+JSON.stringify(state.start));
   await page.screenshot({path:path.join(out,'home-'+width+'.png'),fullPage:true});results.push({check:'home',...state});
  }
  await page.setViewportSize({width:1440,height:900});
  assert.equal(await page.locator('.nono-apple-size-options button').count(),4);
  assert.equal(await page.locator('.nono-apple-level-options button').count(),4);
  assert.equal(await page.locator('#setup').getByText('미평가',{exact:true}).count(),0);
  await page.locator('.nono-apple-size-options button').nth(1).click();
  await page.locator('.nono-apple-level-options button').nth(2).click();
  assert.equal(await page.locator('.nono-apple-option.is-current').count(),2);
  assert.match(await page.locator('.nono-apple-current-filter').textContent(),/중간 · 어려움/);
  await page.click('#nono-apple-tab-random');
  assert.equal(await page.locator('#nono-apple-tab-random').getAttribute('aria-selected'),'true');
  assert.equal(await page.locator('#nono-apple-panel-select').isVisible(),false);
  assert.equal(await page.locator('#nono-apple-panel-random').isVisible(),true);
  assert.match(await page.locator('.nono-apple-random-summary').textContent(),/중간 · 어려움/);
  assert.ok(await page.locator('.nono-apple-random-generate').isVisible());
  await page.click('#nono-apple-tab-select');
  assert.equal(await page.locator('#nono-apple-panel-select').isVisible(),true);
  assert.equal(await page.locator('#nono-apple-panel-random').isVisible(),false);
  assert.match(await page.locator('.nono-apple-current-filter').textContent(),/중간 · 어려움/);
  await page.locator('.nono-apple-size-options button').nth(0).click();
  await page.locator('.nono-apple-level-options button').nth(0).click();
  assert.ok(await page.locator('.nono-apple-choice[data-puzzle-id="heart5"]').isVisible());
  await page.locator('.nono-apple-level-options button').nth(1).click();
  assert.match(await page.locator('.nono-apple-points').innerText(),/30\s*P/);
  await page.locator('.nono-apple-level-options button').nth(0).click();
  await page.locator('.nono-apple-choice[data-puzzle-id="heart5"]').click();await page.click('#play-alone');
  await page.locator('#board .cell').first().waitFor({state:'visible'});
  await page.locator('#board .cell').first().click();
  assert.equal(await page.evaluate(()=>board[0]),'1');
  await page.click('#undo');assert.equal(await page.evaluate(()=>board[0]),'0');
  await page.click('#redo');assert.equal(await page.evaluate(()=>board[0]),'1');
  for(const [width,height] of [[1440,900],[1024,768],[768,1024],[390,844]]){
   await page.setViewportSize({width,height});await page.waitForTimeout(400);
   const geom=await page.evaluate(()=>{
    const box=e=>{if(!e)return null;const r=e.getBoundingClientRect();return {x:r.x,y:r.y,right:r.right,bottom:r.bottom,width:r.width,height:r.height}};
    const pad=document.querySelector('#nono-mobile-pad');
    const targets=pad&&!pad.hidden?[...pad.querySelectorAll('.nono-dpad,.nono-pad-actions,#nono-absolute-pad')].map(box).filter(r=>r.width&&r.height):[];
    return {width:innerWidth,height:innerHeight,scrollHeight:document.documentElement.scrollHeight,scrollWidth:document.documentElement.scrollWidth,board:box(document.querySelector('#board')),hint:box(document.querySelector('#nono-hint-action')),pad:targets.length?{y:Math.min(...targets.map(r=>r.y)),height:Math.max(...targets.map(r=>r.height)),targets}:null};
   });
   assert.ok(geom.scrollWidth<=width+1,'play width overflow');
   if(width===390){assert.ok(geom.hint.y>=geom.board.bottom,'hint overlaps puzzle '+JSON.stringify(geom));assert.ok(geom.scrollHeight<=height+1,'mobile play scroll '+JSON.stringify(geom));if(geom.pad?.height)assert.ok(geom.board.bottom<=geom.pad.y+1,'pad overlaps board '+JSON.stringify(geom));}
   await page.screenshot({path:path.join(out,'play-'+width+'.png')});results.push({check:'play',...geom});
  }
  await page.click('#leave-game');
  await page.locator('.nono-resume-continue').first().waitFor();
  assert.ok(await page.locator('#nono-resume-view').isVisible(),'resume becomes visible with saved moves');
  assert.ok(await page.locator('#nono-resume-view').evaluate(el=>el.getBoundingClientRect().bottom<=document.querySelector('#setup').getBoundingClientRect().top+1),'resume appears above new puzzle');
  assert.ok(await page.locator('.nono-apple-resume-preview[aria-label="저장된 실제 퍼즐 진행 상태"]').first().isVisible(),'real saved cells preview');
  await page.reload();
  await page.locator('.nono-resume-continue').first().click();assert.equal(await page.evaluate(()=>board[0]),'1');
  results.push({check:'paint, undo, redo, persist, reload, resume',passed:true});await page.click('#leave-game');
  for(const mode of ['race','coop','practice']){
   await page.click('[data-mode="'+mode+'"]');assert.equal(await page.locator('[data-mode="'+mode+'"]').getAttribute('aria-pressed'),'true');
  }
  await page.click('#nono-community-tab');await page.locator('#nono-community-title').waitFor({state:'visible'});
  assert.ok(await page.locator('.nono-social-privacy .nono-social-public-control').isVisible(),'replay sharing control moved into NONOgram');
  assert.equal(await page.locator('.nono-social-privacy input[type="checkbox"]').count(),1,'privacy setting survives removal of home replay panel');
  await page.getByRole('tab',{name:'랭킹'}).click();
  await page.getByRole('button',{name:'기록 경쟁 시작'}).first().click();
  assert.equal(await page.locator('[data-mode="record"]').getAttribute('aria-pressed'),'true');
  await page.click('[data-mode="practice"]');
  await page.click('#nono-community-tab');await page.locator('#nono-community-title').waitFor({state:'visible'});await page.keyboard.press('Escape');
  await page.click('#profile-button');await page.locator('.nono-account-panel').waitFor({state:'visible'});assert.equal(await page.locator('.shell').evaluate(e=>e.inert),true);await page.click('.nono-account-close');assert.equal(await page.locator('.shell').evaluate(e=>e.inert),false);
  await page.click('#nono-attendance-claim');assert.equal(await page.evaluate(()=>NONO_DAILY_REWARDS.getSnapshot().points),20);assert.equal(await page.evaluate(()=>NONO_DAILY_REWARDS.claimAttendance()),false);
  results.push({check:'all modes, community, account, attendance duplicate guard',passed:true});
  await page.click('#nono-shop-tab-top');await page.locator('#nono-theme-overlay').waitFor({state:'visible'});
  for(const theme of ['aurora','pastel','retro','forest','arcade','library','enchanted','cosmos','terminal','neon']){
   await page.locator('[data-theme-id="'+theme+'"]').click();assert.equal(await page.locator('body').getAttribute('data-nono-theme'),theme);
  }
  await page.click('#nono-theme-use');assert.ok(await page.locator('#nono-workbench-nav .mode-select').isVisible());
  results.push({check:'all ten themes and default navigation restored',passed:true});
  await page.locator('.nono-apple-size-options button').nth(0).click();await page.locator('.nono-apple-level-options button').nth(0).click();await page.click('#nono-apple-tab-random');await page.locator('.nono-apple-random-generate').click();
  await page.locator('#board .cell').first().waitFor({state:'visible',timeout:90000});
  assert.ok(await page.evaluate(()=>puzzle.generated===true));results.push({check:'random generation starts real game',passed:true});await page.click('#leave-game');
  // Exercise the actual six controller surfaces on both ordinary and dense grids.
  for(const inputMode of ['fixed','trackpad','minimap','smartTrackpad','smartMinimap','smartHybrid']){
   await page.evaluate(mode=>localStorage.setItem('nono-input-settings-v1',JSON.stringify({mode,size:150})),inputMode);
   await page.reload();
   for(const [group,id] of [['작음','cat10'],['큼','vox_crabino_front']]){
    const row=group==='작음'?0:2;
    await page.locator('.nono-apple-size-options button').nth(row).click();
    await page.locator('.nono-apple-level-options button').nth(1).click();
    await page.locator('.nono-apple-choice[data-puzzle-id="'+id+'"]').click();await page.click('#play-alone');
    await page.locator('#board .cell').first().waitFor();await page.waitForTimeout(500);
    const bounds=await page.evaluate(()=>{
     const grid=document.querySelector('#board').getBoundingClientRect();
     const controls=[...document.querySelectorAll('#nono-mobile-pad .nono-dpad,#nono-mobile-pad .nono-pad-actions,#nono-absolute-pad,#nono-floating-zone,#nono-smart-edge-rail,#nono-hint-action,#nono-board-zoom')]
      .filter(e=>getComputedStyle(e).display!=='none'&&e.getBoundingClientRect().width>0)
      .map(e=>({id:e.id||e.className,rect:e.getBoundingClientRect().toJSON()}));
     return {grid:grid.toJSON(),controls,height:innerHeight,scroll:document.documentElement.scrollHeight};
    });
    assert.ok(bounds.scroll<=bounds.height+1,inputMode+' document scroll');
    for(const c of bounds.controls)assert.ok(c.rect.top>=bounds.grid.bottom-1,inputMode+' '+id+' overlaps '+JSON.stringify(c));
    assert.ok(await page.locator('#leave-game').isVisible());
    await page.screenshot({path:path.join(out,'mobile-'+inputMode+'-'+id+'.png')});
    results.push({check:'mobile controller',inputMode,puzzle:id,...bounds});await page.click('#leave-game');
   }
  }
  // Keep a structural script pending and make sure the page is not covered.
  let unblock,seen;
  const blocked=new Promise(resolve=>{seen=resolve});
  const gate=new Promise(resolve=>{unblock=resolve});
  await page.route('**/apple-home.js*',async route=>{seen();await gate;await route.continue()});
  const navigation=page.goto(url,{waitUntil:'load'});
  try{
   await blocked;
   await page.locator('#home-view').waitFor({state:'visible',timeout:4000});
   await page.locator('.topbar').waitFor({state:'visible',timeout:4000});
   assert.doesNotMatch(await page.locator('body').evaluate(e=>getComputedStyle(e,'::before').content),/퍼즐 화면 준비 중|화면을 불러오는 중/);
  }finally{unblock();}
  await navigation;
  await page.locator('#nono-apple-tab-select').waitFor({state:'attached'});
  assert.ok(await page.locator('#nono-workbench-nav .mode-select').isVisible());
  results.push({check:'home stays visible while launcher script is pending',passed:true});
  assert.deepEqual(errors,[],'browser errors');
  fs.writeFileSync(path.join(out,'results.json'),JSON.stringify({passed:true,results,errors},null,2));
  console.log(JSON.stringify({passed:true,checks:results.length,artifacts:out}));
 }finally{await browser.close();server.close()}
})().catch(e=>{fs.writeFileSync(path.join(out,'failure.json'),JSON.stringify({error:e.stack,results},null,2));console.error(e);server.close();process.exitCode=1});
