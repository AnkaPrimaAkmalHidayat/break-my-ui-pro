#!/usr/bin/env node
import { createRequire } from 'node:module'
import { createHash } from 'node:crypto'

import { parseArgs } from 'node:util'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
// Each probe runs on a fresh document. These functions are serialized by Playwright.
const scenarios = [
  {id:'base', label:'Reference', detail:'Reference layout in light mode.'},
  {id:'rtl', label:'Right to left', detail:'Reverse the root reading direction.'},
  {id:'dark', label:'Dark mode', detail:'Use a dark color preference.'},
  {id:'name', label:'Long name', detail:'A 100-character display name with no spaces.'},
  {id:'price', label:'Large price', detail:'A long rupiah amount in the selected price field.'},
  {id:'labels', label:'Long labels', detail:'Expand short labels and action text to simulate translation.'},
  {id:'text', label:'Larger text', detail:'Double computed font sizes. This is a text scaling simulation.'},
  {id:'images', label:'Missing images', detail:'Block image requests to exercise fallback content.'},
  {id:'empty', label:'Empty list', detail:'Clear the selected list in the DOM. Check the surrounding layout.'},
  {id:'slow', label:'Slow network', detail:'Add 650 ms to each request to capture a delayed load.'}
].map(s=>({width:320,height:700,...s}))

function stress({id, selectors}) {
  if(id==='rtl'){document.documentElement.dir='rtl';return 1}
  const visible = el => el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden'
  const pick = css => Array.from(document.querySelectorAll(css)).filter(visible).slice(0,500)
  const leaf = el => !el.childElementCount && el.textContent.trim()
  if (['name','price','empty'].includes(id)) {
    const target = selectors[id] || '[data-bmui="'+(id === 'empty' ? 'items' : id)+'"]'
    const list = pick(target).filter(el => id === 'empty' || leaf(el))
    for (const el of list) {
      if (id === 'empty') el.replaceChildren()
      else el.textContent = id === 'name' ? 'Alexandria'.repeat(10) : 'Rp999.999.999.999.999'
    }
    return list.length
  }
  if (id === 'labels') {
    // Preserve inline icons, nested spans, event bindings and accessible labels.
    const texts = new Set()
    for (const el of pick('button, a, label, [role="button"]')) {
      const walker = document.createTreeWalker(el,NodeFilter.SHOW_TEXT)
      let node
      while ((node=walker.nextNode())) {
        if (node.data.trim() && !node.parentElement.closest('svg, script, style, [aria-hidden="true"]') &&
            visible(node.parentElement)) texts.add(node)
      }
    }
    for (const text of texts) text.data += ' · '+text.data.trim()+' (preview)'
    return texts.size
  }
  if (id === 'text') {
    const elements = Array.from(document.querySelectorAll('body,body *')).filter(visible).slice(0,5000)
    const sizes = elements.map(el => parseFloat(getComputedStyle(el).fontSize))
    elements.forEach((el,i) => el.style.setProperty('font-size',sizes[i]*2+'px','important'))
    return elements.length
  }
  return 1
}

