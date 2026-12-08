const fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..'),output=path.join(root,'dist');
fs.mkdirSync(output,{recursive:true});
fs.mkdirSync(path.join(output,'assets/fonts'),{recursive:true});
for(const name of ['epilogue.ttf','epilogue-OFL.txt'])fs.copyFileSync(path.join(root,'assets/fonts',name),path.join(output,'assets/fonts',name));
for(const name of ['index.html','locale.js','locale-packs.js','locale-en-extra.js','locale-sidebars.js','locale-ja-advanced.js','locale-ja-navigation.js','locale-settings-packs.js','locale-descriptions-packs.js','locale-core-packs.js','locale-controls-packs.js','locale-options-packs.js','locale-navigation-packs.js','locale-world-packs.js','locale-dynamics.js','locale-community-rewards.js','locale-runtime-messages.js','locale-firebase-messages.js','locale-controller-messages.js','puzzles-brainrot.js','random-puzzle-solver.js','sat-nonogram-solver.js','adaptive-nonogram-solver.js','hybrid-nonogram-solver.js','random-puzzles.js','numeric-replay.js','replay-client.js','cloud-replays.js','multiplayer-replay.js','answer-bitpack.js','voxel-test-preview.js','settings.js','firebase-config.js','themes.css','themes.js','premium-themes.css','theme-extras.css','library-precision.css','theme-world-ui.js','library-ui.js','forest-world.css','forest-world.js','assets/forest-world.svg','terminal-world.css','terminal-world.js','assets/terminal-wallpaper.svg','default-home.css','default-home.js','apple-home.css','legacy-game-home.css','apple-home.js','home-sidebars.css','quiet-grid.css','home-sidebars.js','completed-puzzles.js','random-puzzle-allocation.js','reward-policy.css','reward-policy.js','community.css','community.js','account.js','controller-input.css','controller-input.js','controller-customization.css','controller-customization.js','smart-touch-controls.js','daily-rewards.js','daily-rewards.css','shop.js','shop.css','public-lobby.css','pixel-friends.css','assets/friends-parade.svg','assets/library-scene.svg','assets/library-world.svg','assets/library-mode-practice.svg','assets/library-mode-race.svg','assets/library-mode-coop.svg','assets/library-mode-record.svg','assets/arcade-scene.svg','assets/enchanted-scene.svg','assets/cosmos-scene.svg','assets/setting-guides/row-highlight.svg','assets/setting-guides/pointer-follow.svg','assets/setting-guides/hint-hud.svg','assets/setting-guides/filled-run.svg','assets/setting-guides/drag-hud.svg']){
  const target=path.join(output,name);fs.mkdirSync(path.dirname(target),{recursive:true});fs.copyFileSync(path.join(root,name),target);
}

// Bundle the pinned CaDiCaL CDCL WebAssembly engine on the same origin.
// It runs in a module Web Worker; no CDN or runtime npm installation is used.
const cadicalDir=path.join(root,'node_modules','cadical-wasm','dist');
const destCadical=path.join(output,'vendor','cadical');
fs.mkdirSync(destCadical,{recursive:true});
for(const name of ['index.js','cadical.js','options.generated.js','cadical.wasm']){
  const src=path.join(cadicalDir,name);
  if(!fs.existsSync(src))throw Error('CaDiCaL package asset missing: '+src);
  fs.copyFileSync(src,path.join(destCadical,name));
}
for(const name of ['random-unique-worker.js','hybrid-solve-worker.js']){
  fs.copyFileSync(path.join(root,name),path.join(output,name));
}

