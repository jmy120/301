/* Measure saved before/after SVG text without altering layout or hiding labels. */
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE || 'C:/Users/MECHREVO/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
(async()=>{
    const directory=path.resolve(process.argv[2] || '');
    const diagrams=JSON.parse(fs.readFileSync(path.join(directory,'diagrams.json'),'utf8'));
    const browser=await chromium.launch({executablePath:process.env.EDGE_EXECUTABLE || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true});
    try {
        const page=await browser.newPage({viewport:{width:1800,height:1600},deviceScaleFactor:1});
        const reports=[];
        for(const diagram of diagrams){
            const row={id:diagram.id,name:diagram.name};
            const expected=JSON.parse(fs.readFileSync(path.join(diagram.folder,'after','report.json'),'utf8')).textChecks;
            for(const stage of ['before','after']){
                const svg=fs.readFileSync(path.join(diagram.folder,stage,'viewer-aligned.svg'),'utf8');
                await page.setContent('<style>body{margin:0}</style>'+svg);
                await page.evaluate(()=>document.fonts.ready);
                row[stage]=await page.evaluate(expected=>{
                    const texts=[...document.querySelectorAll('svg text')].filter(n=>n.textContent.trim()).map(n=>{
                        const b=n.getBoundingClientRect();
                        return {text:n.textContent,id:n.closest('[data-label-for],[data-edge-label],[data-vid]')?.getAttribute('data-label-for') || n.closest('[data-edge-label]')?.getAttribute('data-edge-label') || n.closest('[data-vid]')?.getAttribute('data-vid'),
                            x:b.x,y:b.y,w:b.width,h:b.height};
                    });
                    const collisions=[];
                    for(let i=0;i<texts.length;i++)for(let j=i+1;j<texts.length;j++){
                        const a=texts[i],b=texts[j];
                        const w=Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x),h=Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y);
                        if(w>1 && h>1)collisions.push({a,b,overlap:[w,h]});
                    }
                    const compact=value=>String(value).replace(/\s/g,'');
                    const sourceTextChecks=expected.map(check=>({...check,matches:compact(texts.filter(t=>t.id===check.id).map(t=>t.text).join(' ')).includes(compact(check.expected))}));
                    return {textCount:texts.length,characterCount:texts.reduce((n,t)=>n+t.text.replace(/\s/g,'').length,0),collisionCount:collisions.length,collisions,
                        sourceTextChecks,missingSourceTextCount:sourceTextChecks.filter(c=>!c.matches).length};
                },expected);
                assert.ok(row[stage].textCount>0);
            }
            reports.push(row);
        }
        fs.writeFileSync(path.join(directory,'text-collisions.json'),JSON.stringify(reports,null,2));
        console.log(JSON.stringify(reports.map(r=>({name:r.name,before:[r.before.textCount,r.before.collisionCount],after:[r.after.textCount,r.after.collisionCount]})),null,2));
    } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