function measure() {
  const root = document.documentElement
  const width = root.clientWidth
  const issues = []
  const excess = root.scrollWidth - width
  const path = el => {
    const parts=[]
    for (let depth=0; el && el !== document.body && depth<4; depth++,el=el.parentElement) {
      const index = Array.from(el.parentElement?.children || []).indexOf(el)+1
      parts.unshift(el.localName+':nth-child('+index+')')
    }
    return parts.join(' > ') || 'body'
  }
  const all = Array.from(document.querySelectorAll('body *'))
  const shown = all.slice(0,5000).filter(el => el instanceof HTMLElement && el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden')
  if (excess > 2) {
    const suspect = shown.find(el => {
      const box = el.getBoundingClientRect()
      return box.right > width+2 && box.left >= 0
    }) || shown.find(el => el.textContent.trim() && el.scrollWidth>el.clientWidth+2 &&
      el.getBoundingClientRect().left+el.scrollWidth>width+2 &&
      getComputedStyle(el).overflowX==='visible' &&
      Array.from(el.childNodes).some(node=>node.nodeType===Node.TEXT_NODE && node.data.trim()))
    issues.push({type:'Horizontal scroll', selector:suspect ? path(suspect) : 'html', pixels:excess,
      tip:'Check fixed widths, flex min-width and wrapping at this width.'})
  }
  for (const el of shown) {
    if (issues.length >= 12) break
    if (!el.clientWidth || !el.clientHeight || !el.textContent.trim()) continue
    const style = getComputedStyle(el)
    const dx = el.scrollWidth-el.clientWidth
    const dy = el.scrollHeight-el.clientHeight
    const cuts = value => ['hidden','clip'].includes(value)
    if (dx>2 && cuts(style.overflowX) || dy>2 && cuts(style.overflowY)) {
      issues.push({type:'Clipped content', selector:path(el), pixels:Math.max(cuts(style.overflowX)?dx:0,cuts(style.overflowY)?dy:0),
        tip:'Check whether truncation is intentional. Try wrapping the label and allowing more height.'})
    }
  }
  const flag=(type,el,tip)=>{if(issues.length<20)issues.push({type,selector:path(el),tip,category:'accessibility'})}
  if(!document.documentElement.lang.trim()) flag('Language missing',document.documentElement,'Set the lang attribute to the page language.')
  if(!document.title.trim()) flag('Missing title',document.documentElement,'Give the page a descriptive title.')
  let level=0
  for(const el of shown){
    if(el.matches('img:not([alt])')) flag('Missing alt',el,'Add a text alternative or an empty alt for decoration.')
    const labelled=el.getAttribute('aria-label')?.trim() || el.getAttribute('title')?.trim() ||
      el.getAttribute('aria-labelledby')?.split(/\s+/).some(x=>document.getElementById(x)?.textContent.trim()) ||
      [...(el.labels||[])].some(l=>l.textContent.trim())
    if(el.matches('button,[role=button],a[href]')&&!labelled&&!el.innerText.trim()&&!el.querySelector('img[alt]:not([alt=""]),svg title'))flag('Check control name',el,'Give the action a visible name or an accessible label.')
    if(el.matches('textarea,select,input:not([type=hidden],[type=button],[type=reset],[type=submit],[type=image])')&&!labelled)flag('Check field label',el,'Associate a label with this field.')
    if(/^H[1-6]$/.test(el.tagName)){
      const n=Number(el.tagName[1])
      if(level&&n>level+1)flag('Heading jump',el,'Review the heading hierarchy.')
      level=n
    }
  }
  return {issues,limited:all.length>5000 || issues.length>=12}
}

const help = `BreakMyUI Pro | Node 20+ and Playwright
  node audit.mjs --demo
  node audit.mjs http://127.0.0.1:3000/checkout --out NEW_FOLDER
  node audit.mjs https://example.org --allow-remote --only base,rtl,labels

  --widths LIST  320,390,768,1024,1440 by default (up to eight widths)\n  --name CSS     Leaf text elements to replace with 100 characters
  --price CSS    Leaf text elements to replace with a large rupiah amount
  --empty CSS    List containers whose children should be removed
  --only IDS     Comma-separated scenario IDs: ${scenarios.map(s=>s.id).join(', ')}
  --wait MS      Settle time after DOMContentLoaded (default 350, maximum 10000)
  --channel NAME Use installed chrome or msedge instead of Playwright Chromium
  --fail         Exit 2 on layout findings, 1 on runtime errors, 0 otherwise

Only same-origin GET/HEAD traffic is allowed. Service workers and WebSockets
are blocked. Screenshots can contain private data. Use a disposable test site.`

async function runScenario(browser, url, demo, s, options, out) {
  const {id,width,height} = s
  const ctx = await browser.newContext({
    viewport:{width,height},colorScheme:id==='dark'?'dark':'light',
    reducedMotion:'reduce', serviceWorkers:'block',acceptDownloads:false
  })
  const item = {...s, status:'error',issues:[],blocked:0,errors:0}
  const origin = url.origin
  let images = 0
  try {
    await ctx.routeWebSocket('**/*', ws => { item.blocked++; return ws.close() })
    await ctx.route('**/*', async route=>{
      const req = route.request()
      const here = new URL(req.url())
      // Playwright may follow redirects within a routed request. Fetch one hop
      // at a time to avoid automatically contacting another origin.
      if (here.origin !== origin || !['GET','HEAD'].includes(req.method())) {
        item.blocked++
        return route.abort()
      }
      if (id==='images' && req.resourceType()==='image') {
        images++
        return route.abort()
      }
      try {
        if (id==='slow') await delay(650)
        if (demo) return await route.fulfill(demo.get(here.pathname) ?? {status:404})
        const response = await route.fetch({maxRedirects:0,timeout:12000})
        const location = response.headers().location
        if (location && response.status()>=300 && response.status()<400 && new URL(location,here).origin!==origin) {
          item.blocked++
          return await route.abort()
        }
        await route.fulfill({response})
      } catch {
        await route.abort().catch(()=>{})
      }
    })
    const page = await ctx.newPage()
    page.setDefaultTimeout(15000)
    page.on('pageerror',error=>{
      // Chromium already disables service workers in opaque sandboxed frames.
      // Playwright's injected serviceWorkers:block probe then throws before
      // any app code runs. Keep errors from the site's own scripts visible.
      if (error.name==='SecurityError' && error.message.includes("Failed to read the 'serviceWorker' property") &&
          error.message.includes('context is sandboxed') &&
          /at <anonymous>:3:15\s+at <anonymous>:5:7\s*$/.test(error.stack||'')) return
      item.errors++
    })
    const response = await page.goto(url.href,{waitUntil:'domcontentloaded'})
    if (!response?.ok() || new URL(page.url()).origin!==origin) {
      item.note = 'Navigation did not return a successful same-origin page.'
      return item
    }
    await page.waitForTimeout(options.wait)
    const matched = await page.evaluate(stress,{id,selectors:{name:options.name,price:options.price,empty:options.empty}})
    await page.waitForTimeout(120)
    if (!item.errors && (id==='images' ? !images : !matched)) {
      item.status='skipped'
      item.note = id==='images'?'No image request to block.':'No matching visible element. Check the selector or supply a fixture.'
      return item
    }
    const {issues,limited} = await page.evaluate(measure)
    item.issues = issues
    if (limited) item.note='Results may be partial due to the scan limit.'
    if (item.errors) item.issues.push({type:'Page exception',selector:'window',tip:'Reproduce in a clean tab and review the browser console.'})
    const file=width+'-'+id+'.png'
    await page.screenshot({path:join(out,file),animations:'disabled',caret:'hide',timeout:8000})
    item.image=file
    item.status=item.issues.length?'review':'clear'
  } catch (error) {
    item.note=error.name==='TimeoutError'?'Page or screenshot timed out.':'Could not load or measure this case. Check the URL, response, redirects and CSS selectors.'
  } finally {
    await ctx.close()
  }
  return item
}

async function main() {
  const {values:v,positionals:args}=parseArgs({allowPositionals:true,options:{
    widths:{type:'string'},demo:{type:'boolean'},out:{type:'string'},only:{type:'string'},wait:{type:'string'},
    name:{type:'string'},price:{type:'string'},empty:{type:'string'},channel:{type:'string'},
    'allow-remote':{type:'boolean'},fail:{type:'boolean'},help:{type:'boolean',short:'h'}
  }})
  if (v.help) return console.log(help)
  if (v.demo ? args.length!==0 : args.length!==1) throw Error('Specify one URL or --demo. See --help.')
  let url
  try { url=new URL(v.demo?'http://127.0.0.1/':args[0]) } catch { throw Error('Invalid URL.') }
  if (!['http:','https:'].includes(url.protocol) || url.username || url.password) throw Error('Use HTTP(S) without embedded credentials.')
  if (!['localhost','127.0.0.1','[::1]'].includes(url.hostname) && (!v['allow-remote'] || url.protocol!=='https:')) {
    throw Error('Use a loopback URL or explicitly authorize an HTTPS site with --allow-remote.')
  }
  const ids=v.only?.split(',') ?? scenarios.map(s=>s.id)
  if (!ids.length||new Set(ids).size!==ids.length||!ids.every(id=>scenarios.some(s=>s.id===id))) throw Error('Unknown scenario. See --help.')
  v.wait=Number(v.wait ?? 350)
  if (!Number.isInteger(v.wait) || v.wait<0 || v.wait>10000) throw Error('Use --wait 0 through 10000.')
  if (v.channel && !['msedge','chrome'].includes(v.channel)) throw Error('Use --channel chrome or msedge.')
  let chromium
  const widths=[...new Set((v.widths??'320,390,768,1024,1440').split(',').map(Number))]
  if(widths.length>8||widths.some(x=>!Number.isInteger(x)||x<280||x>2400)) throw Error('Choose 1–8 widths between 280 and 2400.')
  try { ({chromium}=createRequire(import.meta.url)('playwright')) }
  catch { throw Error('Provide the trusted Playwright module via NODE_PATH. See SKILL.md.') }
  const demo=v.demo?new Map([
    ['/',{contentType:'text/html; charset=utf-8',body:"<!doctype html>\n<html lang=\"en\">\n<head>\n<meta charset=\"utf-8\">\n<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n<title>Parcel Supply · Order summary</title>\n<style>\n*{box-sizing:border-box}html{color-scheme:light dark;--paper:#fff;--ink:#193830;--muted:#62716d;--line:#e0e5df;--wash:#eef1eb}\nbody{margin:0;background:var(--wash);color:var(--ink);font-family:Arial,sans-serif;font-size:15px}\nmain{width:min(100% - 32px,390px);margin:32px auto}\nheader,section,footer,.line{display:flex;align-items:center;justify-content:space-between;gap:12px}\nheader{margin-bottom:24px}header strong{letter-spacing:-.8px;font-size:21px}header span,.note,small{font-size:12px;color:var(--muted)}\narticle{background:var(--paper);padding:22px;border-radius:20px;box-shadow:0 8px 30px #19383008}\nh1{font-size:24px;letter-spacing:-.8px;margin:0 0 24px}\nsection{justify-content:start;margin-bottom:20px}section div{display:grid;gap:6px}\nimg{border-radius:12px;flex:none}small{line-height:1.35}\n.line,footer{border-top:1px solid var(--line);padding:16px 0}\n.line span{color:var(--muted);font-size:13px}\n.line b{white-space:nowrap}\nfooter{font-size:18px}footer strong{white-space:nowrap}\nbutton{background:#c1ef7c;color:#1b381a;border:0;border-radius:12px;padding:0 20px;font:inherit;font-weight:700;height:47px;width:100%;white-space:nowrap;overflow:hidden}\n.note{text-align:center;line-height:1.5;margin-top:18px}\n@media(prefers-color-scheme:dark){html{--paper:#203b34;--ink:#eff8ef;--muted:#b4c7c1;--line:#385850;--wash:#112621}}\n</style>\n</head>\n<body>\n<main>\n<header><strong>◒ Parcel</strong><span>Checkout &nbsp; / &nbsp; 02</span></header>\n<article>\n<h1>Order summary</h1>\n<section data-bmui=\"items\">\n<img width=\"70\" height=\"74\" src=\"tote.svg\" alt=\"Green canvas tote\">\n<div><strong>Everyday tote</strong><small>Moss green · 1 item</small></div>\n</section>\n<div class=\"line\"><span>Ship to</span><b data-bmui=\"name\">Maya Putri</b></div>\n<div class=\"line\"><span>Delivery</span><b>Standard</b></div>\n<footer><b>Total</b><strong data-bmui=\"price\">Rp249.000</strong></footer>\n<button type=\"button\">Confirm order</button>\n</article>\n<p class=\"note\">Sample checkout · No payment will be taken</p>\n</main>\n</body>\n</html>\n"}],
    ['/tote.svg',{contentType:'image/svg+xml',body:"<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"70\" height=\"74\" viewBox=\"0 0 70 74\">\n  <rect width=\"70\" height=\"74\" fill=\"#f0e4c9\"/>\n  <path d=\"M23 32V22a12 12 0 0 1 24 0v10\" stroke=\"#526443\" fill=\"none\" stroke-width=\"4\"/>\n  <path d=\"M15 26h40l4 36H11Z\" fill=\"#64784a\"/>\n  <path d=\"M35 40a6 6 0 1 0 6 6h-6Z\" fill=\"#e6f19c\"/>\n</svg>\n"}]
  ]):null
  const out=resolve(v.out ?? join('.break-my-ui-pro',new Date().toISOString().replaceAll(':','-')))
  const browser=await chromium.launch({channel:v.channel}).catch(()=>{throw Error('Could not launch Chromium. Run npx playwright install chromium --only-shell or use --channel chrome.')})
  const signature = createHash('sha256').update(JSON.stringify([url.origin,url.pathname,url.search,url.hash,v.name,v.price,v.empty,v.wait])).digest('hex')
  const report={schema:1,repro:{wait:v.wait,route:createHash("sha256").update(url.href).digest("hex")},signature,target:demo?'Parcel · Demo':url.origin,version:browser.version(),results:[]}
  try {
    if (v.out===undefined) await mkdir('.break-my-ui-pro',{recursive:true})
    await mkdir(out,{mode:0o700})
    for (const width of widths) for (const template of scenarios.filter(s=>ids.includes(s.id))) {
      const s={...template,width,height:width<600?780:900}
      const result=await runScenario(browser,url,demo,s,v,out)
      report.results.push(result)
      console.log(result.status.padEnd(8),width,s.id,result.note || result.issues.map(i=>i.type).join(', '))
    }
    await writeFile(join(out,'report.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'})

    console.log('Report:',join(out,'report.json'))
    if (report.results.some(r=>r.status==='error')) process.exitCode=1
    else if (v.fail && report.results.some(r=>r.status==='review')) process.exitCode=2
  } finally { await browser.close() }
}

main().catch(error=>{
  console.error('BreakMyUI Pro:',error.code==='EEXIST'?'Choose a fresh report directory.':error.message)
  process.exitCode=1
})
