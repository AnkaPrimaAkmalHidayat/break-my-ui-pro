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
async function choose(p,requested){
 return p.evaluate(sel=>{
  const good=e=>e instanceof HTMLElement&&!e.children.length&&e.textContent.trim()&&e.getClientRects().length&&getComputedStyle(e).visibility==='visible'
  let el
  for(const s of sel?[sel]:['[data-stress]','[data-bmui=name]','[itemprop=name]','.product-title','main h2','main h1','h1','button','[data-bmui=price]','p']){
   const list=[...document.querySelectorAll(s)]
   el=list.find(good)
   if(!el)continue
   if(!sel){
    if(el.id&&/^[a-z][\w-]*$/i.test(el.id))sel='#'+el.id
    else if(list.length===1)sel=s
    else{
     const chain=[]
     for(let n=el;n&&n!==document.body;n=n.parentElement)chain.unshift(n.localName+':nth-child('+([...n.parentNode.children].indexOf(n)+1)+')')
     sel='body > '+chain.join(' > ')
    }
   }
   break
  }
  if(!el)throw Error('No text target. Use --selector with a visible HTML leaf.')
  const kind=el.matches('button,label,a')?'label':/price|amount/i.test(sel)||/^[€$£¥₹₩]|^Rp\s*\d/.test(el.textContent.trim())?'price':'title'
  return {selector:sel,kind,nativeLength:Math.min(100,el.textContent.trim().length)}
 },requested)
}
function breed(file,dims,seed,count,history){
 const sorted=history.map(x=>[...x.genes,x.score>2?100000+Math.min(x.score,900000):Math.min(99999,x.fill)])
 if(file)return engine(file,[[...dims,seed,count],...sorted].map(r=>r.join(' ')).join('\n')).map(s=>s.split(' ').map(Number))
 sorted.sort((a,b)=>b[4]-a[4])
 const seen=new Set(history.map(x=>pts(x.genes))),batch=[]
 const draw=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return (seed>>>8)%n}
 for(let i=0;i<800&&batch.length<count;i++){
  const a=sorted[draw(Math.min(8,sorted.length))],b=sorted[draw(sorted.length)]
  let c=dims.map((_,j)=>draw(2)?b[j]:a[j])
  const k=draw(4);c[k]=draw(dims[k])
  if(i%4===0)c=dims.map(draw)
  if(!seen.has(pts(c))){batch.push(c);seen.add(pts(c))}
 }
 return batch
}
async function main(){
 const {values:v,positionals:a}=parseArgs({allowPositionals:true,options:{demo:bool,fixed:bool,selector:str,out:str,wait:str,channel:str,seed:str,budget:str,engine:str,history:str,fail:bool,help:bool}})
 if(v.help)return console.log('node explore.mjs (--demo [--fixed] | LOOPBACK_URL) --out NEW_DIR [--selector CSS] [--history PRIOR_DIR] [--seed 41] [--budget 48] [--engine TRUSTED_BINARY] [--wait MS] [--fail]')
 const t=target(v,a),budget=Number(v.budget??48),seed=Number(v.seed??41)
 ok(Number.isInteger(budget)&&budget>=24&&budget<=96&&Number.isInteger(seed)&&seed>=0&&seed<=4294967200,'Choose 24–96 search cases and an unsigned seed up to 4294967200.')
 ok(!v.selector||validSelector(v.selector),'Choose a simple CSS selector.')
 const out=resolve(v.out)
 mkdirSync(out,{mode:0o700})
 const browser=await launch(v),flags={blocked:0,errors:0}
 try{
  const pages=[],widths=[1024,320,390,768,1440]
  for(const w of widths)pages.push(await open(browser,v,t,w,flags))
  const {selector,kind,nativeLength}=await choose(pages[0],v.selector)
  ok(validSelector(selector),'Use a shorter CSS selector.')
  const sets={title:[[0,14,24,36],['Atlas','W','العربية','Blue sky ']],label:[[0,10,20,32],['Continue ','Weiter','العربية','W']],price:[[0,8,12,18],['9','0','17','8']]}
  const [sizes,patterns]=sets[kind]
  const axes=[widths,sizes,[100,125,150,200],patterns],dims=axes.map(x=>x.length)
  const config={selector,kind,nativeLength,axes,route:t.route,browser:browser.version(),wait:t.wait}
  const signature=hash(JSON.stringify([selector,kind,axes,nativeLength,t.route]))
  const valid=c=>Array.isArray(c)&&c.length===4&&c.every((x,i)=>Number.isInteger(x)&&x>=0&&x<dims[i])
  const cache=new Map(),cases=[]
  async function test(c,phase){
   ok(valid(c),'Invalid search point.')
   const key=pts(c)
   if(cache.has(key))return cache.get(key)
   const [m]=await pages[c[0]].evaluate(probe,{selector,rows:[input(config,c)]})
   const row={genes:c,phase,...stats(m)}
   cache.set(key,row)
   return row
  }
  const history=[]
  if(v.history){
   const old=json(v.history,'memory.json')
   ok(old.signature===signature&&old.browser===config.browser&&old.items.length<=320,'History must match target, selector, browser and profile.')
   for(const item of old.items){
    const now=await test(item.genes,'memory')
    history.push({genes:item.genes,status:isBad(now)?item.open?'still failing':'returned':item.open?'cleared':'still clear'})
   }
  }
  const base=[0,0,0,0]
  async function add(c,n){
   const r=await test(c,n)
   cases.push({...r,phase:n})
  }
  await add(base,0)
  // Pattern is varied on a fixed synthetic text length, because length 0 retains the native string.
  for(let j=0;j<4;j++)for(let i=1;i<dims[j];i++){
   const c=base.slice();c[j]=i;if(j===3)c[1]=1
   await add(c,0)
  }
  let generation=0
  while(cases.length<budget){
   const batch=breed(v.engine,dims,seed+generation,Math.min(9,budget-cases.length),cases)
   if(!batch.length)break
   ++generation
   for(const c of batch)await add(c,generation)
  }
  const failures=cases.filter(isBad)
  const cost=r=>r.genes.filter(Boolean).length
  let witness=null
  const pool=[...failures,...[...cache.values()].filter(x=>x.phase==='memory'&&isBad(x))]
  // Put a mixed failure through all proper subsets, including the unmodified baseline.
  for(const r of pool.sort((a,b)=>cost(b)-cost(a)||b.score-a.score).slice(0,12)){
   const active=r.genes.flatMap((x,i)=>x?[i]:[])
   const comparisons=[]
   for(let mask=0;mask<2**active.length-1;mask++){
    const c=base.slice()
    active.forEach((k,i)=>{if(mask&(1<<i))c[k]=r.genes[k]})
    comparisons.push(await test(c,'subset'))
   }
   if(!comparisons.some(isBad)&&(!witness||cost(witness.case)<cost(r)))witness={case:r,controls:comparisons}
  }
  if(!witness&&pool.length)witness={case:pool[0],controls:[],unconfirmed:true}
  if(!witness){for(let i=0;i<widths.length;i++){const c=await test([i,2,0,0],'width');if(isBad(c)){witness={case:c,controls:[],unconfirmed:true};break}}}
  const chosen=witness?.case.genes??[1,2,0,0]
  const [sample,scale,rtl]=input(config,chosen),pattern=patterns[chosen[3]]
  async function boundary(axis,values,fn){
   const result=await pages[chosen[0]].evaluate(probe,{selector,rows:values.map(fn)})
   const failed=result.flatMap((x,i)=>isBad(x)?[values[i]]:[])
   const transitions=values.filter((x,i)=>i&&isBad(result[i-1])!==isBad(result[i]))
   return {axis,from:values[0],to:values.at(-1),first:failed[0]??null,transitions,failed:failed.length}
  }
  const limits=[await boundary('length',Array.from({length:100},(_,i)=>i+1),n=>[token(pattern,n),scale,rtl]),
   await boundary('scale',Array.from({length:101},(_,i)=>100+i),n=>[sample,n,rtl])]
  const wrows=[]
  for(const [idx,w] of widths.entries())wrows.push({width:w,score:(await test([idx,...chosen.slice(1)],'width')).score})
  wrows.sort((a,b)=>a.width-b.width)
  const edges=[]
  for(let i=1;i<wrows.length;i++){
    let lo=wrows[i-1],hi=wrows[i]
    if(isBad(lo)===isBad(hi))continue
    while(hi.width-lo.width>1){
      const width=Math.floor((lo.width+hi.width)/2)
      const pg=await open(browser,v,t,width,flags)
      const [x]=await pg.evaluate(probe,{selector,rows:[[sample,scale,rtl]]})
      await pg.context().close()
      if(isBad(x)===isBad(lo))lo={width,score:x.score};else hi={width,score:x.score}
    }
    edges.push([lo,hi])
  }
  ok(!flags.errors,'Page errors detected. Use a stable local preview.')
  const retained=new Set(history.map(x=>pts(x.genes)))
  for(const x of cache.values())if(isBad(x))retained.add(pts(x.genes))
  const items=[...retained].map(key=>({genes:cache.get(key).genes,open:isBad(cache.get(key))}))
  const suite=[...cache.values()]
  const data={version:3,config,signature,seed,budget,backend:v.engine?'Rust':'JavaScript',flags,cases,suite,witness,chosen,limits,wrows,edges,history,generation}
  put(out,'discovery.json',data)
  put(out,'memory.json',{signature,browser:config.browser,items})
  console.log(kind,selector,'|',cases.length,'cases |',generation,'generations |',failures.length,'search failures |',items.length,'remembered')
  if(v.fail&&items.some(x=>x.open))process.exitCode=2
 }finally{await browser.close()}
}
main().catch(fail)
