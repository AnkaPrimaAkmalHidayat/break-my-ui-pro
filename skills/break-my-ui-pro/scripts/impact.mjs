#!/usr/bin/env node
import {createRequire} from 'node:module'
import {spawnSync} from 'node:child_process'
import {parseArgs} from 'node:util'
import {createHash} from 'node:crypto'
import {join,resolve} from 'node:path'
import {readFileSync,writeFileSync,mkdirSync,lstatSync} from 'node:fs'
const str={type:'string'},bool={type:'boolean'}
const ok=(x,msg)=>{if(!x)throw Error(msg)}
const hash=s=>createHash('sha256').update(s).digest('hex')
const json=(dir,name)=>{
 const file=join(dir,name),st=lstatSync(file)
 ok(st.isFile()&&st.nlink===1&&st.size<=5000000,'Expected a trusted local report under 5 MB.')
 return JSON.parse(readFileSync(file,'utf8'))
}
const put=(dir,n,x)=>writeFileSync(join(dir,n),typeof x==='string'?x:JSON.stringify(x,null,2),{flag:'wx',mode:0o600})
function engine(file,input){
 const result=spawnSync(resolve(file),[],{input,encoding:'utf8',windowsHide:true,timeout:8000,maxBuffer:64000})
 ok(result.status===0,'Check your trusted Rust engine path and build.')
 return result.stdout.trim().split(/\r?\n/).filter(Boolean)
}
function target(v,args){
 ok(v.out&&(v.demo?args.length===0:args.length===1)&&(!v.fixed||v.demo),'Use --demo or a loopback URL and a new --out directory.')
 const url=new URL(v.demo?'http://127.0.0.1/':args[0])
 ok(['http:','https:'].includes(url.protocol)&&!url.username&&!url.password&&['127.0.0.1','localhost','[::1]'].includes(url.hostname),'Only trusted loopback pages are supported.')
 ok(!v.channel||['chrome','msedge'].includes(v.channel),'Choose chrome or msedge.')
 const wait=Number(v.wait??(v.demo?0:350))
 ok(Number.isInteger(wait)&&wait>=0&&wait<=10000,'Choose --wait 0 to 10000 ms.')
 return {url,wait,route:hash(v.demo?'catalog-demo-v3':url.href)}
}
const demo=`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Studio Field / Store</title><style>
*{box-sizing:border-box}body{margin:0;background:#edf0e9;color:#1f342f;font:16px Arial}main{margin:38px auto;width:min(540px,100% - 32px)}header{display:flex;justify-content:space-between;align-items:center;font-size:12px}article{margin:24px 0;padding:20px;background:white;border-radius:16px}h1{font-size:27px;margin:0 0 16px}section{display:flex;align-items:center;gap:12px;padding:20px 0;border-block:1px solid #dbe1dc}.art{flex:none;background:#edf4d4;border-radius:10px;padding:13px;font-size:22px}.name{min-width:0;flex:1;white-space:nowrap;overflow:hidden}strong{white-space:nowrap}button{width:100%;padding:14px;margin-top:20px;border:0;background:#21453d;color:white;border-radius:8px;font-weight:bold}p,small{color:#61776c;font-size:14px}</style><main><header><b>◒ &nbsp; STUDIO FIELD</b><span>BAG &nbsp; / &nbsp; 01</span></header><article><h1>Your bag</h1><section><div class="art">◈</div><b id="product" class="name" data-stress>Atlas</b><strong>$49</strong></section><p>Complimentary delivery</p><button>Review order</button></article><small>Test checkout · Sample data only</small></main></html>`
const fixedStyle='white-space:normal;overflow-wrap:anywhere;min-width:0;max-width:100%;'
async function launch(v){
 const {chromium}=createRequire(import.meta.url)('playwright')
 return chromium.launch({channel:v.channel})
}
async function open(browser,v,t,width,flags){
 const ctx=await browser.newContext({viewport:{width,height:860},reducedMotion:'reduce',serviceWorkers:'block',acceptDownloads:false})
 await ctx.routeWebSocket('**/*',ws=>{flags.blocked++;return ws.close()})
 await ctx.route('**/*',async route=>{
  try{
   const r=route.request(),u=new URL(r.url())
   if(u.origin!==t.url.origin||!['GET','HEAD'].includes(r.method()))throw Error()
   if(v.demo)return await route.fulfill({contentType:'text/html',body:demo.replace('</style>',(v.fixed?'#product{'+fixedStyle+'}':'')+'</style>')})
   const resp=await route.fetch({maxRedirects:0,timeout:10000})
   const dest=resp.headers().location
   if(dest&&new URL(dest,u).origin!==t.url.origin)throw Error()
   await route.fulfill({response:resp})
  }catch{flags.blocked++;await route.abort().catch(()=>{})}
 })
 const p=await ctx.newPage()
 p.on('pageerror',()=>flags.errors++)
 p.setDefaultTimeout(10000)
 const resp=await p.goto(t.url.href,{waitUntil:'domcontentloaded'})
 ok(resp?.ok()&&new URL(p.url()).origin===t.url.origin,'Check local route and server.')
 if(t.wait)await p.waitForTimeout(t.wait)
 await p.evaluate(()=>Promise.race([document.fonts.ready,new Promise(r=>setTimeout(r,1500))]))
 return p
}
const validSelector=s=>typeof s==='string'&&s.trim()&&s.length<180&&/^[a-zA-Z0-9_.# >+~*:\[\]="()'-]+$/.test(s)
const pts=p=>p.join('.')
const fail=e=>{console.error('BreakMyUI 3.0:',e.code||e.message.split('\n')[0]);process.exitCode=1}
// Measurements are taken synchronously, restoring the original text node and styles after every trial.
function probe({selector,rows,patch='',keep=false}){
 const matches=document.querySelectorAll(selector),el=matches[0]
 if(matches.length!==1||!(el instanceof HTMLElement)||el.children.length||!el.textContent.trim()||!el.getClientRects().length)throw Error('Select one visible HTML text leaf at all widths.')
 const original=[...el.childNodes],style=el.getAttribute('style'),direction=el.getAttribute('dir')
 const font=parseFloat(getComputedStyle(el).fontSize)
 const peers=[...document.querySelectorAll('p,h1,h2,h3,b,button,label,a,strong,span,small,[data-guard]')].filter(x=>x!==el&&!x.contains(el)&&!x.children.length&&x.getClientRects().length).slice(0,40)
 const box=x=>{const b=x.getBoundingClientRect();return [b.left,b.top,b.width,b.height].map(Math.round)}
 function defect(x){
  const b=x.getBoundingClientRect(),range=document.createRange()
  range.selectNodeContents(x)
  const t=range.getBoundingClientRect(),w=document.documentElement.clientWidth
  let clip=0,hidden=!b.width||!b.height||!t.width
  for(let p=x;p;p=p.parentElement){
   const s=getComputedStyle(p),r=p.getBoundingClientRect()
   if(s.visibility!=='visible'||Number(s.opacity)===0)hidden=true
   if(['hidden','clip'].includes(s.overflowX))clip=Math.max(clip,t.right-r.right,r.left-t.left,p===x&&p.clientWidth?p.scrollWidth-p.clientWidth:0)
   if(['hidden','clip'].includes(s.overflowY))clip=Math.max(clip,t.bottom-r.bottom,r.top-t.top,p===x&&p.clientHeight?p.scrollHeight-p.clientHeight:0)
  }
  return Math.round(Math.max(clip,-t.left,t.right-w,-b.left,b.right-w,hidden?999:0))
 }
 const extra=document.createElement('style')
 if(patch){extra.textContent=patch;document.head.append(extra)}
 const result=[]
 for(const [text,scale,rtl] of rows){
  el.textContent=text||original.map(x=>x.nodeType===3?x.textContent:'').join('')
  if(scale!==100)el.style.setProperty('font-size',font*scale/100+'px','important')
  if(rtl)el.dir='rtl'
  const range=document.createRange();range.selectNodeContents(el)
  const rect=el.getBoundingClientRect(),t=range.getBoundingClientRect()
  const score=defect(el)
  const others=peers.map((x,i)=>[i,defect(x),...box(x)])
  result.push({score,page:document.documentElement.scrollWidth-innerWidth,fill:Math.round(100*t.width/Math.max(1,rect.width)),bounds:box(el),others})
  if(!keep){
   el.replaceChildren(...original)
   for(const [a,val] of [['style',style],['dir',direction]])if(val===null)el.removeAttribute(a);else el.setAttribute(a,val)
  }
 }
 if(!keep)extra.remove()
 return result
}
const token=(pattern,n)=>pattern.repeat(Math.ceil(n/pattern.length)).slice(0,n)
const input=(config,c)=>{
 const [,n,scale,pattern]=c.map((x,i)=>config.axes[i][x])
 return [n||c[3]?token(pattern,n||config.nativeLength):'',scale,pattern==='العربية']
}
const isBad=x=>x.score>2
const stats=x=>({score:x.score,page:x.page,fill:x.fill,bounds:x.bounds})
function snapshot(){
 const body=document.body.cloneNode(true)
 body.querySelectorAll('script,iframe,svg,math,object,embed,link,base,meta,template,style,audio,video,source,textarea,noscript,canvas').forEach(x=>x.remove())
 const root=document.documentElement.cloneNode(false)
 for(const el of [root,body,...body.querySelectorAll('*')]){
  for(const a of [...el.attributes])if(!/^(class|id|dir|lang|data-bmui|data-stress|type|style|width|height|disabled|role|hidden|colspan|rowspan)$/.test(a.name)||/url\s*\(|image-set\s*\(/i.test(a.value))el.removeAttribute(a.name)
 }
 const it=document.createTreeWalker(body,NodeFilter.SHOW_COMMENT),comments=[]
 while(it.nextNode())comments.push(it.currentNode)
 comments.forEach(x=>x.remove())
 const css=[]
 for(const sheet of [...document.styleSheets,...document.adoptedStyleSheets]){
  if(sheet.disabled)continue
  try{for(const rule of sheet.cssRules){
   const s=rule.cssText
   if(/url\s*\(|image-set\s*\(|@import|@font-face|<\/style/i.test(s))continue
   css.push(sheet.media.mediaText?'@media '+sheet.media.mediaText+'{'+s+'}':s)
  }}catch{}
 }
 return '<!doctype html>'+root.outerHTML.split('</html>')[0]+'<head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\';style-src \'unsafe-inline\';form-action \'none\';base-uri \'none\'"><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+css.join('\n')+'</style></head>'+body.outerHTML+'</html>'
}
function changes(a,b){
 let issues=Number(a.page<=2&&b.page>2),moved=0,shift=0
 if(a.others.length!==b.others.length)issues++
 b.others.forEach((r,i)=>{
  const old=a.others[i]
  if(!old)return
  if(old[1]<=2&&r[1]>2||r[1]>old[1]+2&&old[1]>2)issues++
  const delta=Math.max(...r.slice(2).map((n,k)=>Math.abs(n-old[k+2])))
  if(delta>2){moved++;shift+=delta}
 })
 if(b.page>a.page+2&&a.page>2)issues++
 return {issues,moved,shift}
}
async function main(){
 const {values:v,positionals:a}=parseArgs({allowPositionals:true,options:{demo:bool,fixed:bool,run:str,wait:str,channel:str,engine:str,help:bool,fail:bool}})
 if(v.help)return console.log('node impact.mjs (--demo [--fixed] | LOOPBACK_URL) --run EXPLORATION_DIR [--engine TRUSTED_BINARY] [--fail]')
 ok(v.run,'Specify --run.')
 const data=json(v.run,'discovery.json'),{config:c,suite,chosen}=data,{selector}=c
 const t=target({...v,out:v.run,wait:v.wait??c.wait},a)
 ok(data.version===3&&t.route===c.route&&validSelector(selector)&&suite.length<=320&&suite.length>0,'Run and target disagree.')
 ok(Number.isInteger(c.nativeLength)&&c.nativeLength>0&&c.nativeLength<=100&&c.axes.length===4&&c.axes.every(axis=>axis.length>0&&axis.length<10)&&c.axes[0].every(w=>Number.isInteger(w)&&w>=280&&w<=2400)&&c.axes[1].every(n=>Number.isInteger(n)&&n>=0&&n<=100)&&c.axes[2].every(n=>Number.isInteger(n)&&n>=100&&n<=250)&&c.axes[3].every(s=>typeof s==='string'&&s.length&&s.length<30),'Invalid case axes.')
 const valid=g=>g.length===4&&g.every((x,i)=>Number.isInteger(x)&&x>=0&&x<c.axes[i].length)
 ok(valid(chosen)&&suite.every(x=>valid(x.genes)),'Check case coordinates.')
 const out=join(v.run,'impact')
 mkdirSync(out,{mode:0o700})
 const flags={blocked:0,errors:0},browser=await launch(v)
 try{
  ok(c.browser===browser.version(),'Use the same browser version.')
  const css=props=>(/^(html\b|:root)/.test(selector)?'':':root ')+selector+' { '+props+' }'
  const candidates=[
   ['Wrap only','overflow-wrap:anywhere;'],
   ['Normal spacing','white-space:normal;'],
   ['Flexible wrap',fixedStyle],
   ['Flexible height',fixedStyle+'height:auto;max-height:none;padding-block:0.5em;'],
   ['Full row',fixedStyle+'width:100%;flex:none;']
  ].map(([name,body],id)=>({name,id,css:css(body),solved:0,remaining:0,regressed:0,issues:0,moved:0,shift:0,problems:[]}))
  const total=suite.filter(isBad).length
  let page,original
  const levels=c.axes[0]
  for(const [i,w] of levels.entries()){
    const subset=suite.filter(x=>x.genes[0]===i)
    if(!subset.length)continue
    const p=await open(browser,v,t,w,flags)
    const rows=subset.map(x=>input(c,x.genes))
    const base=await p.evaluate(probe,{selector,rows})
    ok(base.every((m,j)=>JSON.stringify(stats(m))===JSON.stringify(stats(subset[j]))),'Observed layout changed. Create a fresh exploration.')
    for(const candidate of candidates){
     const results=await p.evaluate(probe,{selector,rows,patch:candidate.css})
     results.forEach((r,j)=>{
      const a=base[j],diff=changes(a,r)
      if(isBad(a))candidate[isBad(r)?'remaining':'solved']++
      else if(isBad(r))candidate.regressed++
      candidate.issues+=diff.issues
      candidate.moved+=diff.moved
      candidate.shift+=diff.shift
      if(isBad(r)||diff.issues)candidate.problems.push({genes:subset[j].genes,score:r.score,newIssues:diff.issues})
     })
    }
    if(i===chosen[0]){page=p;original=base[subset.findIndex(x=>pts(x.genes)===pts(chosen))]}
    else await p.context().close()
  }
  ok(!flags.errors&&page&&original,'Cannot confirm the selected case. Inspect page exceptions.')
  const costs=candidates.map(x=>[x.issues+x.regressed,x.remaining,x.moved,x.shift,x.id])
  const sorted=v.engine?engine(v.engine,'rank\n'+costs.map(x=>x.join(' ')).join('\n')).map(Number):costs.sort((a,b)=>{for(let i=0;i<a.length;i++)if(a[i]!==b[i])return a[i]-b[i];return 0}).map(r=>r[4])
  ok(new Set(sorted).size===5&&sorted.every(k=>Number.isInteger(k)&&!!candidates[k]),'Invalid engine result.')
  const ranked=sorted.map(i=>candidates[i])
  const best=ranked[0],approved=total>0&&!best.remaining&&!best.issues&&!best.regressed
  const sample=input(c,chosen)
  let isolated=false
  if(total){
    const width=levels[chosen[0]]
    const states=['',candidates[0].css,best.css]
    const live=[]
    let html
    for(const [i,patch] of states.entries()){
      const pg=await open(browser,v,t,width,flags)
      const [m]=await pg.evaluate(probe,{selector,rows:[sample],patch,keep:true})
      live.push(stats(m))
      if(!i){
       ok(JSON.stringify(live[0])===JSON.stringify(stats(original)),'The chosen layout was unstable.')
       html=await pg.evaluate(snapshot)
      }
      await pg.screenshot({path:join(out,['original.png','probe.png','best.png'][i]),animations:'disabled',caret:'hide'})
      await pg.context().close()
    }
    if(html.length<2500000){
      const pg=await browser.newPage({javaScriptEnabled:false,viewport:{width,height:860},reducedMotion:'reduce'})
      await pg.route('**/*',r=>r.abort())
      await pg.setContent(html)
      try{
       const tests=[]
       for(const patch of states){
        const [m]=await pg.evaluate(probe,{selector,rows:[['',100,false]],patch})
        tests.push(stats(m))
       }
       isolated=JSON.stringify(live)===JSON.stringify(tests)
      }catch{}
      if(isolated){
       put(out,'sample.html',html)
       put(out,'sample.json',{width,selector,css:best.css,sha:hash(html)})
      }
    }
  }
  ok(!flags.errors,'The selected preview generated page errors.')
  if(approved)put(out,'candidate.css',best.css+'\n')
  const state=!total?'clear':approved?'candidate':'review'
  put(out,'impact.json',{version:3,signature:data.signature,runHash:hash(JSON.stringify(data)),flags,total,count:suite.length,ranked,state,isolated,backend:v.engine?'Rust':'JavaScript'})
  console.log(state,'|',suite.length,'cases |',best.name,'|',best.solved,'resolved |',best.issues+best.regressed,'new flags | HTML match',isolated)
  if(v.fail&&state==='review')process.exitCode=2
 }finally{await browser.close()}
}
main().catch(fail)
