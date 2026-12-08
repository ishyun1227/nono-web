const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
async function run(){
 const browser=await chromium.launch({headless:true,...(process.env.BROWSER_CHANNEL?{channel:process.env.BROWSER_CHANNEL}:{}),...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
 try{
  const page=await browser.newPage({viewport:{width:1280,height:900}});
  await page.route('**/firebase-config.js',route=>route.fulfill({body:'window.NONO_FIREBASE_CONFIG={};',contentType:'text/javascript'}));
  await page.goto(pathToFileURL(path.resolve(__dirname,'../dist/index.html')).href);
  await page.locator('#nono-open-settings').waitFor();
  await page.evaluate(async()=>{setMode('practice');const picker=document.getElementById('puzzle');picker.value='trial_rabbit_53x73';picker.dispatchEvent(new Event('change',{bubbles:true}));await startAlone();});
  await page.waitForFunction(()=>document.querySelector('#board').dataset.fitCellSize);
  await page.locator('#board').focus();
  const state=()=>page.evaluate(()=>{
   const grid=document.querySelector('#board'),cell=grid.querySelector('.cells'),r=grid.querySelector('.row-clues'),c=grid.querySelector('.col-clues');
   const rect=e=>{const v=e.getBoundingClientRect();return {x:v.x,y:v.y,right:v.right,bottom:v.bottom,w:v.width,h:v.height}};
   const cells=[...cell.children],n=puzzle.size,h=puzzle.height||n;
   return {index:selected,n,h,grid:rect(grid),cells:rect(cell),row:rect(r),col:rect(c),
    right:grid.classList.contains('nono-clues-right'),bottom:grid.classList.contains('nono-clues-bottom'),
    majorRight:grid.classList.contains('nono-major-right'),majorBottom:grid.classList.contains('nono-major-bottom'),
    columns:cells.slice(0,n).flatMap((e,i)=>e.classList.contains('nono-lines-bold')?[i+1]:[]),
    rows:Array.from({length:h},(_,i)=>i).filter(i=>cells[i*n].classList.contains('nono-lines-bottom')).map(i=>i+1),
    cellSize:grid.dataset.fitCellSize,board:board.join(''),hints:[...r.children,...c.children].map(e=>e.textContent),
    offscreen:[...grid.querySelectorAll('.row-clue span,.col-clue span')].filter(e=>{let v=e.getBoundingClientRect();return v.left<-.5||v.top<-.5||v.right>innerWidth+.5||v.bottom>innerHeight+.5}).length};
  });
  const move=async(key,count=1)=>{for(let i=0;i<count;i++)await page.keyboard.press(key);};
  const near=(a,b)=>assert.ok(Math.abs(a-b)<2,`${a} != ${b}`);
  const lines=(n,reverse)=>Array.from({length:n-1},(_,i)=>i+1).filter(i=>(reverse?n-i:i)%5===0);
  const base=await state();
  assert.deepEqual(base.columns,lines(53,false));assert.deepEqual(base.rows,lines(73,false));
  await move('Shift+ArrowRight',7);
  const right=await state();
  assert.equal(right.index,35);assert.equal(right.right,true);assert.equal(right.bottom,false);
  assert.equal(right.majorRight,true);assert.equal(right.majorBottom,false);
  assert.deepEqual(right.columns,lines(53,true));assert.deepEqual(right.rows,lines(73,false));
  near(right.cells.right,right.row.x);near(right.cells.x,base.cells.x-base.row.w);
  await move('Shift+ArrowDown',10);
  const both=await state();
  assert.equal(both.index,50*53+35);assert.equal(both.right,true);assert.equal(both.bottom,true);
  assert.deepEqual(both.rows,lines(73,true));assert.deepEqual(both.columns,lines(53,true));
  near(both.cells.bottom,both.col.y);near(both.cells.y,base.cells.y-base.col.h);
  near(both.grid.w,base.grid.w);near(both.grid.h,base.grid.h);assert.equal(both.cellSize,base.cellSize);
  assert.equal(both.offscreen,0);assert.deepEqual(both.hints,base.hints);assert.equal(both.board,base.board);
  await move('Shift+ArrowLeft');
  const bottom=await state();assert.equal(bottom.right,false);assert.equal(bottom.bottom,true);assert.deepEqual(bottom.columns,lines(53,false));assert.deepEqual(bottom.rows,lines(73,true));
  await move('Shift+ArrowUp');
  const normal=await state();assert.equal(normal.right,false);assert.equal(normal.bottom,false);
  near(normal.cells.x,base.cells.x);near(normal.cells.y,base.cells.y);
  // Synthetic directional events (touch pad/gamepad) must not enable the feature.
  await page.evaluate(()=>{document.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',code:'ArrowRight',shiftKey:true,bubbles:true}));document.dispatchEvent(new KeyboardEvent('keyup',{key:'ArrowRight',code:'ArrowRight',bubbles:true}));});
  assert.equal((await state()).right,false);assert.equal((await state()).majorRight,false);
  async function setting(label,checked){
   await page.locator('#nono-open-settings').click();
   await page.locator('.nono-settings-tabs [role="tab"]').filter({hasText:'보드·화면'}).click();
   await page.locator('input[aria-label="'+label+'"]').setChecked(checked);
   await page.locator('#nono-settings-close').click();
   await page.locator('#board').focus();
  }
  await setting('키보드 힌트 위치 자동 전환',false);
  await move('ArrowRight');await move('Shift+ArrowDown');
  let s=await state();assert.equal(s.right,false);assert.equal(s.bottom,false);assert.equal(s.majorRight,true);assert.equal(s.majorBottom,true);
  await setting('키보드 굵은 구분선 기준 자동 전환',false);
  await setting('키보드 힌트 위치 자동 전환',true);
  await move('ArrowRight');s=await state();assert.equal(s.right,true);assert.equal(s.bottom,true);assert.equal(s.majorRight,false);assert.equal(s.majorBottom,false);
  assert.deepEqual(s.columns,lines(53,false));assert.deepEqual(s.rows,lines(73,false));
  await page.evaluate(()=>window.NONO_TOUCH_CURSOR.select(50,37));
  s=await state();assert.equal(s.right,false);assert.equal(s.bottom,false);
  await move('ArrowRight');assert.equal((await state()).right,true);
  await page.locator('#board .cells .cell').nth(50*53+38).hover();
  s=await state();assert.equal(s.right,false);assert.equal(s.bottom,false);
  // Dual clues retain their original behavior instead of overlapping moved rails.
  await setting('힌트 숫자 양쪽 표시',true);
  await page.evaluate(()=>window.NONO_TOUCH_CURSOR.select(50,37));
  await move('ArrowRight');
  s=await state();assert.equal(s.right,false);assert.equal(s.bottom,false);
  assert.equal(await page.locator('#board .nono-extra-row').count(),1);
  assert.equal(await page.locator('#board .nono-extra-col').count(),1);
  await setting('힌트 숫자 양쪽 표시',false);
  // Settings are independent and survive a reload.
  await page.reload();
  await page.locator('#nono-open-settings').waitFor();
  const pref=await page.evaluate(()=>JSON.parse(localStorage.getItem('nono-web-preferences-v1')).desktop);
  assert.equal(pref.keyboardClueFlip,true);assert.equal(pref.keyboardMajorFlip,false);
  console.log('Keyboard edge geometry, independent toggles, rectangular major lines, touch/mouse and persistence passed.');
 }finally{await browser.close();}
}
module.exports=run;
if(require.main===module)run().catch(e=>{console.error(e);process.exitCode=1});