// The live Worker serves only ./dist, not the repository root.
// Every approved settings picture must be copied into dist.
for(const name of ['row-highlight','pointer-follow','hint-hud','filled-run','drag-hud']){
  const file=path.join(output,'assets/setting-guides',name+'.svg');
  if(!fs.existsSync(file)||fs.statSync(file).size<100)
    throw Error('Settings guide missing from deploy output: '+name);
}
// Fingerprint settings.js on every build to prevent the browser from
// retaining the old generated fallback diagrams after a successful deploy.
const crypto=require('node:crypto');
const settingsHash=crypto.createHash('sha256').update(fs.readFileSync(path.join(root,'settings.js'))).digest('hex').slice(0,12);
const builtIndex=path.join(output,'index.html');
const builtHtml=fs.readFileSync(builtIndex,'utf8');
if(!/\.\/settings\.js\?v=[^"' ]+/.test(builtHtml))throw Error('Settings script reference missing');
fs.writeFileSync(builtIndex,builtHtml.replace(/\.\/settings\.js\?v=[^"' ]+/g,'./settings.js?v='+settingsHash));
// Fingerprint the dashboard stylesheet too: a fixed ?v=1 would let browsers
// reuse an outdated layout after the Worker has deployed a new CSS file.
const appleHomeHash=crypto.createHash('sha256').update(fs.readFileSync(path.join(root,'apple-home.css'))).digest('hex').slice(0,12);
const currentIndex=fs.readFileSync(builtIndex,'utf8');
if(!/\.\/apple-home\.css\?v=[^"' ]+/.test(currentIndex))throw Error('Apple home stylesheet reference missing');
fs.writeFileSync(builtIndex,currentIndex.replace(/\.\/apple-home\.css\?v=[^"' ]+/g,'./apple-home.css?v='+appleHomeHash));

// New side rails must be cached by file content, not the legacy fixed ?v=1.
for(const asset of ['legacy-game-home.css','locale-sidebars.js','locale.js','locale-settings-packs.js','locale-descriptions-packs.js','home-sidebars.css','home-sidebars.js','completed-puzzles.js','random-puzzle-allocation.js','apple-home.js','daily-rewards.js','reward-policy.css','reward-policy.js','community.css','community.js','locale-community-rewards.js']){
  const hash=crypto.createHash('sha256').update(fs.readFileSync(path.join(root,asset))).digest('hex').slice(0,12);
  const html=fs.readFileSync(builtIndex,'utf8');
  // Accept any existing version (including none); fingerprint the actual file.
  let found=false;
  const next=html.replace(/\.\/([a-zA-Z0-9/_-]+\.(?:css|js))(?:\?v=[^"' \t\r\n>]+)?(?=["'])/g,(url,name)=>{
    if(name!==asset)return url;
    found=true;
    return './'+asset+'?v='+hash;
  });
  if(!found)throw Error('Home rail asset reference missing: '+asset);
  fs.writeFileSync(builtIndex,next);
}

// Generate polished non-clickable decorations from the reference character strip.
// The old heavily thresholded SVG removed dark eye outlines and damaged the faces.
const zlib=require('node:zlib');
const paletteSource=fs.readFileSync(path.join(root,'assets/friends-pixels-v3.txt'),'utf8').trim();
const sprites=JSON.parse(zlib.inflateSync(Buffer.from(paletteSource,'base64')).toString('utf8'));
const chars='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const escapeXml=(s)=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/"/g,'&quot;');
if(sprites.length!==6)throw Error('Expected six mascot sprites');
const parts=['<svg xmlns="http://www.w3.org/2000/svg" width="762" height="135" viewBox="0 0 762 135" aria-hidden="true">'];
sprites.forEach(([colors, pixels],spriteIndex)=>{
  const cellCount=40,px=118/cellCount;
  if(pixels.length!==cellCount*cellCount||colors.length>64)throw Error('Invalid mascot data');
  parts.push('<g transform="translate('+(8+spriteIndex*127)+',8) scale('+px+')" shape-rendering="crispEdges">');
  for(let y=0;y<cellCount;y++){
    for(let x=0;x<cellCount;){
      const char=pixels[y*cellCount+x];
      let end=x+1;
      while(end<cellCount&&pixels[y*cellCount+end]===char)end++;
      if(char!=='.'){
        const idx=chars.indexOf(char),color=colors[idx];
        if(idx<0||!color||!/^[a-f0-9]{6}$/.test(color))throw Error('Invalid mascot pixel');
        parts.push('<rect x="'+x+'" y="'+y+'" width="'+(end-x)+'" height="1" fill="#'+escapeXml(color)+'"/>');
      }
      x=end;
    }
  }
  parts.push('</g>');
  const ringColors=['#a393ed','#f569a7','#ffd16a','#b1a3ec','#f36fbd','#77cbef'];
  parts.push('<circle cx="'+(8+spriteIndex*127+59)+'" cy="67" r="57.5" fill="none" stroke="'+ringColors[spriteIndex]+'" stroke-opacity=".75" stroke-width="1.2"/>');
});
parts.push('</svg>');
fs.writeFileSync(path.join(output,'assets/friends-parade.svg'),parts.join(''));
console.log('Built NONO static assets and restored six original grid characters');


 
// Canonical catalog: every published / trial / dynamically generated puzzle has
// the SAME public metadata shape. Only the six existing fixed main puzzles are
// loaded into the existing square-grid engine. Review metadata is not gameplay.
const registry=JSON.parse(fs.readFileSync(path.join(root,'puzzles/catalog.json'),'utf8'));
if(registry.schemaVersion!==1||!Array.isArray(registry.puzzles)||
   registry.puzzles.length<12||new Set(registry.puzzles.map(p=>p.id)).size!==registry.puzzles.length)
 throw Error('Puzzle catalog must contain all 12 distinct existing entries');
const fixedMain=registry.puzzles.filter(p=>p.origin==='main'&&p.kind==='fixed');
const dynamicMain=registry.puzzles.filter(p=>p.origin==='main'&&p.kind==='generated');
if(fixedMain.length!==6||dynamicMain.length!==3)throw Error('Unexpected published puzzle registry coverage');
for(const p of registry.puzzles){
 if(!p.id||!p.name||!Number.isInteger(p.width)||!Number.isInteger(p.height)||
    !p.review||!['pending','approved','rejected'].includes(p.review.status)||
    !p.answer||p.width*p.height>16384)
  throw Error('Invalid normalized puzzle entry '+p.id);
 if(p.kind==='fixed'){
  if(!Array.isArray(p.rows)||p.rows.length!==p.height||
     !Array.isArray(p.cols)||p.cols.length!==p.width)
   throw Error('Incomplete fixed puzzle clues '+p.id);
  let totals=[];
  for(const [lines,max] of [[p.rows,p.width],[p.cols,p.height]]){
   let total=0;
   for(const line of lines){
    if(!Array.isArray(line)||!line.length||line.some((n,i)=>!Number.isInteger(n)||n<0||n>max||(n===0&&line.length>1))||
       line.reduce((a,b)=>a+b,0)+line.length-1>max)
     throw Error('Invalid clue or impossible line in '+p.id);
    total+=line.reduce((a,b)=>a+b,0);
   }
   totals.push(total);
  }
  if(totals[0]!==totals[1])throw Error('Clue total mismatch '+p.id);
 }else if(p.kind==='generated'){
  if(p.rows!==null||p.cols!==null||p.answer.format!=='session-generated')
    throw Error('Dynamic test must have per-session clues, not invented fixed answer: '+p.id);
 }else throw Error('Unknown catalog kind '+p.id);
 if(Object.keys(p).some(key=>['mask','packed','b64','solution','bitmap'].includes(key)))
  throw Error('Private answer accidentally exposed in catalog '+p.id);
}
const trialMain=registry.puzzles.filter(p=>p.origin==='trial'&&p.kind==='fixed');
if(trialMain.length<3)throw Error('The three trial puzzles must remain in the canonical catalog');
const mainSource=[...fixedMain,...trialMain].map(p=>({
 id:p.id,name:p.name,size:p.width,width:p.width,height:p.height,rows:p.rows,cols:p.cols,
 trialOnly:p.origin==='trial',difficulty:p.difficulty||'미평가'
}));
if(mainSource.some(p=>p.width!==p.cols.length||p.height!==p.rows.length))
 throw Error('Invalid main puzzle width/height');
const generatedCatalogScript=
 'window.NONO_PUBLIC_PUZZLES='+JSON.stringify(mainSource).replace(/</g,'\\u003c')+';'+
 'window.NONO_DYNAMIC_PUZZLE_DEFS='+JSON.stringify(dynamicMain.map(p=>({id:p.id,size:p.width})))+';\n';
if(fs.readFileSync(path.join(root,'puzzles-public-catalog.js'),'utf8').replace(/\r\n/g,'\n')!==generatedCatalogScript)
 throw Error('Checked-in puzzle catalog JS is out of sync with puzzles/catalog.json');
fs.writeFileSync(path.join(output,'puzzles-public-catalog.js'),generatedCatalogScript);
console.log('Published canonical 6 fixed / 3 random-size main puzzles; tracked '+registry.puzzles.filter(p=>p.origin==='trial').length+' independent trial puzzles');

// The main game is the ONLY playable engine. Trial clues are included in
// NONO_PUBLIC_PUZZLES above, and NO standalone trial HTML is produced.
// Private answers are never bundled into dist.
const forbidden=['playtest-rabbit-samurai.html','winter-snowman-test.html','trial-index.json'];
for(const name of forbidden)fs.rmSync(path.join(output,name),{force:true});
fs.rmSync(path.join(output,'trials'),{recursive:true,force:true});
console.log('All fixed puzzles use the existing main board and settings; standalone players removed');

// Every local UI dependency must change URL with its contents. Mixed old/new
// structural scripts or CSS can otherwise recreate the pre-redesign layout.
fs.writeFileSync(builtIndex,fs.readFileSync(builtIndex,'utf8').replace(
  /\.\/([a-zA-Z0-9/_-]+\.(?:css|js))(?:\?v=[^"' ]+)?/g,
  (url,asset)=>{
    const file=path.join(output,asset);
    if(!fs.existsSync(file))throw Error('Missing referenced UI asset: '+asset);
    return './'+asset+'?v='+crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').slice(0,12);
  }
));
