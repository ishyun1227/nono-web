'use strict';
// Exercise the actual random launcher in two browser accounts. Never use a live Firebase project.
const {chromium}=require('playwright');
const {initializeTestEnvironment}=require('@firebase/rules-unit-testing');
const {ref,set}=require('firebase/database');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const assert=require('node:assert/strict');
(async()=>{
 console.log('Starting emulator-backed browser test');
 const env=await initializeTestEnvironment({projectId:'demo-nono',database:{
  host:'127.0.0.1',port:9000,rules:fs.readFileSync('database.rules.json','utf8')
 }});
 let browser,server;
 try{
  console.log('Emulator rules loaded');
  await env.clearDatabase();
  const seedId='random-match-fixture-100';
  await env.withSecurityRulesDisabled(async context=>{
   await set(ref(context.database(),'randomPuzzleBank/10_보통/'+seedId),
    {id:seedId,version:6,size:10,difficulty:'보통',seed:100,verified:true});
  });
  console.log('Random bank fixture seeded');
  const root=path.resolve('dist');
  server=http.createServer((req,res)=>{
   const name=new URL(req.url,'http://localhost').pathname;
   if(name==='/firebase-config.js'){
    res.writeHead(200,{'Content-Type':'text/javascript'});
    return res.end("window.NONO_FIREBASE_CONFIG={apiKey:'demo-key',projectId:'demo-nono',databaseURL:'https://demo-nono.firebaseio.com',appId:'demo'};window.NONO_FIREBASE_EMULATORS=true;");
   }
   const target=path.resolve(root,'.'+(name==='/'?'/index.html':name));
   if(!target.startsWith(root+path.sep))return res.writeHead(403).end();
   const types={'.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.wasm':'application/wasm'};
   fs.readFile(target,(err,data)=>res.writeHead(err?404:200,{'Content-Type':types[path.extname(target)]||'text/html'}).end(err?'missing':data));
  });
  await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
  browser=await chromium.launch({headless:true,...(process.env.NONO_CHROMIUM_PATH?{executablePath:process.env.NONO_CHROMIUM_PATH}:{})});
  const [a,b]=await Promise.all([browser.newContext(),browser.newContext()].map(async pending=>{
   const ctx=await pending;
   await ctx.addInitScript(()=>{window.NONO_COOP_PREVIEW=true;localStorage.setItem('nono-account-intro-v1','1');});
   await ctx.route(/https:\/\/www\.gstatic\.com\/firebasejs\/[\d.]+\/firebase-[\w-]+\.js/,route=>
    route.fulfill({path:path.resolve('node_modules/firebase',route.request().url().split('/').pop()),contentType:'text/javascript'}));
   const page=await ctx.newPage();page.setDefaultTimeout(20000);
   page.on('pageerror',e=>console.error('Browser error:',e.message));
   page.on('console',m=>{if(m.type()==='error'||m.type()==='warning')console.error('Browser:',m.text());});
   await page.goto('http://127.0.0.1:'+server.address().port);
   return page;
  }));
  for(const [p,user] of [[a,'host'],[b,'guest']]){
   await p.waitForFunction(()=>window.NONO_AUTH_READY_DETAIL?.auth);
   await p.evaluate(async user=>{
    const {auth,sdk}=window.NONO_AUTH_READY_DETAIL;
    await sdk.createUserWithEmailAndPassword(auth,user+'@example.invalid','only-for-local-emulator');
   },user);
   await p.waitForFunction(()=>window.NONO_ACCOUNT?.isSignedIn()===true);
  }
  async function openRandom(p,m){
   await p.locator('[data-mode="'+m+'"]').first().click();
   await p.locator('button[data-room-intent="create"]').click();
   await p.locator('.nono-apple-size-options button').nth(0).click();
   await p.locator('.nono-apple-level-options button').nth(1).click();
   assert.match(await p.locator('.nono-apple-random-summary').innerText(),/작음.*보통/);
   await p.locator('#nono-random-quick-match').waitFor();
  }
  // Reuse a real public race for the selected random size group and difficulty.
  await Promise.all([openRandom(a,'race'),openRandom(b,'race')]);
  await a.locator('#nono-random-quick-match').click();
  await a.setViewportSize({width:390,height:844});
  await a.waitForFunction(()=>randomWait?.code&&mode==='practice'&&gameIsOpen()&&puzzle.id!==randomWait.puzzleId);
  const room=await a.evaluate(()=>randomWait.code);
  assert.equal(new URL(a.url()).searchParams.has('room'),false);
  const soloId=await a.evaluate(()=>puzzle.id);
  await a.locator('#board .cell').nth(0).click();
  await a.waitForFunction(()=>board[0]==='1');
  await a.locator('#random-wait-cancel').waitFor();
  assert.equal(await a.evaluate(()=>document.documentElement.scrollWidth),390);
  // The public waiting room is joinable while its host is actively playing solo.
  await b.waitForFunction(code=>Boolean(publicRooms[code]),room);
  await b.evaluate(()=>{window.originalAllocator=window.NONO_RANDOM_ALLOCATION;window.NONO_RANDOM_ALLOCATION=Object.freeze({...window.NONO_RANDOM_ALLOCATION,
     choose(){throw Error('Matching should join before allocating a new puzzle');}
  });});
  await b.locator('#nono-random-quick-match').click();
  await b.waitForURL(/room=/);
  await b.evaluate(()=>{window.NONO_RANDOM_ALLOCATION=window.originalAllocator;});
  assert.equal(new URL(b.url()).searchParams.get('room'),room);
  await a.locator('#random-wait-join').waitFor();
  await a.waitForFunction(()=>mode==='practice'&&board[0]==='1');
  await a.locator('#random-wait-join').click();
  await a.waitForURL(/room=/);
  assert.equal(new URL(a.url()).searchParams.get('room'),room);
  await b.locator('#start-race').waitFor();
  assert.equal(await b.locator('#start-race').innerText(),'수락');
  assert.equal(await b.evaluate(()=>meta.status),'lobby');
  await b.locator('#start-race').click();
  const saved=await a.evaluate(id=>JSON.parse(storage.getItem('nono-web-puzzle-v1:'+id)),soloId);
  assert.equal(saved.board[0],'1');
  for(const p of [a,b])await p.waitForFunction(()=>meta?.status==='playing'&&raceStates[currentId()]&&!startingRace&&!settingBoard);
  const identity=p=>p.evaluate(()=>({id:puzzle.id,rows:puzzle.rows,cols:puzzle.cols,startedAt:meta.startedAt,slot:mySlot}));
  const h=await identity(a),g=await identity(b);
  assert.equal(h.id,seedId);assert.notEqual(h.slot,g.slot);delete h.slot;delete g.slot;assert.deepEqual(h,g);
  await a.evaluate(()=>{
   const solution=window.NONO_RANDOM_PUZZLES.answerFor(meta.randomSpec);
   for(let i=0;i<solution.length;i++)if(solution[i]==='1')paint(i,'1',true);
  });
  await a.waitForFunction(()=>finished&&finishedAt>0);
  await b.waitForFunction(()=>Object.values(raceStates).some(s=>s.finishedAt>0));
  console.log('PASS random quick race: same clues and start time, matching instead of regenerating, winner visible on both clients');
  await Promise.all([a.evaluate(()=>leaveGame()),b.evaluate(()=>leaveGame())]);
  await a.locator('[data-nono-resume-puzzle-id="'+soloId+'"] .nono-resume-continue').click();
  await a.waitForFunction(id=>gameIsOpen()&&mode==='practice'&&puzzle.id===id&&board[0]==='1',soloId);
  await a.evaluate(()=>leaveGame());
  await env.clearDatabase();
  const coopId='random-match-fixture-101';
  await env.withSecurityRulesDisabled(async context=>{
   await set(ref(context.database(),'randomPuzzleBank/10_보통/'+coopId),
    {id:coopId,version:6,size:10,difficulty:'보통',seed:101,verified:true});
  });
  await Promise.all([openRandom(a,'race'),openRandom(b,'race')]);
  await a.locator('#nono-random-quick-match').click();
  await a.waitForFunction(()=>randomWait?.code&&mode==='practice'&&gameIsOpen());
  const canceledAfterJoin=await a.evaluate(()=>randomWait.code);
  await b.waitForFunction(code=>Boolean(publicRooms[code]),canceledAfterJoin);
  await b.locator('#nono-random-quick-match').click();
  await b.waitForURL(/room=/);
  await a.locator('#random-wait-join').waitFor();
  await a.locator('#random-wait-cancel').click();
  await b.waitForFunction(()=>!roomCode&&!gameIsOpen());
  await a.evaluate(()=>leaveGame());
  console.log('PASS waiting race cancellation: opponent returns home rather than waiting in a closed lobby');
  await Promise.all([openRandom(a,'race'),openRandom(b,'race')]);
  await a.locator('#nono-random-quick-match').click();
  await a.waitForFunction(()=>randomWait?.code&&mode==='practice'&&gameIsOpen());
  const timedRoom=await a.evaluate(()=>randomWait.code);
  await b.waitForFunction(code=>Boolean(publicRooms[code]),timedRoom);
  await b.locator('#nono-random-quick-match').click();
  await b.waitForURL(/room=/);
  await b.locator('#start-race').click();
  assert.equal(await b.evaluate(()=>meta.status),'lobby');
  await b.waitForFunction(()=>!roomCode&&!gameIsOpen(),null,{timeout:25000});
  assert.equal(await a.evaluate(()=>randomWait?.code&&mode==='practice'&&gameIsOpen()),true);
  await a.evaluate(()=>leaveGame());
  console.log('PASS race confirmation expiry: one acceptance does not start, solo remains queued');
  await Promise.all([openRandom(a,'coop'),openRandom(b,'coop')]);
  // Cancel while playing: remove the listing and preserve the live solo board.
  await a.locator('#nono-random-quick-match').click();
  await a.waitForFunction(()=>randomWait?.code&&gameIsOpen()&&mode==='practice');
  const canceledRoom=await a.evaluate(()=>randomWait.code);
  await b.waitForFunction(code=>Boolean(publicRooms[code]),canceledRoom);
  await a.locator('#board .cell').nth(0).click();
  await a.locator('#random-wait-cancel').click();
  await b.waitForFunction(code=>!publicRooms[code],canceledRoom);
  assert.equal(await a.evaluate(()=>gameIsOpen()&&mode==='practice'&&board[0]==='1'),true);
  await a.evaluate(()=>leaveGame());
  await openRandom(a,'coop');
  await a.locator('#nono-random-quick-match').click();
  await a.waitForFunction(()=>randomWait?.code&&gameIsOpen()&&mode==='practice');
  const sharedRoom=await a.evaluate(()=>randomWait.code);
  await b.waitForFunction(code=>Boolean(publicRooms[code]),sharedRoom);
  await b.locator('#nono-random-quick-match').click();await b.waitForURL(/room=/);
  assert.equal(new URL(b.url()).searchParams.get('room'),sharedRoom);
  await a.waitForURL(/room=/);
  assert.equal(new URL(a.url()).searchParams.get('room'),sharedRoom);
  assert.equal(await a.locator('#random-wait-join').isVisible(),false);
  assert.equal((await identity(b)).id,coopId);
  const black=await a.evaluate(()=>Array.from(window.NONO_RANDOM_PUZZLES.answerFor(meta.randomSpec)).flatMap((v,i)=>v==='1'?[i]:[]));
  await Promise.all([a.evaluate(i=>paint(i,'1',true),black[0]),b.evaluate(i=>paint(i,'1',true),black[1])]);
  for(const p of [a,b])await p.waitForFunction(ix=>ix.every(i=>board[i]==='1'),black.slice(0,2));
  await b.reload();
  await b.waitForFunction(ix=>roomCode&&ix.every(i=>board?.[i]==='1'),black.slice(0,2));
  await a.evaluate(ix=>ix.forEach(i=>paint(i,'1',true)),black.slice(2));
  for(const p of [a,b])await p.waitForFunction(()=>finished&&finishedAt>0);
  for(const p of [a,b])await p.waitForFunction(async code=>{
   const event=(await get(ref(database,'recentCompletions/coop-'+code))).val();
   return event?.mode==='coop'&&event.roomCode===code&&event.puzzleId===puzzle.id;
  },sharedRoom);
  console.log('PASS random quick co-op: same room, shared input, rejoin, completion and one shared feed record');
  // Opt in to the live site's release scope on this isolated, unsigned-in context.
  const preview=await browser.newContext({viewport:{width:390,height:844}});
  await preview.addInitScript(()=>{window.NONO_COOP_PREVIEW=true;localStorage.setItem('nono-account-intro-v1','1');});
  await preview.route(/https:\/\/www\.gstatic\.com\/firebasejs\/[\d.]+\/firebase-[\w-]+\.js/,route=>route.fulfill({path:path.resolve('node_modules/firebase',route.request().url().split('/').pop()),contentType:'text/javascript'}));
  const p=await preview.newPage();
  await p.goto('http://127.0.0.1:'+server.address().port);
  await p.locator('#nono-random-quick-match').waitFor();
  assert.equal(await p.locator('body').getAttribute('data-nono-release'),'coop-preview');
  for(const selector of ['[data-mode="record"]','#nono-community-tab','#nono-shop-tab-top','#nono-theme-open','#nono-apple-tab-select']){
   assert.equal(await p.locator(selector).first().isVisible(),false,selector+' must remain hidden');
  }
  for(const [m,title] of [['practice','랜덤 싱글'],['race','랜덤 대결'],['coop','랜덤 협동']]){
   const tab=p.locator('#nono-workbench-nav [data-mode="'+m+'"]');
   await tab.click();
   assert.equal(await tab.getAttribute('aria-pressed'),'true');
   assert.equal(await p.locator('#setup-heading').innerText(),title);
   assert.equal(await p.locator('#nono-apple-panel-select').isVisible(),false);
   const quick=p.locator('#nono-random-quick-match');
   assert.equal(await quick.isVisible(),m!=='practice');
   if(m!=='practice'){
    const button=await quick.boundingBox(),options=await p.locator('.nono-apple-options').boundingBox();
    assert(button&&options&&button.y+button.height<=options.y,'Quick match should sit above the puzzle options');
   }
  }
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),390);
  await p.locator('#nono-workbench-nav [data-mode="practice"]').click();
  const soloStart=p.getByRole('button',{name:'새 랜덤 퍼즐 만들기',exact:true});
  // Changing the filter may update the underlying fixed-puzzle picker.
  // Its synchronous change event used to append a second random button.
  for(const [kind,values] of [['level',['쉬움','보통','어려움','보통']],['size',['중간','큼','작음']]]){
   for(const label of values){
    await p.locator('.nono-apple-'+kind+'-options').getByRole('button',{name:label,exact:true}).click();
    assert.equal(await soloStart.count(),1,'Random solo button must stay unique after selecting '+label);
   }
  }
  await soloStart.click();
  await p.waitForFunction(()=>gameIsOpen()&&mode==='practice'&&/^random-/.test(puzzle.id));
  await p.evaluate(()=>leaveGame());
  assert.equal(await p.locator('#setup-heading').innerText(),'랜덤 싱글');
  await p.locator('#nono-workbench-nav [data-mode="coop"]').click();
  await p.locator('button[data-room-intent="join"]').click();
  await p.locator('#public-lobby-code').waitFor();
  assert.equal(await p.locator('#nono-random-quick-match').isVisible(),false);
  await p.locator('button[data-room-intent="create"]').click();
  await p.locator('#nono-random-quick-match').waitFor();
  await fs.promises.mkdir('test-results',{recursive:true});
  await p.screenshot({path:'test-results/random-coop-mobile.png',fullPage:true});
  await p.setViewportSize({width:1440,height:900});
  await p.screenshot({path:'test-results/random-coop-desktop.png',fullPage:true});
  console.log('PASS random-only release: three launch modes, solo starts, match and invite visible, unavailable menus hidden');
 }finally{
  await browser?.close();
  if(server)await new Promise(ok=>server.close(ok));
  await env.cleanup();
 }
})().catch(e=>{console.error(e);process.exitCode=1;});
