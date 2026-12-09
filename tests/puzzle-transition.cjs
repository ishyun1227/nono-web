// Fast engine-level regression, using the production functions and an isolated
// DOM/storage adapter. Browser interaction coverage is in playtest-browser.cjs.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const settings=fs.readFileSync(path.join(__dirname,'../settings.js'),'utf8');
const extract=(source,start,end)=>source.slice(source.indexOf(start),source.indexOf(end,source.indexOf(start)));
const code=[
 extract(html,'function gameIsOpen(){','function setMode('),
 extract(html,"  $('puzzle').addEventListener('change',","  $('create-room').addEventListener"),
 extract(html,'async function startAlone(','function buildBoard()'),
 extract(settings,'function saveBoard(){','// Migrate legacy standalone')
].join('\n');
const catalog={window:{}};vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../puzzles-public-catalog.js'),'utf8'),catalog);
const puzzles=catalog.window.NONO_PUBLIC_PUZZLES;
const saved=new Map(),events=new Map(),els=new Map();
let visible=false,shownId=null,shownCount=0,lastToast='';
const $=id=>{
 if(!els.has(id))els.set(id,{value:'',disabled:false,classList:{contains:()=>!visible,add(){},remove(){}},addEventListener:(type,fn)=>events.set(id+':'+type,fn)});
 return els.get(id);
};
const launcher=fs.readFileSync(path.join(__dirname,'../apple-home.js'),'utf8');
const randomState={randomRequest:3,view:'random',group:2,level:'보통',roomIntentRevision:4};
const randomContext={state:randomState,neon:()=>true,gameIsOpen:()=>false,startingAlone:false,busyRoom:false,busyMatch:false,mode:()=> 'practice'};
vm.createContext(randomContext);
vm.runInContext(extract(launcher,'function canAcceptRandom(','function render(autoSelect'),randomContext);
const can=()=>randomContext.canAcceptRandom(3,2,'보통','practice',4);
assert.equal(can(),true);
randomState.view='select';assert.equal(can(),false);
randomState.view='random';randomState.randomRequest++;assert.equal(can(),false);
randomState.randomRequest=3;randomContext.gameIsOpen=()=>true;assert.equal(can(),false);
const c={PUZZLES:puzzles,$,puzzle:puzzles.find(p=>p.id==='cat10'),mode:'practice',
 board:[] ,roomCode:null,meta:null,startingAlone:false,busyRoom:false,busyMatch:false,
 selected:0,startedAt:0,finishedAt:0,finished:false,finishing:false,changes:0,
 undoStack:[],redoStack:[],manualClues:{},HISTORY_FORMAT:1,
 toast:s=>{lastToast=s;},refreshHomepageScores(){},clearListeners(){},resetHistory(){},renderLive(){},
 onlineReady:()=>false,emptyBoard:p=>Array(p.width*p.height).fill('0'),
 showGame(){visible=true;shownId=c.puzzle.id;shownCount=c.board.length;},
 leaveGame:async()=>{c.saveBoard();visible=false;},
 saveKey:()=> 'nono-web-puzzle-v1:'+c.puzzle.id,
 localStorage:{setItem:(k,v)=>saved.set(k,v)},window:{dispatchEvent(){}},Event:class {},
 console,
};
vm.createContext(c);vm.runInContext(code,c);
const choose=id=>{$('puzzle').value=id;events.get('puzzle:change')();};
(async()=>{
 choose('cat10');await c.startAlone();
 assert.equal(shownId,'cat10');assert.equal(shownCount,100);
 c.board[0]='1';c.saveBoard();visible=false;
 choose('whale-20261204-33x22');await c.startAlone();
 assert.equal(shownId,'whale-20261204-33x22');assert.equal(shownCount,726);
 c.board[0]='2';choose('cat10'); // delayed home event while whale is still active
 assert.equal(c.puzzle.id,'whale-20261204-33x22');
 assert.equal($('puzzle').value,'whale-20261204-33x22');c.saveBoard();
 assert.equal(JSON.parse(saved.get('nono-web-puzzle-v1:whale-20261204-33x22')).board.length,726);
 visible=false;choose('cat10');c.saveBoard(); // pagehide from home must not write
 assert.equal(JSON.parse(saved.get('nono-web-puzzle-v1:cat10')).board.length,100);
 assert.equal(JSON.parse(saved.get('nono-web-puzzle-v1:cat10')).board[0],'1');
 $('puzzle').value='rocket10';await c.startAlone(); // missed change event
 assert.equal(shownId,'rocket10');
 await c.startAlone('whale-20261204-33x22'); // explicit resume identity wins
 assert.equal(shownId,'whale-20261204-33x22');
 await c.startAlone('missing-id');
 assert.equal(shownId,'whale-20261204-33x22');assert.ok(lastToast);
 console.log('PASS exact puzzle ID, delayed change isolation, separate autosaves, invalid-ID handling');
})().catch(e=>{console.error(e);process.exitCode=1;});
