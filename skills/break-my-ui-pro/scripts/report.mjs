#!/usr/bin/env node
import {createRequire} from 'node:module'
import {readFileSync,writeFileSync,lstatSync,existsSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {parseArgs} from 'node:util'
const str={type:'string'}, bool={type:'boolean'}
const esc=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
function read(dir,name) {
  const p=join(dir,name), st=lstatSync(p)
  if(!st.isFile()||st.nlink!==1||st.size>16000000)throw Error('Check report file size and links.')
  return readFileSync(p)
}
const key=r=>r.width+'-'+r.id
function load(dir) {
  const a=JSON.parse(read(dir,'report.json'))
  if(a.schema!==1||!/^[a-f0-9]{64}$/.test(a.signature)||!a.results?.length||a.results.length>80||
    new Set(a.results.map(key)).size!==a.results.length||!a.results.every(r=>Number.isInteger(r.width)&&r.width>=280&&r.width<=2400&&
      [780,900].includes(r.height)&&/^[a-z]{2,12}$/.test(r.id)&&['clear','skipped','error','review'].includes(r.status)&&
      Array.isArray(r.issues)&&(!r.image||r.image===key(r)+'.png')&&(r.image||['skipped','error'].includes(r.status))))
    throw Error('Expected a complete BreakMyUI Pro report.json.')
  return a
}
async function difference(page,r,current,prior){
  const images=[current,prior].map(dir=>{
    const b=read(dir,r.image)
    if(b.toString('ascii',1,4)!=='PNG'||b.readUInt32BE(16)!==r.width||b.readUInt32BE(20)!==r.height) throw Error('Unexpected screenshot dimensions.')
    return b.toString('base64')
  })
  return page.evaluate(async ([images,w,h])=>{
    const c=document.createElement('canvas')
    c.width=w;c.height=h
    const ctx=c.getContext('2d',{willReadFrequently:true})
    const frames=[]
    for(const data of images){
      const img=new Image()
      img.src='data:image/png;base64,'+data
      await img.decode()
      ctx.clearRect(0,0,w,h);ctx.drawImage(img,0,0)
      frames.push(ctx.getImageData(0,0,w,h).data)
    }
    const [a,b]=frames
    let count=0
    for(let i=0;i<a.length;i+=4)
      if(Math.abs(a[i]-b[i])>24||Math.abs(a[i+1]-b[i+1])>24||Math.abs(a[i+2]-b[i+2])>24)count++
    return count*100/(w*h)
  },[images,r.width,r.height])
}
const css='*{box-sizing:border-box}body{margin:0;background:#f5f6f8;color:#182533;font:15px/1.45 Arial,sans-serif}header{background:#102b30;color:white}header div,main{max-width:1360px;padding:0 4%;margin:auto}header div{display:flex;align-items:center;height:68px;gap:14px}header b{font-size:19px}header i{font:bold 20px monospace;color:#cafb8d}small{font:12px monospace;letter-spacing:1px}header small{margin-left:auto;color:#c7e4df}h1{margin:0;font-size:36px;letter-spacing:-1.6px}h2{font-size:20px;margin:0 0 12px}section{margin:30px 0 24px;display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap}section strong{font-size:27px;display:block;letter-spacing:-1px}section span{font-size:13px;color:#526371}section aside{display:flex;gap:33px}article{display:grid;grid-template-columns:minmax(0,1.65fr) minmax(325px,1fr);gap:20px}.card{border:1px solid #dae1e4;background:white;border-radius:16px;padding:22px;overflow:auto}table{border-spacing:5px;width:100%;font-size:14px;text-align:left}td{min-width:58px}th{white-space:nowrap;font-weight:600}thead th{text-align:center;color:#687887;font:12px monospace}button{width:100%;height:38px;border:0;border-radius:6px;cursor:pointer;font:bold 13px Arial;background:#e9edf3;color:#58646e}button:hover,button.sel{outline:2px solid #153e42;outline-offset:1px}.clear{background:#dff3ed;color:#096347}.review{background:#ffe4cb;color:#893300}.error{background:#ffd5d7;color:#8d1822}p{margin:9px 0}figure{margin:0;overflow-wrap:anywhere}figure small{color:#685641}figure h2{margin:6px 0}code{font-size:12px;color:#526371}img{max-width:100%;max-height:365px;margin:16px auto 0;display:block;border:1px solid #dde3e4;border-radius:8px}.tip{border-left:3px solid #f59751;padding-left:12px;margin-top:14px;font-size:14px}footer{font-size:13px;color:#526371;margin:16px 0 30px}.print{display:none}@media(max-width:950px){article{grid-template-columns:1fr}section aside{gap:20px}header small{display:none}.card{padding:12px}}@page{size:A4 landscape;margin:11mm}@media print{body{background:white;print-color-adjust:exact;-webkit-print-color-adjust:exact}main,header div{padding:0 12px}header div{height:43px}article{display:block}section{margin:12px 0}.card{padding:8px;overflow:visible}button{height:25px}.details{display:none}.print{display:block;break-before:page}.print>div{break-inside:avoid;overflow-wrap:anywhere;margin:10px 0;border-bottom:1px solid #ccc;padding-bottom:6px;font-size:13px}.print .tip,.print p{font-size:13px;margin:3px 0}button.sel{outline:none}footer{margin:12px 0}}'
function render(a,s){
  const rows=a.results
  const widths=[...new Set(rows.map(r=>r.width))], ids=[...new Set(rows.map(r=>r.id))]
  const marked=rows.filter(r=>r.outcome!=='clear'||r.note)
  const active=marked[0]||rows[0]
  const title=r=>esc(r.label)+' &middot; '+r.width+' px'
  const info=r=>'<p>'+esc(r.note)+(r.delta==null?(s.baseline?' No matching screenshot.':''):' Changed pixels '+r.delta.toFixed(3)+'%')+'</p>'+
    r.issues.map(i=>'<div class="tip"><b>'+esc(i.type)+(i.pixels?' · '+esc(i.pixels)+' px':'')+'</b><br><code>'+esc(i.selector)+'</code><p>'+esc(i.tip)+'</p></div>').join('')+
    (r.changed?'<p>Compare the two captures and check dynamic content before accepting the change.</p>':'')
  const buttons=ids.map(id=>'<tr><th>'+esc(rows.find(r=>r.id===id).label)+'</th>'+widths.map(w=>{
    const r=rows.find(x=>x.id===id&&x.width===w)
    return !r?'<td>—</td>':'<td><button data-id="'+key(r)+'" class="'+r.outcome+(active===r?' sel':'')+'" aria-label="'+title(r)+' '+r.outcome+'">'+({clear:'✓',review:r.changed?'Δ':'Review',error:'Error',skipped:'Skip'}[r.outcome])+'</button></td>'
  }).join('')+'</tr>').join('')
  return '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>BreakMyUI Pro · Review</title><style>'+css+'</style><header><div><i>///</i><b>BreakMyUI Pro</b><small>AGENT FIELDKIT &nbsp; / &nbsp; INTERFACE QA</small></div></header><main><section><div><small>LAYOUT AUDIT</small><h1>'+esc(a.target)+'</h1></div><aside>'+
    [[s.total,'Cases'],[s.clear,'Clear'],[s.review,'Review'],[s.skipped+s.error,'Incomplete'],...(s.baseline?[[s.changed,'Changed']]:[])].map(([n,k])=>'<span><strong>'+n+'</strong>'+k+'</span>').join('')+'</aside></section>'+
    '<article><div class="card"><h2>Stress tests by viewport</h2><table><thead><tr><th>SCENARIO</th>'+widths.map(w=>'<th>'+w+' px</th>').join('')+'</tr></thead><tbody>'+buttons+'</tbody></table></div><div class="card details" aria-live="polite">'+
    rows.map(r=>'<figure id="'+key(r)+'" '+(r===active?'':'hidden')+'><small>'+r.outcome.toUpperCase()+' &nbsp; / &nbsp; '+(Number(r.blocked)||0)+' BLOCKED REQUESTS</small><h2>'+title(r)+'</h2>'+esc(r.detail)+info(r)+(r.image?'<a href="'+r.image+'"><img src="'+r.image+'" alt="Open the capture at its original size"></a>':'')+'</figure>').join('')+
    '</div></article><footer>Chromium '+esc(a.version)+' · '+s.accessibility+' accessibility signals · '+s.blocked+' requests blocked · '+s.partial+' limited scans. Automated checks require manual verification.'+(s.baseline?' Visual threshold &gt; '+s.threshold+'%. '+s.missing+' unmatched. Δ indicates a visual change.':'')+'</footer>'+
    (marked.length?'<div class="print"><h2>Review notes</h2>'+marked.map(r=>'<div><b>'+title(r)+' / '+r.outcome+'</b>'+info(r)+'</div>').join('')+'</div>':'')+
    '</main><script>for(const b of document.querySelectorAll("button"))b.onclick=()=>{document.querySelector(".sel").classList.remove("sel");b.classList.add("sel");for(const f of document.querySelectorAll("figure"))f.hidden=f.id!==b.dataset.id}</script></html>'
}
async function main(){
  const {positionals,values:v}=parseArgs({allowPositionals:true,options:{baseline:str,threshold:str,fail:bool,channel:str,help:bool}})
  if(v.help)return console.log('node report.mjs RUN_DIR [--baseline OLD_DIR] [--threshold 0.5] [--fail] [--channel chrome|msedge]')
  const threshold=Number(v.threshold??0.5)
  if(positionals.length!==1||!(threshold>=0&&threshold<=100)||v.channel&&!['chrome','msedge'].includes(v.channel))throw Error('See --help.')
  const dir=resolve(positionals[0]), a=load(dir), old=v.baseline?load(v.baseline):null
  if(old&&(old.signature!==a.signature||old.version!==a.version||old.target!==a.target))throw Error('Check target, browser, wait time and selectors. Use matching runs.')
  for(const n of ['index.html','summary.json','report.pdf'])if(existsSync(join(dir,n)))throw Error('Use a fresh run. Report files already exist.')
  const {chromium}=createRequire(import.meta.url)('playwright')
  const browser=await chromium.launch({channel:v.channel})
  try{
    const page=await browser.newPage()
    const s={schema:1,total:a.results.length,clear:0,review:0,skipped:0,error:0,accessibility:0,blocked:0,partial:0,baseline:!!old,threshold,changed:0,missing:0,attention:[]}
    for(const r of a.results){
      const prior=old?.results.find(x=>key(x)===key(r)&&x.height===r.height)
      if(r.image)read(dir,r.image)
      if(old&&prior?.image&&r.image){
        r.delta=await difference(page,r,dir,v.baseline)
        if(r.delta>threshold){r.changed=true;s.changed++}
      }else if(old)s.missing++
      s.blocked+=Number(r.blocked)||0
      s.accessibility+=r.issues.filter(i=>i.category==='accessibility').length
      if(r.note&&r.image)s.partial++
      r.outcome=r.changed?'review':r.status
      s[r.outcome]++
      if(r.outcome!=='clear'||r.note||old&&r.delta==null)s.attention.push({test:key(r),state:r.outcome,delta:r.delta,reason:r.issues[0]?.type||r.note||(r.changed?'Visual change':'No baseline'),tip:r.issues[0]?.tip})
    }
    const file=join(dir,'index.html')
    writeFileSync(file,render(a,s),{flag:'wx'})
    await page.goto(pathToFileURL(file).href)
    const pdf=await page.pdf({preferCSSPageSize:true,printBackground:true})
    writeFileSync(join(dir,'report.pdf'),pdf,{flag:'wx'})
    writeFileSync(join(dir,'summary.json'),JSON.stringify(s,null,2),{flag:'wx'})
    console.log(s.total+' cases | '+s.review+' review | '+s.changed+' changed | '+s.missing+' unmatched')
    if(s.error)process.exitCode=1
    else if(v.fail&&(s.review||s.skipped||s.partial||s.missing))process.exitCode=2
  }finally{await browser.close()}
}
main().catch(e=>{console.error('Report:',e.code||e.message);process.exitCode=1})
