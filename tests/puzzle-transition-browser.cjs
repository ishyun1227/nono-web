/* Real built-site regression for selecting and resuming different puzzles
 * in one tab without refreshing. Independent of unrelated UI tests. */
const {chromium}=require('playwright'),path=require('node:path');
const {pathToFileURL}=require('node:url');
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.NONO_CHROMIUM_PATH?{executablePath:process.env.NONO_CHROMIUM_PATH}:{})});
 try{
  const page=await browser.newPage({viewport:{width:1280,height:850}});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
  await page.addInitScript(()=>localStorage.setItem('nono-account-intro-v1','1'));
  await page.route('**/firebase-config.js*',route=>route.fulfill({body:'window.NONO_FIREBASE_CONFIG={};',contentType:'text/javascript'}));
  await page.goto(pathToFileURL(path.resolve(__dirname,'..','dist','index.html')).href);
  await page.locator('#nono-apple-tab-select').waitFor({state:'attached'});
  const open=async(id,w,h)=>{
   // Use the same visible controls as a player, not a forced hidden selector.
   await page.locator('#nono-apple-tab-select').click();
   await page.locator('.nono-apple-size-options button').filter({hasText:w<=10?'작음':'큼'}).click();
   await page.locator('.nono-apple-level-options button').filter({hasText:id==='whale-20261204-33x22'?'미평가':'보통'}).click();
   await page.locator('.nono-apple-choice[data-puzzle-id="'+id+'"]').click();
   await page.locator('#play-alone').click();
   await page.waitForFunction(({id,w,h})=>puzzle.id===id&&
     document.querySelectorAll('#board .cells .cell').length===w*h&&gameIsOpen(),{id,w,h});
   const actual=await page.evaluate(()=>({
    cells:document.querySelectorAll('#board .cells .cell').length,
    rows:document.querySelectorAll('#board > .row-clues .row-clue').length,
    cols:document.querySelectorAll('#board > .col-clues .col-clue').length
   }));
   if(actual.cells!==w*h||actual.rows!==h||actual.cols!==w)throw Error('Wrong board: '+id+' '+JSON.stringify(actual));
  };
  // Switching from a 10×10 to the rectangular whale must not rely on reload.
  // Also exercise a delayed hidden picker event while the whale is active.
  await open('cat10',10,10);
  await page.evaluate(()=>paint(0,'1',false));
  await page.evaluate(()=>leaveGame());
  await open('whale-20261204-33x22',33,22);
  await page.evaluate(()=>{
   paint(0,'2',false);
   const picker=document.getElementById('puzzle');
   picker.value='cat10';picker.dispatchEvent(new Event('change',{bubbles:true}));
   window.dispatchEvent(new Event('nono:reward-policy-ready'));
  });
  const active=await page.evaluate(()=>({id:puzzle.id,n:board.length,first:board[0],
   cells:document.querySelectorAll('#board .cells .cell').length,picker:document.getElementById('puzzle').value}));
  if(active.picker!=='whale-20261204-33x22'||active.id!=='whale-20261204-33x22'||active.n!==726||active.cells!==726||active.first!=='2')
   throw Error('Delayed home selection corrupted the active whale: '+JSON.stringify(active));
  await page.evaluate(()=>leaveGame());
  // A pagehide while browsing must never overwrite cat10 with whale's board.
  await page.evaluate(()=>window.dispatchEvent(new Event('pagehide')));
  const saved=await page.evaluate(()=>['cat10','whale-20261204-33x22'].map(id=>{
   const raw=JSON.parse(localStorage.getItem('nono-web-puzzle-v1:'+id));
   return [raw.board.length,raw.board[0]];
  }));
  if(JSON.stringify(saved)!==JSON.stringify([[100,'1'],[726,'2']]))
   throw Error('Puzzle progress was written under the wrong ID: '+JSON.stringify(saved));
  await page.evaluate(()=>{setMode('race');setMode('practice');});
  await page.locator('.nono-resume-card[data-nono-resume-puzzle-id="whale-20261204-33x22"] .nono-resume-continue').click();
  const resumed=await page.evaluate(()=>({id:puzzle.id,n:board.length,first:board[0]}));
  if(resumed.id!=='whale-20261204-33x22'||resumed.n!==726||resumed.first!=='2')
   throw Error('Whale resume opened a different puzzle: '+JSON.stringify(resumed));
  // A pending random request must not replace a chosen/active whale even
  // when it resolves after the player leaves the random-generation panel.
  await page.evaluate(()=>leaveGame());
  await page.locator('#nono-apple-tab-random').click();
  await page.evaluate(()=>{
   const api=window.NONO_RANDOM_ALLOCATION;
   // Replace the frozen API object with a controlled delayed response.
   window.NONO_RANDOM_ALLOCATION={...api,choose:()=>new Promise(resolve=>{window.releaseRandom=()=>resolve({source:'local',puzzle:PUZZLES.find(p=>p.id==='rocket10')});})};
  });
  await page.locator('.nono-apple-random-generate').click();
  await page.waitForFunction(()=>typeof window.releaseRandom==='function');
  await open('whale-20261204-33x22',33,22);
  await page.evaluate(()=>window.releaseRandom());
  await page.waitForTimeout(150);
  const afterRandom=await page.evaluate(()=>({id:puzzle.id,n:board.length}));
  if(afterRandom.id!=='whale-20261204-33x22'||afterRandom.n!==726)
   throw Error('Delayed random request replaced the whale: '+JSON.stringify(afterRandom));
  // Exact ID lookup at game launch even if a change event was missed.
  await page.evaluate(()=>leaveGame());
  await page.evaluate(async()=>{
   document.getElementById('puzzle').value='rocket10';
   await startAlone();
  });
  if(await page.evaluate(()=>puzzle.id)!=='rocket10')throw Error('Launch used a stale ID');
  await page.evaluate(()=>leaveGame());
  console.log('PASS same-tab cat/whale/rocket transitions, delayed selection, separate saves and exact resume ID');

  if(errors.length)throw Error('Page errors: '+errors.join(' | '));
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
