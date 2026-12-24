#!/usr/bin/env node
import {createRequire} from 'node:module'
import {parseArgs} from 'node:util'
import {mkdirSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {setTimeout as sleep} from 'node:timers/promises'
const demo=`<!doctype html><html lang="en"><title>Store search</title><style>
body{margin:40px auto;width:min(90%,470px);font:16px Arial;color:#18372c;background:#f1f5f0}main{padding:24px;background:white;border-radius:18px}
button,input{box-sizing:border-box;padding:12px;font:inherit;border:1px solid #adc3bd;border-radius:8px;width:100%}
button{margin:8px 0;background:#174d40;color:white}a{color:#146156}p{min-height:44px}img{display:block;background:#edf4dc;width:60px;height:60px}
</style><main><h1>Find a product</h1><input type="search" aria-label="Product"><button>Search</button><p role="status">Enter a product</p><a href="/details">View collection</a></main>
<script>const input=document.querySelector('input'),btn=document.querySelector('button'),result=document.querySelector('p')
let running=false,prev=''
btn.onclick=async()=>{
 if(running||prev===input.value)return
 running=true;prev=input.value;result.textContent='Searching'
 try{
  const r=await fetch('/catalog?q='+encodeURIComponent(input.value))
  const item=await r.json()
  if(!item.title)throw Error()
  result.textContent='Found '+item.title
  const img=new Image();img.alt='Product preview';img.src='/item.svg';result.append(img)
 }catch{result.textContent='Try again'}
 finally{running=false}
}</script></html>`
const str={type:'string'},bool={type:'boolean'}
function check(x,m){if(!x)throw Error(m)}
const help='node journey.mjs (--demo | LOOPBACK_URL --approved --field CSS --button CSS --result CSS --api /path --key FIELD --expect TEXT --fallback TEXT [--next CSS --destination /path]) --out NEW_DIR [--text TEXT] [--settle 1400] [--fail]'
async function main(){
 const {positionals:p,values:v}=parseArgs({allowPositionals:true,options:{demo:bool,approved:bool,out:str,field:str,button:str,result:str,api:str,key:str,expect:str,fallback:str,next:str,destination:str,settle:str,text:str,help:bool,fail:bool,channel:str}})
 if(v.help)return console.log(help)
 if(v.demo)Object.assign(v,{field:'input',button:'button',result:'p',api:'/catalog',key:'title',expect:'Found Atlas',fallback:'Try again',next:'a',destination:'/details'})
 check(v.out&&(v.demo?!p.length:p.length===1&&v.approved)&&v.field&&v.button&&v.result&&v.expect&&v.fallback&&v.expect!==v.fallback&&/^\/[^/]/.test(v.api||'')&&/^[\w-]{1,90}$/.test(v.key||'')&&!!v.next===!!v.destination,help)
 const url=new URL(v.demo?'http://127.0.0.1/':p[0])
 const settle=Number(v.settle??1400),text=v.text??'Atlas'
 check(['http:','https:'].includes(url.protocol)&&['localhost','127.0.0.1','[::1]'].includes(url.hostname)&&!url.username&&!url.password&&text.length<=120&&Number.isInteger(settle)&&settle>=900&&settle<=12000&&(!v.channel||['chrome','msedge'].includes(v.channel)),help)
 const out=resolve(v.out)
 mkdirSync(out,{mode:0o700})
 const {chromium}=createRequire(import.meta.url)('playwright')
 const browser=await chromium.launch({channel:v.channel})
 const results=[]
 try{
  for(const mode of ['control','slow','offline','images','incomplete']){
   const ctx=await browser.newContext({viewport:{width:390,height:790},reducedMotion:'reduce',serviceWorkers:'block',acceptDownloads:false})
   const row={mode,calls:0,injections:0,blocked:0,errors:0,navigation:'not requested',state:'error'}
   results.push(row)
   let active=false
   try{
    await ctx.routeWebSocket('**/*',ws=>{row.blocked++;return ws.close()})
    await ctx.route('**/*',async r=>{
     try{
      const req=r.request(),u=new URL(req.url())
      if(u.origin!==url.origin||!['GET','HEAD'].includes(req.method())){row.blocked++;return await r.abort()}
      const hit=active&&u.pathname===v.api
      if(hit)row.calls++
      if(active&&mode==='offline'){if(hit)row.injections++;return await r.abort('internetdisconnected')}
      if(mode==='images'&&req.resourceType()==='image'){row.injections++;return await r.abort()}
      if(hit&&mode==='slow'){row.injections++;await sleep(650)}
      if(v.demo){
       if(u.pathname==='/')return await r.fulfill({contentType:'text/html',body:demo})
       if(u.pathname==='/details')return await r.fulfill({contentType:'text/html',body:'<h1>Collection</h1>'})
       if(u.pathname==='/item.svg')return await r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="60" height="60"><circle cx="30" cy="30" r="20" fill="#769b39"/></svg>'})
       if(hit){
        if(mode==='incomplete')row.injections++
        return await r.fulfill({json:mode==='incomplete'?{}:{title:'Atlas'}})
       }
       return await r.fulfill({status:404})
      }
      const resp=await r.fetch({maxRedirects:0,timeout:9000})
      const loc=resp.headers().location
      if(loc&&new URL(loc,u).origin!==url.origin){row.blocked++;return await r.abort()}
      if(hit&&mode==='incomplete'&&resp.ok()&&/json/i.test(resp.headers()['content-type']||'')){
       const data=await resp.json()
       if(data&&Object.hasOwn(data,v.key)){
        delete data[v.key];row.injections++
        return await r.fulfill({status:resp.status(),json:data})
       }
      }
      await r.fulfill({response:resp})
     }catch{row.errors++;await r.abort().catch(()=>{})}
    })
    const page=await ctx.newPage()
    page.setDefaultTimeout(5000)
    page.on('pageerror',()=>row.errors++)
    const response=await page.goto(url.href,{waitUntil:'domcontentloaded'})
    check(response?.ok()&&new URL(page.url()).origin===url.origin,'Navigation failed')
    const field=page.locator(v.field)
    check(await field.evaluate(e=>e.tagName==='TEXTAREA'||e.tagName==='INPUT'&&['text','search'].includes(e.type)),'Use a search field')
    active=true
    await field.fill('')
    await field.pressSequentially(text,{delay:18})
    await page.locator(v.button).dblclick({delay:55})
    await page.waitForTimeout(settle)
    const status=(await page.locator(v.result).innerText()).trim()
    row.matched=status.includes(['offline','incomplete'].includes(mode)?v.fallback:v.expect)
    row.shot=mode+'.png'
    await page.screenshot({path:join(out,row.shot),animations:'disabled'})
    active=false
    if(v.next&&mode==='control'){
     const link=page.locator(v.next)
     const href=await link.getAttribute('href')
     const next=new URL(href||'',page.url())
     check(href&&next.origin===url.origin&&next.pathname===v.destination,'Unexpected navigation target')
     const [res]=await Promise.all([page.waitForURL(u=>u.origin===url.origin&&u.pathname===v.destination),link.click()])
     row.navigation=new URL(page.url()).pathname===v.destination?'reached':'review'
    }
    row.state=!row.calls||mode!=='control'&&!row.injections?'incomplete':row.errors||row.blocked||!row.matched||row.calls!==1||row.navigation==='review'?'review':'pass'
   }catch{row.note='Inspect the route, selector, timing, navigation and test fixture.'}
   finally{await ctx.close()}
   console.log(mode,row.state,'| matched calls',row.calls,'| fault hits',row.injections)
  }
 }finally{await browser.close()}
 const data={schema:3,results}
 writeFileSync(join(out,'journey.json'),JSON.stringify(data,null,2),{flag:'wx'})
 const md=['# Interaction checks','','Typed with 18 ms between characters and double-clicked the selected action. The slow trial held the matching request for 650 ms. The offline trial blocked requests after initial page load.','','| Mode | Status | API requests | Fault hits | Page or route errors | Status text matched | Navigation |','|---|---|---:|---:|---:|---|---|',...results.map(r=>'| '+[r.mode,r.state,r.calls,r.injections,r.errors,r.matched??'unknown',r.navigation].join(' | ')+' |'),'','Review request counts against application debounce behavior. The image check confirms the text outcome under blocked images. Inspect the actual image fallback visually.']
 writeFileSync(join(out,'journey.md'),md.join('\n'),{flag:'wx'})
 if(results.some(r=>r.state==='error'))process.exitCode=1
 else if(v.fail&&results.some(r=>r.state!=='pass'))process.exitCode=2
}
main().catch(e=>{console.error('Journey:',e.code||e.message.split('\n')[0]);process.exitCode=1})
