#!/usr/bin/env node
import {createRequire} from 'node:module'
import {createHash} from 'node:crypto'
import {readFileSync,lstatSync,mkdirSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {parseArgs} from 'node:util'

const usage='node repro.mjs (--demo | --sample IMPACT_DIR | LOOPBACK_URL --selector CSS) --out NEW_DIR [--audit DIR --case 320-name] [--stress none|name|label|price] [--widths 320,390,768,1024,1440] [--wait 350] [--budget 240] [--channel chrome|msedge] [--fail]'
const check=(test,msg)=>{if(!test)throw Error(msg)}
// Live captures and isolated reductions use the same measurement code.
function study(o){
  const {selector,stress,patches}=o
  const get=d=>{
    const nodes=d.querySelectorAll(selector)
    return nodes.length===1?nodes[0]:null
  }
  function measure(d,el){
    const rect=el.getBoundingClientRect(),w=d.documentElement.clientWidth
    let clip=0,visible=rect.width>0&&rect.height>0
    const range=d.createRange()
    range.selectNodeContents(el)
    const t=range.getBoundingClientRect()
    for(let e=el;e;e=e.parentElement){
      const s=d.defaultView.getComputedStyle(e),r=e.getBoundingClientRect()
      if(s.visibility!=='visible'||Number(s.opacity)===0)visible=false
      if(['hidden','clip'].includes(s.overflowX))clip=Math.max(clip,t.right-r.right,r.left-t.left)
      if(['hidden','clip'].includes(s.overflowY))clip=Math.max(clip,t.bottom-r.bottom,r.top-t.top)
      if(e===el&&e.clientWidth&&['hidden','clip'].includes(s.overflowX))clip=Math.max(clip,e.scrollWidth-e.clientWidth)
      if(e===el&&e.clientHeight&&['hidden','clip'].includes(s.overflowY))clip=Math.max(clip,e.scrollHeight-e.clientHeight)
    }
    const page=Math.max(0,d.documentElement.scrollWidth-w)
    const outside=Math.max(0,-rect.left,rect.right-w,-t.left,t.right-w)
    return {page,clip:Math.round(clip),outside:Math.round(outside),visible,left:rect.left,right:rect.right,height:rect.height}
  }
  function run(d,mode,leave=false){
    const el=get(d)
    if(!el||el.children.length||!el.textContent.trim())return null
    const original=el.textContent
    const value={none:original,name:'Alexandria'.repeat(10),price:'Rp999.999.999.999.999',label:original+' · '+original.trim()+' (preview)'}[stress]
    const css=patches[mode]
    let extra
    if(css){extra=d.createElement('style');extra.textContent=css;d.head.appendChild(extra)}
    if(mode!==0&&mode!==4)el.textContent=value
    const data=measure(d,el)
    if(!leave){extra?.remove();if(el.textContent!==original)el.textContent=original}
    return data
  }
  if(o.action==='verify'){
    const el=get(document)
    return el?measure(document,el):null
  }
  if(o.action==='live'){
    const el=get(document)
    if(!el||el.children.length||!el.textContent.trim()||!(el instanceof HTMLElement))throw Error('Choose one non-empty HTML text leaf at every width.')
    if(o.mode===0)window.__bmText=el.textContent
    el.textContent=window.__bmText
    document.querySelector('style[data-bmui-live-style]')?.remove()
    const result=run(document,o.mode,true)
    if(patches[o.mode])document.head.lastElementChild.setAttribute('data-bmui-live-style','')
    return result
  }
  if(o.action==='snapshot'){
    const clean=document.body.cloneNode(true)
    clean.querySelectorAll('script,style,template,link,meta,base,iframe,object,embed,noscript,svg,math,textarea,canvas,audio,video,picture source').forEach(e=>e.remove())
    const scrub=e=>{
      for(const a of [...e.attributes]){
        if(!/^(class|dir|lang|id|type|role|width|height|style|hidden|disabled|data-bmui|colspan|rowspan)$/i.test(a.name)||/url\s*\(|image-set\s*\(/i.test(a.value))e.removeAttribute(a.name)
      }
    }
    const html=document.documentElement.cloneNode(false)
    scrub(html)
    scrub(clean)
    for(const e of clean.querySelectorAll('*'))scrub(e)
    const walker=document.createTreeWalker(clean,NodeFilter.SHOW_COMMENT)
    const comments=[]
    while(walker.nextNode())comments.push(walker.currentNode)
    comments.forEach(x=>x.remove())
    let omitted=0
    const rules=[]
    for(const sheet of [...document.styleSheets,...document.adoptedStyleSheets]){
      if(sheet.disabled)continue
      try{
        for(const rule of sheet.cssRules){
          const css=rule.cssText
          if(/url\s*\(|image-set\s*\(|@import|@font-face|<\/style|javascript:/i.test(css)){omitted++;continue}
          const media=sheet.media.mediaText
          rules.push(media&&media!=='all'?'@media '+media+'{'+css+'}':css)
        }
      }catch{omitted++}
    }
    return {html:html.outerHTML.split('</html>')[0],body:clean.outerHTML,rules,omitted}
  }
  const {snapshot:s,expected,widths,budget}=o
  const policy='<meta http-equiv="Content-Security-Policy" content="default-src \'none\';style-src \'unsafe-inline\';form-action \'none\';base-uri \'none\'">'
  function render(body,rules,patch=''){
    return '<!doctype html>\n'+s.html+'<head><meta charset="utf-8">'+policy+'<meta name="viewport" content="width=device-width, initial-scale=1"><title>BreakMyUI · Layout reproduction</title><style>\n'+rules.join('\n')+'\n'+patch+'\n</style></head>\n'+body+'\n</html>'
  }
  const frames=widths.map(w=>{
    const f=document.createElement('iframe')
    f.setAttribute('sandbox','allow-same-origin')
    f.style.cssText='position:absolute;left:-6000px;top:0;border:0;width:'+w+'px;height:'+(o.sample?860:w<600?780:900)+'px'
    document.body.append(f)
    return f
  })
  function load(f,code){
    const d=f.contentDocument
    d.open();d.write(code);d.close()
    return d
  }
  const docs=frames.map(f=>load(f,render(s.body,s.rules)))
  const match=(m,r)=>JSON.stringify(m)===JSON.stringify(r)
  const same=()=>docs.every((d,i)=>expected[i].every((r,j)=>match(run(d,j),r)))
  if(!same())return {reason:'The stripped static HTML differs from the live page. Check responsive DOM changes, fonts, animations and excluded assets.'}
  const count=()=>docs[0].body.querySelectorAll('*').length
  const elements=count(),rules=s.rules.slice()
  let attempts=0
  // Keep a removal only when every viewport and every control agrees.
  const lists=docs.map(d=>[...d.body.querySelectorAll('*')])
  for(let i=0;i<elements&&attempts<budget/2;i++){
    const group=lists.map(l=>l[i])
    if(!group[0].isConnected||group[0].contains(get(docs[0])))continue
    const positions=group.map(e=>[e.parentNode,e.nextSibling])
    group.forEach(e=>e.remove())
    attempts++
    if(!same())group.forEach((e,j)=>positions[j][0].insertBefore(e,positions[j][1]))
  }
  function update(css){for(const d of docs)d.head.querySelector('style').textContent=css.join('\n')}
  for(let span=Math.max(1,2**Math.floor(Math.log2(Math.max(1,rules.length/2))));span>=1&&attempts<budget;span/=2){
    for(let i=rules.length;i>0&&attempts<budget;i-=span){
      const j=Math.max(0,i-span),trial=rules.slice(0,j).concat(rules.slice(i))
      update(trial);attempts++
      if(same())rules.splice(j,i-j)
      else update(rules)
    }
  }
  const kept=count(),markup=docs[0].body.outerHTML
  const clean=render(markup,rules)
  for(const f of frames)load(f,clean)
  if(!same())return {reason:'Reopening the reduced document changed the measured behavior.'}
  run(docs[0],1,true)
  const body=docs[0].body.outerHTML
  const exports=[1,2,3].map(mode=>render(body,rules,patches[mode]))
  for(const [j,code] of exports.entries()){
    for(const [i,f] of frames.entries()){
      const d=load(f,code),el=get(d)
      if(!el||!match(measure(d,el),expected[i][j+1]))return {reason:'Final offline files did not preserve the same measurements.'}
    }
  }
  return {exports,elements:[elements,kept],rules:[s.rules.length,rules.length],attempts}
}

async function main(){
  const str={type:'string'},bool={type:'boolean'}
  const {positionals:args,values:v}=parseArgs({allowPositionals:true,options:{demo:bool,sample:str,audit:str,case:str,help:bool,selector:str,out:str,stress:str,widths:str,wait:str,budget:str,channel:str,fail:bool}})
  if(v.help)return console.log(usage)
  let sample,html
  if(v.sample){
    check(!v.audit&&!v.case&&!v.selector&&!v.stress&&!v.demo&&!v.widths,'Use --sample with --out and no other target.')
    const read=name=>{
      const f=join(v.sample,name),st=lstatSync(f)
      check(st.isFile()&&st.nlink===1&&st.size<8000000,'Invalid sample file.')
      return readFileSync(f,'utf8')
    }
    sample=JSON.parse(read('sample.json'))
    html=read('sample.html')
    check(createHash('sha256').update(html).digest('hex')===sample.sha&&typeof sample.css==='string'&&sample.css.length<=500&&!/[<>@]|url\s*\(/i.test(sample.css),'Invalid or changed sample.')
    v.demo=true;v.selector=sample.selector;v.stress='none';v.widths=String(sample.width)
  }
  let source
  if(v.audit||v.case){
    check(v.audit&&v.case&&!v.selector&&!v.stress,'Use --audit DIR with --case ID or supply selector and stress directly.')
    const file=join(v.audit,'report.json'),st=lstatSync(file)
    check(st.isFile()&&st.size<4000000,'Select a local audit JSON file under 4 MB.')
    const a=JSON.parse(readFileSync(file,'utf8'))
    const item=a.results.find(r=>r.width+'-'+r.id===v.case)
    const issue=item?.issues.find(x=>['Horizontal scroll','Clipped content'].includes(x.type))
    check(a.schema===1&&a.repro&&issue&&['base','labels','name','price'].includes(item.id),'Use a v2 base, labels, name or price layout finding.')
    v.selector=issue.selector
    v.stress=({base:'none',labels:'label'})[item.id]||item.id
    v.wait??=a.repro.wait
    v.widths??=[...new Set(a.results.map(x=>x.width))].join(',')
    source={route:a.repro.route,target:a.target,width:item.width,type:issue.type,pixels:issue.pixels}
  }
  const stress=v.stress??(v.demo?'name':'none')
  const selector=v.selector??(v.demo?(stress==='label'?'button':stress==='price'?'[data-bmui="price"]':'[data-bmui="name"]'):'')
  check(v.out&&args.length===(v.demo?0:1)&&['name','label','none','price'].includes(stress),usage)
  check(selector.length<=220&&/^[a-zA-Z0-9_.# >+~*:\[\]="()'-]+$/.test(selector)&&selector.trim(),'Use one simple CSS selector. No lists, escapes or braces.')
  const url=new URL(v.demo?'http://127.0.0.1/':args[0])
  check(['http:','https:'].includes(url.protocol)&&['localhost','127.0.0.1','[::1]'].includes(url.hostname)&&!url.username&&!url.password,'Use a trusted loopback test URL without credentials.')
  if(source)check((source.target==='Parcel · Demo')===!!v.demo&&source.route===createHash('sha256').update(url.href).digest('hex'),'Use the original audit URL or demo.')
  const widths=[...new Set((v.widths??'320,390,768,1024,1440').split(',').map(Number))]
  const wait=Number(v.wait??350),budget=Number(v.budget??240)
  check(widths.length<=8&&widths.every(w=>Number.isInteger(w)&&w>=280&&w<=2400),'Use 1–8 widths from 280 to 2400.')
  check(Number.isInteger(wait)&&wait>=0&&wait<=10000&&Number.isInteger(budget)&&budget>=1&&budget<=800,'Check --wait (0–10000) and --budget (1–800).')
  check(!v.channel||['chrome','msedge'].includes(v.channel),usage)
  const demo=sample?new Map([['/',{body:html,contentType:'text/html; charset=utf-8'}]]):v.demo?new Map([
    ['/',{contentType:'text/html; charset=utf-8',body:"<!doctype html>\n<html lang=\"en\">\n<head>\n<meta charset=\"utf-8\">\n<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n<title>Parcel Supply · Order summary</title>\n<style>\n*{box-sizing:border-box}html{color-scheme:light dark;--paper:#fff;--ink:#193830;--muted:#62716d;--line:#e0e5df;--wash:#eef1eb}\nbody{margin:0;background:var(--wash);color:var(--ink);font-family:Arial,sans-serif;font-size:15px}\nmain{width:min(100% - 32px,390px);margin:32px auto}\nheader,section,footer,.line{display:flex;align-items:center;justify-content:space-between;gap:12px}\nheader{margin-bottom:24px}header strong{letter-spacing:-.8px;font-size:21px}header span,.note,small{font-size:12px;color:var(--muted)}\narticle{background:var(--paper);padding:22px;border-radius:20px;box-shadow:0 8px 30px #19383008}\nh1{font-size:24px;letter-spacing:-.8px;margin:0 0 24px}\nsection{justify-content:start;margin-bottom:20px}section div{display:grid;gap:6px}\nimg{border-radius:12px;flex:none}small{line-height:1.35}\n.line,footer{border-top:1px solid var(--line);padding:16px 0}\n.line span{color:var(--muted);font-size:13px}\n.line b{white-space:nowrap}\nfooter{font-size:18px}footer strong{white-space:nowrap}\nbutton{background:#c1ef7c;color:#1b381a;border:0;border-radius:12px;padding:0 20px;font:inherit;font-weight:700;height:47px;width:100%;white-space:nowrap;overflow:hidden}\n.note{text-align:center;line-height:1.5;margin-top:18px}\n@media(prefers-color-scheme:dark){html{--paper:#203b34;--ink:#eff8ef;--muted:#b4c7c1;--line:#385850;--wash:#112621}}\n</style>\n</head>\n<body>\n<main>\n<header><strong>◒ Parcel</strong><span>Checkout &nbsp; / &nbsp; 02</span></header>\n<article>\n<h1>Order summary</h1>\n<section data-bmui=\"items\">\n<img width=\"70\" height=\"74\" src=\"tote.svg\" alt=\"Green canvas tote\">\n<div><strong>Everyday tote</strong><small>Moss green · 1 item</small></div>\n</section>\n<div class=\"line\"><span>Ship to</span><b data-bmui=\"name\">Maya Putri</b></div>\n<div class=\"line\"><span>Delivery</span><b>Standard</b></div>\n<footer><b>Total</b><strong data-bmui=\"price\">Rp249.000</strong></footer>\n<button type=\"button\">Confirm order</button>\n</article>\n<p class=\"note\">Sample checkout · No payment will be taken</p>\n</main>\n</body>\n</html>\n"}],
    ['/tote.svg',{contentType:'image/svg+xml',body:"<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"70\" height=\"74\" viewBox=\"0 0 70 74\">\n  <rect width=\"70\" height=\"74\" fill=\"#f0e4c9\"/>\n  <path d=\"M23 32V22a12 12 0 0 1 24 0v10\" stroke=\"#526443\" fill=\"none\" stroke-width=\"4\"/>\n  <path d=\"M15 26h40l4 36H11Z\" fill=\"#64784a\"/>\n  <path d=\"M35 40a6 6 0 1 0 6 6h-6Z\" fill=\"#e6f19c\"/>\n</svg>\n"}]
  ]):null
  const out=resolve(v.out)
  mkdirSync(out,{mode:0o700})
  const write=(file,data)=>writeFileSync(join(out,file),data,{flag:'wx',mode:0o600})
  const {chromium}=createRequire(import.meta.url)('playwright')
  const browser=await chromium.launch({channel:v.channel})
  const patch=body=>(/^(html\b|:root)/.test(selector)?'':':root ')+selector+' { '+body+' }'
  const weak=patch('overflow-wrap: anywhere;')
  const fix=sample?.css??patch('white-space: normal; overflow-wrap: anywhere; min-width: 0; max-width: 100%;'+(stress==='label'?' height: auto; min-height: 3em; padding-block: 0.5em;':''))
  const patches=['','',weak,fix,fix],expected=[]
  const report={version:2,browser:browser.version(),widths,stress,selector,weak,fix,expected,blocked:0,errors:0}
  function finish(state,reason,extra={}){
    const data={...report,...extra,state,reason}
    write('repro.json',JSON.stringify(data,null,2))
    console.log(state+' | '+reason)
    if(state==='unverified')process.exitCode=3
    else if(v.fail&&state==='review')process.exitCode=2
  }
  const bad=r=>!r.visible||r.page>2||r.clip>2||r.outside>2
  try{
    let snapshot
    if(sample)report.source='Isolated stress case';
    for(const width of widths){
      const context=await browser.newContext({javaScriptEnabled:!sample,viewport:{width,height:sample?860:width<600?780:900},reducedMotion:'reduce',serviceWorkers:'block',acceptDownloads:false})
      try{
        await context.routeWebSocket('**/*',ws=>{report.blocked++;return ws.close()})
        await context.route('**/*',async route=>{
          try{
            const r=route.request(),u=new URL(r.url())
            if(u.origin!==url.origin||!['GET','HEAD'].includes(r.method()))throw Error()
            if(demo)return await route.fulfill(demo.get(u.pathname)??{status:404})
            const response=await route.fetch({maxRedirects:0,timeout:10000})
            const location=response.headers().location
            if(location&&new URL(location,u).origin!==url.origin)throw Error()
            await route.fulfill({response})
          }catch{report.blocked++;await route.abort().catch(()=>{})}
        })
        const page=await context.newPage()
        page.setDefaultTimeout(12000)
        page.on('pageerror',()=>report.errors++)
        const response=await page.goto(url.href,{waitUntil:'domcontentloaded'})
        check(response?.ok()&&new URL(page.url()).origin===url.origin,'Check the local server and route.')
        await page.waitForTimeout(wait)
        await page.waitForFunction(sel=>document.querySelector(sel)?.textContent?.trim(),selector,{timeout:5000})
        await page.evaluate(()=>Promise.race([document.fonts.ready,new Promise(r=>setTimeout(r,2000))]))
        const total=await page.locator('body *').count()
        check(total<=5000,'Use a smaller page with at most 5000 elements.')
        if(!snapshot){
          snapshot=await page.evaluate(study,{action:'snapshot'})
          check(snapshot.rules.length<=6000&&JSON.stringify(snapshot).length<=3000000,'Select a smaller component page.')
          report.omitted=snapshot.omitted
        }
        const row=[]
        for(const mode of [0,1,2,3,4]){
          const data=await page.evaluate(study,{action:'live',mode,selector,stress,patches})
          check(data?.visible,'The target must stay visible in every trial.')
          row.push(data)
          if(mode>=1&&mode<=3){
            await page.screenshot({path:join(out,width+'-'+mode+'.png'),animations:'disabled',caret:'hide'})
            const after=await page.evaluate(study,{action:'verify',selector})
            check(JSON.stringify(after)===JSON.stringify(data),'Layout changed while capturing. Wait for stable content and retry.')
          }
        }
        expected.push(row)
        console.log(width+' px | page overflow '+row.slice(1,4).map(x=>x.page).join(' / ')+' | clipped '+row.slice(1,4).map(x=>x.clip).join(' / '))
      }finally{await context.close()}
    }
    if(source){
      const row=expected[widths.indexOf(source.width)]?.[1]
      if(!row||row[source.type==='Horizontal scroll'?'page':'clip']!==source.pixels)return finish('unverified','The original case no longer matches. Rerun the audit or pick the affected text leaf manually.')
      report.fromCase=v.case
    }
    if(report.errors)return finish('unverified','Page exceptions occurred. Resolve them before reproducing.')
    if(!expected.some(row=>bad(row[1])))return finish('clear','No measured overflow or clipping for this target and these widths.')
    const page=await browser.newPage({javaScriptEnabled:false,reducedMotion:'reduce'})
    await page.route('**/*',r=>r.abort())
    const result=await page.evaluate(study,{selector,stress,patches,widths,sample:!!sample,snapshot,expected,budget})
    if(result.reason)return finish('unverified',result.reason)
    const {exports,...stats}=result
    const offline=await browser.newPage({javaScriptEnabled:false,reducedMotion:'reduce'})
    await offline.route('**/*',r=>r.abort())
    for(const [i,width] of widths.entries()){
      await offline.setViewportSize({width,height:sample?860:width<600?780:900})
      for(const [j,html] of exports.entries()){
        await offline.setContent(html)
        const actual=await offline.evaluate(study,{action:'verify',selector})
        if(JSON.stringify(actual)!==JSON.stringify(expected[i][j+1]))return finish('unverified','Top-level replay differs from the original page.')
      }
    }
    const resolved=expected.every(row=>!bad(row[3])&&!bad(row[4]))
    write('repro.html',exports[0])
    write('probe.html',exports[1])
    write('candidate.html',exports[2])
    write('candidate.css',fix+'\n')
    finish(resolved?'verified':'review',resolved?'The candidate cleared the measured overflow and clipping in both text states.':'The reproducer matches. The proposed style still needs work.',stats)
  }finally{await browser.close()}
}
main().catch(e=>{console.error('Repro:',e.code==='EEXIST'?'Choose a fresh output directory.':e.code||e.message.split('\n')[0]);process.exitCode=1})
