// Runs synthetic examples only. Use a trusted local compiler and tooling directory.
const {spawnSync}=require('node:child_process'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url')
const {join,resolve}=path,dir=resolve(process.argv[2]||'skills/break-my-ui-pro/scripts')
const tmp=fs.mkdtempSync(join(require('node:os').tmpdir(),'verify3-')),scripts={}
for(const f of fs.readdirSync(dir)){
 const p=join(fs.mkdtempSync(join(tmp,'copy-')),f)
 fs.copyFileSync(join(dir,f),p)
 scripts[f.split('.')[0]]=p
}
function command(bin,args,code=0){
 const r=spawnSync(bin,args,{cwd:tmp,encoding:'utf8',timeout:120000,windowsHide:true})
 assert.equal(r.status,code,String(r.error||'')+r.stderr+r.stdout)
 return r.stdout
}
function run(tool,args,code){return command(process.execPath,[scripts[tool],...args],code)}
function data(file){return JSON.parse(fs.readFileSync(join(tmp,file),'utf8'))}
const native=process.argv.includes('--rust')
const engine=[]
if(native){
 const bin=join(tmp,process.platform==='win32'?'engine.exe':'engine')
 command('rustc',['--edition','2021','-O',scripts.engine,'-o',bin])
 engine.push('--engine',bin)
}
run('explore',['--demo','--out','first','--fail',...engine],2)
const d=data('first/discovery.json')
assert.equal(d.cases.length,48)
assert(d.witness.controls.length>=3&&d.witness.controls.every(r=>r.score<=2)&&d.witness.case.score>2)
assert(d.limits.every(l=>l.first!==null))
assert(d.edges.every(([a,b])=>a.width+1===b.width&&(a.score>2)!==(b.score>2)))
console.log('PASS  mixed trigger, subset controls, length, scale and adjacent width probes')
run('impact',['--demo','--run','first',...engine])
const i=data('first/impact/impact.json')
assert.equal(i.state,'candidate')
assert(i.ranked[0].solved===i.total&&i.ranked[0].issues===0&&i.ranked.some(x=>x.issues>0))
assert(i.isolated)
run('repro',['--sample','first/impact','--out','first/repro'])
assert.equal(data('first/repro/repro.json').state,'verified')
run('evidence',['first/repro'])
run('profile',['first','--pdf'])
assert(fs.statSync(join(tmp,'first/profile.pdf')).size>3000)
console.log('PASS  CSS comparison, collateral flags, isolated case to reduced HTML and PDF')
run('explore',['--demo','--out','portable'])
run('impact',['--demo','--run','portable'])
assert.deepEqual(data('portable/discovery.json').cases,d.cases)
assert.deepEqual(data('portable/impact/impact.json').ranked,i.ranked)
console.log('PASS  '+(native?'Rust and portable engine parity':'portable repeatability'))
run('explore',['--demo','--fixed','--out','clear','--history','first','--fail'])
const h=data('clear/discovery.json').history
assert(h.length===i.total&&h.every(x=>x.status==='cleared'))
run('explore',['--demo','--out','back','--history','clear','--fail'],2)
assert(data('back/discovery.json').history.every(x=>x.status==='returned'))
console.log('PASS  failure replay after repair and reintroduction')
run('explore',['--demo','--selector','button','--history','first','--out','bad'],1)
run('explore',['https://example.org','--out','remote'],1)
run('explore',['--demo','--out','first'],1)
run('journey',['http://localhost/','--out','unsafe'],1)
run('impact',['--demo','--fixed','--run','back'],1)
fs.appendFileSync(join(tmp,'first/impact/sample.html'),' ')
run('repro',['--sample','first/impact','--out','tamper'],1)
console.log('PASS  wrong history, nonlocal input, clobber, launch consent, stale results and modified sample refusal')
run('journey',['--demo','--out','journey','--fail'])
const steps=data('journey/journey.json').results
assert.equal(steps.length,5)
assert(steps.every(x=>x.state==='pass'&&x.calls===1))
assert(steps.slice(1).every(x=>x.injections))
console.log('PASS  typing, double click, details link and four fault injections')
console.log('Temporary results '+tmp)
