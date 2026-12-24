const {chromium}=require('playwright')
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict')
const {spawn}=require('node:child_process')
const dir=path.resolve(process.argv[2]||'skills/break-my-ui-pro/scripts')
const temp=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'repro-check-'))
const bins={}
for(const file of fs.readdirSync(dir).filter(n=>n.endsWith('.mjs'))){
 const folder=fs.mkdtempSync(path.join(temp,'isolated-'))
 bins[file.split('.')[0]]=path.join(folder,'tool.mjs')
 fs.copyFileSync(path.join(dir,file),bins[file.split('.')[0]])
}
function cli(name,args,code=0){
 return new Promise((res,rej)=>{
   const p=spawn(process.execPath,[bins[name],...args],{cwd:temp,windowsHide:true,timeout:90000})
   let output=''
   p.stdout.on('data',x=>output+=x)
   p.stderr.on('data',x=>output+=x)
   p.once('error',rej)
   p.once('exit',n=>n===code?res(output):rej(Error('expected '+code+' got '+n+' '+output)))
 })
}
const read=f=>fs.readFileSync(path.join(temp,f),'utf8')
const load=x=>JSON.parse(read(x+'/repro.json'))
const server=http.createServer((req,res)=>{
 res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'})
 const unstable=req.url==='/responsive',hard=req.url==='/hard'
 res.end('<!doctype html><html lang="en"><meta charset="utf-8"><title>Local</title><style>body{margin:0;font:16px Arial}.x{display:flex;padding:20px}#title{white-space:nowrap'+(hard?'!important':'')+'}</style><body><aside><input value="DO_NOT_EXPORT"><a href="https://invalid.invalid">Link</a></aside><div class="x"></div><script>setTimeout(()=>{const b=document.createElement("b"); b.id="title";b.setAttribute("onclick","void 0");b.textContent="Product";const host=document.querySelector(".x");if('+unstable+' && innerWidth>370)host.style.paddingLeft="90px";host.appendChild(b)},70)</script></body></html>')
})
async function run(){
 const url='http://127.0.0.1:'+server.address().port
 const standard=['--selector','#title','--stress','name','--widths','320,390','--wait','150']
 await cli('repro',['https://example.org',...standard,'--out','remote'],1)
 await cli('repro',[url,...standard,'--out','ok'])
 assert.equal(load('ok').state,'verified')
 assert(!/DO_NOT_EXPORT|invalid.invalid|onclick|<script|href=/.test(read('ok/repro.html')))
 await cli('repro',[url,...standard,'--out','ok'],1)
 console.log('PASS  delayed client render, data stripping, remote refusal and fresh output')
 await cli('repro',[url+'/responsive',...standard,'--out','mismatch'],3)
 assert.equal(load('mismatch').state,'unverified')
 assert(!fs.existsSync(path.join(temp,'mismatch/repro.html')))
 await cli('evidence',['mismatch'])
 await cli('repro',[url+'/hard',...standard,'--out','hard','--fail'],2)
 assert.equal(load('hard').state,'review')
 await cli('evidence',['hard'])
 await cli('repro',[url,'--selector','#title','--out','clear','--widths','320'])
 assert.equal(load('clear').state,'clear')
 await cli('evidence',['clear'])
 console.log('PASS  responsive DOM mismatch, unresolved CSS rule and clear control')
 await cli('audit',['--demo','--only','name,labels','--widths','320,390','--out','matrix','--wait','70'])
 await cli('report',['matrix'])
 await cli('repro',[url,'--audit','matrix','--case','320-name','--out','wrong'],1)
 await cli('repro',['--demo','--audit','matrix','--case','320-name','--out','name'])
 assert.equal(load('name').state,'verified')
 assert.deepEqual(load('name').expected[0].slice(1,4).map(m=>m.page),[523,523,0])
 await cli('repro',['--demo','--audit','matrix','--case','390-labels','--out','label'])
 assert.equal(load('label').state,'verified')
 assert(load('label').expected[1][1].clip>2)
 console.log('PASS  audit handoff, route binding, two stress scenarios and original report')
 await cli('evidence',['name','--pdf'])
 assert(read('name/evidence.pdf').startsWith('%PDF'))
 assert(read('name/issue.md').includes('523 px'))
 const browser=await chromium.launch()
 try{
   const p=await browser.newPage()
   const open=file=>p.goto(require('node:url').pathToFileURL(path.join(temp,'name',file)).href)
   await open('index.html')
   await p.getByRole('button',{name:'390 px'}).click()
   assert((await p.locator('article:visible').innerText()).includes('453 px'))
   await p.setViewportSize({width:390,height:780})
   assert(await p.evaluate(()=>innerWidth===document.documentElement.scrollWidth))
   await p.context().setOffline(true)
   for(const [name,px] of [['repro',453],['probe',453],['candidate',0]]){
      await open(name+'.html')
      assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth),px)
   }
 }finally{await browser.close()}
 console.log('PASS  evidence PDF, Markdown, interactive report and offline HTML replay')
 console.log('Results in '+temp)
}
server.listen(0,'127.0.0.1',()=>run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server.close()))
