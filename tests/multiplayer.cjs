const {initializeTestEnvironment,assertFails,assertSucceeds}=require('@firebase/rules-unit-testing');
const {ref,set,get,runTransaction,serverTimestamp,query,orderByChild,limitToFirst,limitToLast,remove}=require('firebase/database');
const fs=require('node:fs'),assert=require('node:assert/strict');
const {answers}=require('./puzzles.cjs');
const answerBits=require('../answer-bitpack.js');
async function main(){
 const env=await initializeTestEnvironment({projectId:'demo-nono',database:{host:'127.0.0.1',port:9000,rules:fs.readFileSync('database.rules.json','utf8')}});
 try{
  await env.clearDatabase();await env.withSecurityRulesDisabled(async c=>{
   await set(ref(c.database(),'privateAnswers'),answers);
   await set(ref(c.database(),'privateAnswersPacked'),Object.fromEntries(Object.entries(answers).map(([id,mask])=>[id,answerBits.pack(mask,mask.length===25?5:10,mask.length===25?5:10)])));
  });
  const db=uid=>env.authenticatedContext(uid).database(),a=db('alice'),b=db('bob'),outsider=db('eve');
  const meta=mode=>({host:'alice',mode,puzzleId:'heart5',size:5,status:mode==='race'?'lobby':'playing',createdAt:serverTimestamp(),startedAt:mode==='race'?0:serverTimestamp()});
  const join=(d,code,slot,uid)=>set(ref(d,`rooms/${code}/players/${slot}`),{uid,name:uid,joinedAt:serverTimestamp()});
  await assertFails(get(ref(env.unauthenticatedContext().database(),'rooms/ABCDEF/meta')));
  await assertFails(get(ref(a,'privateAnswers')));
  await assertFails(get(ref(a,'privateAnswersPacked')));
  await assertSucceeds(set(ref(a,'rooms/ABCDEF/meta'),meta('coop')));
  await join(a,'ABCDEF','0','alice');await join(b,'ABCDEF','1','bob');
  const publicMeta=(await get(ref(a,'rooms/ABCDEF/meta'))).val();
  const listing={host:'alice',name:'Alice',mode:'coop',puzzleId:'heart5',createdAt:publicMeta.createdAt};
  await assertSucceeds(set(ref(a,'publicRooms/ABCDEF'),listing));
  // Public cooperation is discoverable even when the host has left the active player list.
  await assertSucceeds(remove(ref(a,'rooms/ABCDEF/players/0')));
  await assertSucceeds(get(ref(b,'publicRooms/ABCDEF')));
  await join(a,'ABCDEF','0','alice');
  await assertFails(get(ref(b,'publicRooms')));
  await assertFails(get(query(ref(b,'publicRooms'),orderByChild('createdAt'),limitToLast(31))));
  const listed=await assertSucceeds(get(query(ref(b,'publicRooms'),orderByChild('createdAt'),limitToLast(30))));
  assert(listed.exists()&&listed.hasChild('ABCDEF'));
  await assertFails(set(ref(b,'publicRooms/ABCDEF'),{...listing,name:'hijacked'}));
  await assertFails(remove(ref(b,'publicRooms/ABCDEF')));
  await assertFails(set(ref(b,'publicRooms/ZZZZZZ'),{...listing,host:'bob'}));
  await assertSucceeds(remove(ref(a,'publicRooms/ABCDEF')));
  console.log('PASS bounded public discovery, host ownership and listing lifecycle');
  await assertFails(set(ref(outsider,'rooms/ABCDEF/board'),'0'.repeat(25)));
  await assertFails(set(ref(b,'rooms/ABCDEF/players/0'),{uid:'bob',name:'hijack',joinedAt:serverTimestamp()}));
  await join(db('c'),'ABCDEF','2','c');await join(db('d'),'ABCDEF','3','d');
  // Existing numerical co-op slots remain compatible; new joins use UID keys without an artificial cap.
  await assertFails(join(outsider,'ABCDEF','4','eve'));
  await assertSucceeds(join(db('e'),'ABCDEF','e','e'));
  await assertSucceeds(join(db('f'),'ABCDEF','f','f'));
  await assertSucceeds(join(a,'ABCDEF','alice','alice'));
  await assertSucceeds(set(ref(a,'userRooms/alice/ABCDEF'),true));
  await assertFails(set(ref(b,'userRooms/alice/ABCDEF'),true));
  await assertFails(set(ref(outsider,'userRooms/eve/ABCDEF'),true));
  await set(ref(a,'rooms/ABCDEF/board'),'0'.repeat(25));
  await assertSucceeds(get(ref(db('e'),'rooms/ABCDEF/board')));
  await assertSucceeds(remove(ref(a,'rooms/ABCDEF/players/alice')));
  // A former participant may still read the shared saved board via their private membership index.
  await assertSucceeds(get(ref(a,'rooms/ABCDEF/board')));
  await assertFails(set(ref(a,'userRooms/alice/UNKNOW'),true));
  await Promise.all([[a,0],[b,1]].map(([d,i])=>runTransaction(ref(d,'rooms/ABCDEF/board'),v=>{v=v||'0'.repeat(25);return v.slice(0,i)+'1'+v.slice(i+1);}))); 
  assert.equal((await get(ref(a,'rooms/ABCDEF/board'))).val().slice(0,2),'11');
  await assertFails(set(ref(a,'rooms/ABCDEF/board'),'bad'));
  console.log('PASS cooperation concurrency, unlimited UID membership, private saved-room index, board validation');
  await set(ref(a,'rooms/GHJKLM/meta'),meta('race'));await join(a,'GHJKLM','0','alice');await join(b,'GHJKLM','1','bob');
  const race=(await get(ref(a,'rooms/GHJKLM/meta'))).val();
  await assertFails(set(ref(b,'rooms/GHJKLM/meta'),{...race,status:'playing',startedAt:serverTimestamp()}));
  await set(ref(a,'rooms/GHJKLM/meta'),{...race,status:'playing',startedAt:serverTimestamp()});
  await assertFails(join(outsider,'GHJKLM','2','eve'));
  const startedAt=(await get(ref(a,'rooms/GHJKLM/meta/startedAt'))).val();
  const state={board:'0'.repeat(25),filled:'0'.repeat(25),startedAt,finishedAt:0};
  await set(ref(a,'rooms/GHJKLM/states/alice'),state);
  await assertFails(set(ref(b,'rooms/GHJKLM/states/alice'),state));
  await assertFails(set(ref(a,'rooms/GHJKLM/states/alice'),{...state,finishedAt:serverTimestamp()}));
  await set(ref(a,'rooms/GHJKLM/states/alice'),{...state,board:answers.heart5,filled:answers.heart5,finishedAt:serverTimestamp()});
  await assertFails(set(ref(a,'rooms/GHJKLM/states/alice'),state));
  console.log('PASS race start authority, late joins, ownership, answer validation, immutable finish');
  // Version 2 rooms store packed changed-cell actions, never rewrite the whole board.
  await assertSucceeds(set(ref(a,'rooms/LMNPQR/meta'),{...meta('coop'),format:2}));
  await join(a,'LMNPQR','0','alice');await join(b,'LMNPQR','1','bob');
  const v2Coop=(await get(ref(a,'rooms/LMNPQR/meta'))).val();
  await assertSucceeds(set(ref(a,'publicRooms/LMNPQR'),
    {...listing,format:2,createdAt:v2Coop.createdAt}));
  await assertSucceeds(set(ref(a,'rooms/LMNPQR/coopMoves/moveA'),
    {bits:'AAE=',at:serverTimestamp(),uid:'alice'}));
  await assertSucceeds(set(ref(b,'rooms/LMNPQR/coopMoves/moveB'),
    {bits:'AAU=',at:serverTimestamp(),uid:'bob'}));
  // A co-op record transaction needs a per-entry read before anything exists.
  const anon=env.unauthenticatedContext().database();
  const eventDb=d=>ref(d,'recentCompletions/coop-LMNPQR');
  const completion=uid=>({mode:'coop',puzzleId:'heart5',size:5,name:'협동 팀',uid,roomCode:'LMNPQR',completedAt:serverTimestamp()});
  await assertSucceeds(join(a,'LMNPQR','alice','alice'));
  await assertSucceeds(get(eventDb(a))); // current UID slot
  await assertSucceeds(get(eventDb(b))); // legacy numeric slot
  await assertFails(get(eventDb(outsider)));
  await assertFails(get(eventDb(anon)));
  await assertFails(get(ref(a,'recentCompletions')));
  await assertFails(get(ref(a,'recentCompletions/coop-GHJKLM'))); // race room
  await assertFails(get(ref(a,'recentCompletions/race-GHJKLM-alice')));
  const results=await Promise.all([[a,'alice'],[b,'bob']].map(([d,uid])=>
   assertSucceeds(runTransaction(eventDb(d),prior=>prior?undefined:completion(uid),{applyLocally:false}))));
  assert.equal(results.filter(result=>result.committed).length,1);
  assert.equal((await get(eventDb(a))).val().roomCode,'LMNPQR');
  await assertFails(get(eventDb(outsider)));
  await assertFails(get(eventDb(anon)));
  await assertFails(set(eventDb(a),completion('alice'))); // still create-only
  await assertSucceeds(get(query(ref(outsider,'recentCompletions'),orderByChild('completedAt'),limitToLast(10))));
  await assertSucceeds(remove(ref(a,'rooms/LMNPQR/players/alice')));
  console.log('PASS co-op participants can publish one completion; other readers and overwrites are denied');
  const coopDeltas=(await get(ref(a,'rooms/LMNPQR/coopMoves'))).val();
  assert.equal(Object.keys(coopDeltas).length,2);
  assert.equal((await get(ref(a,'rooms/LMNPQR/board'))).val(),null);
  await assertFails(set(ref(a,'rooms/LMNPQR/coopMoves/moveA'),
    {bits:'AAY=',at:serverTimestamp(),uid:'alice'}));
  await assertFails(set(ref(a,'rooms/LMNPQR/coopMoves/fake'),
    {bits:'AAY=',at:serverTimestamp(),uid:'bob'}));
  await assertFails(set(ref(outsider,'rooms/LMNPQR/coopMoves/spoof'),
    {bits:'AAY=',at:serverTimestamp(),uid:'eve'}));
  await assertFails(set(ref(a,'rooms/LMNPQR/coopMoves/bad'),
    {bits:'invalid',at:serverTimestamp(),uid:'alice'}));
  await join(a,'LMNPQR','alice','alice');
  await assertSucceeds(set(ref(a,'userRooms/alice/LMNPQR'),true));
  await remove(ref(a,'rooms/LMNPQR/players/0'));
  await assertSucceeds(get(ref(a,'rooms/LMNPQR/coopMoves')));
  console.log('PASS v2 co-op append-only binary actions, member authorization, saved-room read');

  await set(ref(a,'rooms/WX2345/meta'),{...meta('race'),format:2});
  await join(a,'WX2345','0','alice');await join(b,'WX2345','1','bob');
  const v2Race=(await get(ref(a,'rooms/WX2345/meta'))).val();
  await set(ref(a,'rooms/WX2345/meta'),{...v2Race,status:'playing',startedAt:serverTimestamp()});
  const v2Start=(await get(ref(a,'rooms/WX2345/meta/startedAt'))).val();
  await assertSucceeds(set(ref(a,'rooms/WX2345/states/alice'),{startedAt:v2Start,finishedAt:0}));
  await assertSucceeds(set(ref(a,'rooms/WX2345/raceMoves/alice/moveA'),{bits:'AAE=',at:serverTimestamp()}));
  await assertFails(set(ref(b,'rooms/WX2345/raceMoves/alice/forged'),{bits:'AAY=',at:serverTimestamp()}));
  await assertFails(set(ref(a,'rooms/WX2345/raceMoves/alice/moveA'),{bits:'AAI=',at:serverTimestamp()}));
  assert.equal((await get(ref(a,'rooms/WX2345/states/alice'))).val().board,undefined);
  await assertFails(set(ref(a,'rooms/WX2345/states/alice'),{
    startedAt:v2Start,finishedAt:serverTimestamp(),filled:'0'.repeat(25)}));
  await assertSucceeds(set(ref(a,'rooms/WX2345/states/alice'),{
    startedAt:v2Start,finishedAt:serverTimestamp(),filled:answers.heart5}));
  await assertFails(set(ref(a,'rooms/WX2345/raceMoves/alice/after'),{bits:'AAY=',at:serverTimestamp()}));
  console.log('PASS v2 race per-player binary actions, completion validation and immutable history');
  const packedAnswer=answerBits.pack(answers.heart5,5,5);
  const wrongPacked=answerBits.pack('0'.repeat(25),5,5);
  await assertSucceeds(set(ref(a,'rooms/PACK23/meta'),{...meta('race'),format:2}));
  await join(a,'PACK23','0','alice');await join(b,'PACK23','1','bob');
  const packedRace=(await get(ref(a,'rooms/PACK23/meta'))).val();
  await set(ref(a,'rooms/PACK23/meta'),{...packedRace,status:'playing',startedAt:serverTimestamp()});
  const packedStarted=(await get(ref(a,'rooms/PACK23/meta/startedAt'))).val();
  await set(ref(a,'rooms/PACK23/states/alice'),{startedAt:packedStarted,finishedAt:0});
  await assertFails(set(ref(a,'rooms/PACK23/states/alice'),{startedAt:packedStarted,finishedAt:serverTimestamp(),filled:wrongPacked}));
  await assertSucceeds(set(ref(a,'rooms/PACK23/states/alice'),{startedAt:packedStarted,finishedAt:serverTimestamp(),filled:packedAnswer}));
  console.log('PASS private packed race answer validation and rejected forged completions');
  const run=ref(a,'runs/heart5/alice');
  await set(run,{name:'Alice',startedAt:serverTimestamp(),finishedAt:0,filled:'0'.repeat(25),changes:0});
  const initial=(await get(run)).val();
  await assertFails(set(run,{...initial,filled:'0'.repeat(25),finishedAt:serverTimestamp()}));
  await set(run,{...initial,filled:answers.heart5,finishedAt:serverTimestamp()});
  const result=(await get(run)).val(),score={name:result.name,startedAt:result.startedAt,finishedAt:result.finishedAt,duration:result.finishedAt-result.startedAt,changes:result.changes};
  await assertSucceeds(set(ref(a,'scores/heart5/alice'),score));
  await assertFails(set(ref(b,'scores/heart5/alice'),{...score,duration:1}));
  await assertFails(set(ref(a,'scores/heart5/alice'),{...score,duration:1}));
  await assertFails(get(ref(b,'scores/heart5')));
  const scores=await get(query(ref(b,'scores/heart5'),orderByChild('duration'),limitToFirst(12)));assert(scores.exists());
  console.log('PASS record answer/time validation, score tampering, bounded leaderboard');
  const packedRun=ref(b,'runs/heart5/bob');
  await set(packedRun,{name:'Bob',startedAt:serverTimestamp(),finishedAt:0,filled:'0'.repeat(25),changes:0});
  const packInitial=(await get(packedRun)).val();
  await assertFails(set(packedRun,{...packInitial,filled:wrongPacked,finishedAt:serverTimestamp()}));
  await assertSucceeds(set(packedRun,{...packInitial,filled:packedAnswer,finishedAt:serverTimestamp()}));
  console.log('PASS packed record completion with unchanged legacy run support');
  // Seeded random puzzles: room participants share clues, while race finishes
  // are validated against a write-once server-only answer (not a public mask).
  const randomApi=require('../random-puzzles.js');
  const randomSpec={version:1,size:10,seed:1987,difficulty:'보통'};
  const generated=randomApi.fromSpec({...randomSpec,id:'random-rules-test-1'});
  const generatedAnswer=randomApi.answerFor(generated);
  const randomMeta={host:'alice',mode:'race',puzzleId:generated.id,size:generated.size,
    status:'lobby',createdAt:serverTimestamp(),startedAt:0,format:2,randomSpec};
  await assertSucceeds(set(ref(a,'rooms/RANDOM/meta'),randomMeta));
  await join(a,'RANDOM','0','alice');await join(b,'RANDOM','1','bob');
  const readRandomMeta=(await get(ref(b,'rooms/RANDOM/meta'))).val();
  assert.deepEqual(randomApi.fromSpec({...readRandomMeta.randomSpec,id:readRandomMeta.puzzleId}).rows,generated.rows);
  await assertFails(get(ref(a,'roomAnswers/RANDOM')));
  await assertFails(get(ref(b,'roomAnswers/RANDOM')));
  await assertFails(set(ref(b,'roomAnswers/RANDOM'),generatedAnswer));
  const pendingRandom=(await get(ref(a,'rooms/RANDOM/meta'))).val();
  await assertFails(set(ref(a,'rooms/RANDOM/meta'),{...pendingRandom,status:'playing',startedAt:serverTimestamp()}));
  await assertSucceeds(set(ref(a,'roomAnswers/RANDOM'),generatedAnswer));
  await assertFails(set(ref(a,'roomAnswers/RANDOM'),'0'.repeat(100)));
  await assertFails(set(ref(b,'rooms/RANDOM/meta'),{...pendingRandom,status:'playing',startedAt:serverTimestamp()}));
  await assertSucceeds(set(ref(a,'rooms/RANDOM/meta'),{...pendingRandom,status:'playing',startedAt:serverTimestamp()}));
  const randomStartedAt=(await get(ref(a,'rooms/RANDOM/meta/startedAt'))).val();
  await assertSucceeds(set(ref(a,'rooms/RANDOM/states/alice'),{startedAt:randomStartedAt,finishedAt:0}));
  await assertFails(set(ref(a,'rooms/RANDOM/states/alice'),{
    startedAt:randomStartedAt,finishedAt:serverTimestamp(),filled:'0'.repeat(100)}));
  await assertSucceeds(set(ref(a,'rooms/RANDOM/states/alice'),{
    startedAt:randomStartedAt,finishedAt:serverTimestamp(),filled:generatedAnswer}));
  console.log('PASS generated random race: immutable seed, private answer, shared clues, validated finish');
 }finally{await env.cleanup();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
