#!/usr/bin/env node
import {readFileSync,writeFileSync,lstatSync,existsSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {parseArgs} from 'node:util'
import {createRequire} from 'node:module'
import {pathToFileURL} from 'node:url'
const esc=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const css=`
*{box-sizing:border-box}body{margin:0;background:#f5f7f8;color:#192c36;font:15px/1.45 Arial,sans-serif}header{background:#102b30;color:white}header div,main{max-width:1400px;margin:auto;padding:0 4%}header div,section,nav,.row{display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap}header div{min-height:64px}header b{font-size:19px}header i{color:#bff68e;margin-right:10px;font:bold 20px monospace}small,label{font:12px monospace;letter-spacing:.8px}header small{color:#c7e4df}h1,h2,h3,p{margin:0}h1{font-size:34px;letter-spacing:-1.3px}h2{font-size:20px;letter-spacing:-.4px}section{padding:26px 0 20px}section p,footer{color:#546772}aside{display:flex;gap:30px}aside b{display:block;font-size:24px;letter-spacing:-1px}aside span{font-size:13px}.status{background:#ffe5c5;color:#903c0c;padding:6px 10px;border-radius:6px;font:bold 12px Arial}.verified,.clear{background:#d6f4e7;color:#166049}nav{margin:0 0 18px;padding:14px 16px;background:white;border-radius:12px;border:1px solid #dae3e5}nav div{display:flex;gap:4px;flex-wrap:wrap}button{padding:9px 14px;border-radius:6px;font:600 14px Arial;color:#24434a;cursor:pointer;border:1px solid #dbe5e6;background:white}button[aria-pressed=true]{background:#144149;color:#fff;border-color:#144149}button:hover{outline:2px solid #82b3ab}a{color:#086359;font-weight:600;text-underline-offset:4px}.grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px}.card{background:white;border:1px solid #d9e2e3;border-radius:14px;padding:18px;overflow:auto}.card h3{font-size:16px}.row{gap:4px}.number{font:bold 21px Arial;letter-spacing:-.5px;margin:5px 0 13px;color:#a5420d}.good{color:#147653}.shot{display:block;border:1px solid #e0e8e8;border-radius:6px;background:#f6f8f8}.shot img{display:block;max-width:100%;height:325px;object-fit:contain;margin:auto}.split{display:grid;grid-template-columns:1.1fr 1fr;gap:16px;margin:16px 0}.split p{margin:10px 0 0}table{width:100%;border-collapse:collapse;margin-top:10px;font-size:14px}th,td{padding:6px;border-bottom:1px solid #eef1f4;text-align:left}th{color:#607278}pre{padding:12px 14px;background:#edf5f4;color:#164948;border-radius:6px;white-space:pre-wrap;overflow-wrap:anywhere;font:14px/1.5 Consolas,monospace}footer{font-size:13px;margin:14px 0 24px;overflow-wrap:anywhere}code{overflow-wrap:anywhere}footer p{margin:8px 0}article[hidden]{display:none}
@media(max-width:950px){.split,.grid{grid-template-columns:minmax(0,1fr)}header small{display:none}button{padding:8px 10px}aside{gap:17px}.shot img{height:255px}h1{font-size:28px}.card{padding:12px}}
@page{size:A4 landscape;margin:9mm}@media print{body{print-color-adjust:exact;background:white;font-size:12px}main,header div{padding:0}header div{min-height:37px;padding:0 10px}section{padding:8px 0}h1{font-size:24px}nav{display:none}.grid{grid-template-columns:repeat(3,minmax(0,1fr))}.split{grid-template-columns:1.1fr 1fr;margin:8px 0}.card{padding:9px;overflow:visible}.shot img{height:200px}.number{font-size:16px;margin:2px 0 5px}td,th{padding:2px}table{font-size:12px}pre{font-size:12px;margin:5px 0;padding:8px}footer{margin:4px 0;font-size:11px}a{text-decoration:none}h2{font-size:16px}.row a{display:none}}
`
const names=['Observed','Wrap only','Candidate']
const links=['repro.html','probe.html','candidate.html']
const excess=r=>Math.max(r.page,r.clip,r.outside)
function describe(r){
  if(r.clip>2)return r.clip+' px clipped'
  if(r.page>2)return r.page+' px page overflow'
  if(r.outside>2)return r.outside+' px outside'
  return 'Within tolerance'
}
function render(r){
  const {widths,state,expected}=r
  const ready=['verified','review'].includes(state)
  const selected=Math.max(0,expected.findIndex(row=>excess(row[1])>2))
  const title={verified:'Candidate verified',review:'Candidate needs review',clear:'No measured failure',unverified:'Reproduction not verified'}[state]
  const variant={name:'Long name',price:'Large price',label:'Expanded label',none:'Current text'}[r.stress]
  const steps=r.stress==='name'?'Replace the target text with Alexandria repeated 10 times.':r.stress==='price'?'Use Rp999.999.999.999.999 as the price.':r.stress==='label'?'Append a middle dot, the original text and (preview) to the label.':'Keep the visible text unchanged.'
  const summary=ready?'<span><b>'+r.elements.join(' → ')+'</b>Body elements</span><span><b>'+r.rules.join(' → ')+'</b>Style rules</span>':''
  const rows=expected.map((a,i)=>[widths[i]+' px',...a.slice(1,4).map(describe)])
  const columns=['Width','Observed','Wrap only','Candidate']
  const panels=widths.map((width,i)=>'<article '+(i===selected?'':'hidden')+'><div class="grid">'+names.map((name,j)=>{
    const shot=width+'-'+(j+1)+'.png',data=expected[i][j+1]
    return '<div class="card"><div class="row"><h3>'+name+' · '+width+' px</h3>'+(ready?'<a href="'+links[j]+'">HTML ↗</a>':'')+'</div><div class="number '+(excess(data)<=2?'good':'')+'">'+describe(data)+'</div><a class="shot" href="'+shot+'"><img src="'+shot+'" alt="'+name+' at '+width+' px"></a></div>'
  }).join('')+'</div></article>').join('')
  const cases=rows.map(row=>'<tr>'+row.map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('')
  const note='Measurements cover page overflow, target bounds and text clipping with a 2 px tolerance. Verify the component visually and test its behavior before applying changes.'
  const html='<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>BreakMyUI Pro · '+variant+'</title><style>'+css+'</style><header><div><b><i>///</i>BreakMyUI Pro</b><small>REPRO ENGINE &nbsp; / &nbsp; 2.0</small></div></header><main><section><div><span class="status '+state+'">'+title+'</span><h1>'+variant+'</h1><p>'+esc(r.reason)+'</p></div><aside>'+summary+'<span><b>'+widths.length+'</b>Widths tested</span></aside></section>'+
    '<nav><div>'+widths.map((w,i)=>'<button aria-pressed="'+(i===selected)+'">'+w+' px</button>').join('')+'</div><div><a href="issue.md">Bug report</a> &nbsp; '+(ready?'<a href="candidate.css">Candidate CSS</a> &nbsp; ':'')+'<a href="repro.json">JSON</a></div></nav>'+panels+
    '<div class="split"><div class="card"><h2>Results by viewport</h2><table><thead><tr>'+columns.map(c=>'<th>'+c+'</th>').join('')+'</tr></thead><tbody>'+cases+'</tbody></table></div><div class="card"><h2>Proposed CSS</h2><pre>'+esc(r.fix.replace('{ ','{\n  ').replaceAll('; ',';\n  ').replace('\n  }','\n}'))+'</pre><p>'+esc(steps)+'</p></div></div>'+
    '<footer><p>'+note+'</p>Chromium '+esc(r.browser)+' · '+r.blocked+' blocked requests · '+r.errors+' page errors · '+r.omitted+' excluded style sources. Screenshots show the live test page. Open each HTML file separately at the matching width.</footer></main>'+
    '<script>const tabs=[...document.querySelectorAll("button")];tabs.forEach((t,i)=>t.onclick=()=>{tabs.forEach(el=>el.setAttribute("aria-pressed",el===t));document.querySelectorAll("article").forEach((e,j)=>e.hidden=i!==j)})</script></html>'
  const md=['# '+variant+' · '+title,'',r.reason,'','## Reproduction','',
    '1. Open the approved test route in Chromium '+r.browser+' at '+widths[selected]+' px.',
    '2. Locate the text element matching the selector below.',
    '3. '+steps,'4. Compare the original, the wrapping probe and the candidate at the listed widths.','',
    '~~~css',r.selector,'~~~','','Expected behavior — keep the text visible without clipping or horizontal page scrolling.','',
    '| '+columns.join(' | ')+' |','| --- | --- | --- | --- |',...rows.map(row=>'| '+row.join(' | ')+' |'),'',
    '## CSS trials','','~~~css',r.weak,r.fix,'~~~','',ready?'The reduced files reproduced the recorded geometry at the tested widths. Try repro.html, probe.html and candidate.html.':'No verified reduced HTML is available.','',
    note,'','Review the source text, selectors and captures for sensitive data before sharing.',''].join('\n')
  return {html,md}
}
async function main(){
  const {positionals:p,values:v}=parseArgs({allowPositionals:true,options:{help:{type:'boolean'},pdf:{type:'boolean'},channel:{type:'string'}}})
  if(v.help)return console.log('node evidence.mjs REPRO_DIR [--pdf] [--channel chrome|msedge]')
  if(p.length!==1||v.channel&&!['chrome','msedge'].includes(v.channel))throw Error('Check --help.')
  const dir=resolve(p[0])
  const file=name=>join(dir,name)
  const read=name=>{
    const st=lstatSync(file(name))
    if(!st.isFile()||st.nlink!==1||st.size>16000000)throw Error('Invalid file.')
    return readFileSync(file(name))
  }
  const r=JSON.parse(read('repro.json'))
  if(r.version!==2||!['verified','clear','review','unverified'].includes(r.state)||!['name','price','label','none'].includes(r.stress)||
     !r.widths?.length||r.widths.length>8||r.widths.length!==r.expected?.length||
     ![r.blocked,r.errors,r.omitted].every(Number.isSafeInteger)||![r.selector,r.fix,r.weak,r.reason,r.browser].every(s=>typeof s==='string'&&!/[\r\n\x60]|~~~/.test(s)))throw Error('Choose an intact v2 reproduction directory.')
  for(const [i,w] of r.widths.entries()){
    if(!Number.isInteger(w)||w<280||w>2400||r.expected[i].length!==5||!r.expected[i].every(x=>[x.page,x.clip,x.outside].every(Number.isFinite)))throw Error('Check measurements.')
    for(let j=1;j<=3;j++)read(w+'-'+j+'.png')
  }
  if(['verified','review'].includes(r.state)){
    if(![r.rules,r.elements].every(p=>p?.length===2&&p.every(Number.isSafeInteger)))throw Error('Invalid counts.')
    for(const f of [...links,'candidate.css'])read(f)
  }
  const {html,md}=render(r)
  const options={flag:'wx',mode:0o600}
  for(const name of ['index.html','issue.md']){
    const body=name==='index.html'?html:md
    if(!existsSync(file(name)))writeFileSync(file(name),body,options)
    else if(read(name).toString()!==body)throw Error('Existing report differs. Use a fresh directory.')
  }
  if(v.pdf){
    const {chromium}=createRequire(import.meta.url)('playwright')
    const browser=await chromium.launch({channel:v.channel})
    try{
      const page=await browser.newPage()
      await page.goto(pathToFileURL(file('index.html')).href)
      const pdf=await page.pdf({preferCSSPageSize:true,printBackground:true})
      writeFileSync(file('evidence.pdf'),pdf,options)
    }finally{await browser.close()}
  }
  console.log('Repro Engine | '+r.state+' | index.html + issue.md'+(v.pdf?' + evidence.pdf':''))
}
main().catch(e=>{console.error('Evidence:',e.code||e.message);process.exitCode=1})
