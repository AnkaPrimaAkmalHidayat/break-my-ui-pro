#!/usr/bin/env node
import {readFileSync,writeFileSync,lstatSync,existsSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {parseArgs} from 'node:util'
import {createHash} from 'node:crypto'
import {createRequire} from 'node:module'
import {pathToFileURL} from 'node:url'
const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const css=`
*{box-sizing:border-box}body{font:15px/1.5 "Segoe UI",Arial,sans-serif;color:#152d32;background:#f2f5f3;margin:0}main,header>div{max-width:1340px;margin:auto;padding:0 3.6%}header{color:white;background:#102b30}header>div,.bar,nav{display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap}header>div{min-height:70px}header strong{font-size:20px;letter-spacing:-.6px}header i{color:#cdf68e;font:bold 21px monospace;margin-right:12px}label,small{font:12px Consolas,monospace;letter-spacing:1px;text-transform:uppercase}header small{color:#cae7de}h1,h2,h3,p{margin:0}h1{font-size:38px;line-height:1.2;letter-spacing:-1.4px;margin:5px 0}h2{font-size:20px;letter-spacing:-.4px;margin:0 0 10px}h3{font-size:15px}p,footer{color:#526469}a{color:#075f54;font-weight:600;text-underline-offset:4px}.bar{margin:26px 0 20px}aside{display:flex;gap:30px}aside b{font-size:29px;line-height:1.2;display:block;letter-spacing:-1px}aside span{font-size:13px}article{background:white;padding:22px;border-radius:15px;border:1px solid #dce5e1;min-width:0;overflow:auto}.grid{display:grid;grid-template-columns:1.12fr 1fr;gap:16px}section{margin:16px 0}nav{margin-bottom:20px;border-bottom:1px solid #c9d8d3;justify-content:flex-start;gap:27px}button{border:0;cursor:pointer;background:none;padding:10px 1px;border-bottom:3px solid transparent;color:#506268;font:bold 15px "Segoe UI",Arial}button[aria-selected=true]{color:#006453;border-color:#087960}.badge{display:inline-block;font:bold 12px Arial;padding:6px 10px;background:#e1f4eb;color:#006449;border-radius:7px}.warn{background:#ffebde;color:#963d0b}table{border-collapse:collapse;width:100%;font-size:14px;font-variant-numeric:tabular-nums}td,th{padding:9px 8px;border-bottom:1px solid #e5ece8;text-align:left;white-space:nowrap}th{font-weight:500;color:#637775;font-size:12px}td:first-child{font-weight:600}.hot{background:#fff4ed;color:#993e0d}.pass{background:#e9f6ee;color:#145445}.small{font-size:13px;margin-top:9px}.tags{display:flex;gap:7px;flex-wrap:wrap;margin:14px 0}.tags span{padding:6px 9px;background:#ecf1ef;border-radius:6px;font-weight:600}.tags .flag{background:#ffebde;color:#963d0b}.meter{height:11px;border-radius:8px;display:flex;background:#e6edeb;overflow:hidden;margin:9px 0}.meter span{background:#38a580}.meter .bad{background:#ef9163}.axis{margin-top:19px}.axis b{font-size:17px;letter-spacing:-.3px}.axis div:first-child,summary{display:flex;align-items:center;justify-content:space-between;gap:5px}.cells{display:flex;flex-wrap:wrap;gap:5px;margin:10px 0 15px}.cells button{font:12px Consolas,monospace;border:1px solid #b9ddd2;border-radius:6px;width:42px;background:#e0f4eb;color:#155e51}.cells button.bad{background:#ffe0cd;color:#912f09;border-color:#f7b388}.cells button[aria-pressed=true]{outline:2px solid #102b30;outline-offset:1px}.sample{background:#102b30;color:#effaf3;padding:14px;border-radius:9px;display:flex;gap:12px;flex-wrap:wrap}.sample b{color:#cef695}.shots{display:grid;grid-template-columns:repeat(3,1fr);gap:12px}.shots a{display:block;text-align:center;background:#edf0e9;border-radius:12px;overflow:hidden;padding:12px}.shots img{display:block;max-width:100%;height:267px;object-fit:contain;object-position:top;margin:10px auto 0}.pad{margin:16px 0 0}pre{padding:15px;background:#ecf4f0;white-space:pre-wrap;overflow-wrap:anywhere;color:#174945;border-radius:10px}footer{font-size:13px;margin:22px 0 35px}code{overflow-wrap:anywhere}footer a{margin-right:16px}summary{cursor:pointer;font-weight:bold}article p+table{margin-top:12px}
@media(max-width:900px){.grid,.shots{grid-template-columns:minmax(0,1fr)}header small{display:none}h1{font-size:31px}article{padding:14px}nav{gap:12px}button{font-size:14px}.axis b{font-size:15px}aside{gap:18px}.bar{margin:16px 0}.shots img{height:300px}}
@page{size:A4 landscape;margin:9mm}@media print{body{background:white;font-size:12px;print-color-adjust:exact}nav,footer,details,.noprint,#dna>.pad,.sample{display:none}#history[hidden],#history{break-before:auto}#history.empty{display:none}main,header>div{padding:0}header>div{min-height:36px;padding:0 12px}section[hidden],section{display:block;break-before:page;margin:0}#dna{break-before:auto}.bar{margin:10px 0}.grid{grid-template-columns:1fr 1fr}article{padding:12px;overflow:visible}.shots{grid-template-columns:repeat(3,1fr)}.shots img{height:180px}td,th{padding:4px}table{font-size:12px}.meter{margin:4px 0}.axis{margin-top:11px}.cells button{padding:4px}h1{font-size:22px}.small{font-size:11px}h2{font-size:17px}}
`
function table(headers,rows,kind=()=>'',limit=999){
 return '<table><thead><tr>'+headers.map(x=>'<th>'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+rows.slice(0,limit).map((r,i)=>'<tr class="'+kind(i)+'">'+r.map(x=>'<td>'+esc(x)+'</td>').join('')+'</tr>').join('')+'</tbody></table>'
}
function render(d,imp,repro){
 const {axes,kind,selector}=d.config
 const bad=x=>x.score>2,findings=d.suite.filter(bad).length
 const describe=g=>[axes[0][g[0]]+' px',axes[1][g[1]]||'Native',axes[2][g[2]]+'%',g[1]||g[3]?axes[3][g[3]]:'Original']
 const result=r=>r.score===999?'Hidden':bad(r)?esc(r.score)+' px':'Clear'
 const witness=d.witness,focus=describe(d.chosen)
 const controls=witness?.controls||[]
 const summary=witness?(controls.length>=3?'Combined failure':witness.unconfirmed?'Observed failure':'Individual failure'):'No failure in the search'
 const heading='<header><div><strong><i>///</i>BreakMyUI Pro &nbsp; 3.0</strong><small>Resilience report &nbsp; / &nbsp; '+esc(d.backend)+' &nbsp; + &nbsp; Chromium</small></div></header>'
 const stats=[[d.cases.length,'Search cases'],[d.generation,'Generations'],[d.suite.length,'Cases checked'],[findings,'Flagged']]
 const top='<div class="bar"><div><small>'+esc(kind)+' &nbsp; / &nbsp; '+esc(selector)+'</small><h1>Failure DNA</h1><p>Seed '+esc(d.seed)+' · '+esc(d.flags.blocked)+' blocked requests · 2 px tolerance</p></div><aside>'+stats.map(([n,label])=>'<span><b>'+esc(n)+'</b>'+label+'</span>').join('')+'</aside></div>'
 const tabs=['Discovery','Fix impact','Memory']
 const nav='<nav>'+tabs.map((label,i)=>'<button aria-selected="'+(i===0)+'">'+label+'</button>').join('')+'</nav>'
 const combo=witness?[...controls,witness.case]:d.suite.slice(0,4)
 const heads=['Width','Length','Scale','Pattern','Result']
 const dna='<article><h2>'+summary+'</h2><p>'+(witness&&!witness.unconfirmed&&controls.length?'All '+controls.length+' simpler settings passed on the selected element.':'The table shows measurements for the selected configuration.')+'</p><div class="tags">'+focus.map(x=>'<span>'+esc(x)+'</span>').join('')+(witness?'<span class="flag">'+result(witness.case)+'</span>':'')+'</div>'+table(heads,combo.map(x=>[...describe(x.genes),result(x)]),i=>bad(combo[i])?'hot':'')+'<p class="small">Length counts synthetic characters. Native keeps the original length. A clear cell only covers the selected text.</p></article>'
 function meter(mask){
  return '<div class="meter">'+mask.map(x=>'<span style="flex:1" class="'+(x?'bad':'')+'"></span>').join('')+'</div>'
 }
 const limits='<article><h2>Breaking points</h2><p>One variable changes per sweep. The other settings stay fixed.</p>'+d.limits.map((x,i)=>{
   const end=i?'%':' characters'
   let broken=x.first===x.from
   const mask=Array.from({length:x.to-x.from+1},(_,j)=>{if(x.transitions.includes(x.from+j))broken=!broken;return broken})
   return '<div class="axis"><div><b>'+(i?'Text scale':'Text length')+'</b><strong>'+(x.first===null?'No failure':'First flag at '+esc(x.first)+end)+'</strong></div>'+meter(mask)+'<p class="small">'+esc(x.from)+'–'+esc(x.to)+end+' · '+esc(x.failed)+' failing values'+(x.transitions.length>1?' · State changes at '+esc(x.transitions.join(', ')):'')+'</p></div>'
  }).join('')+'<div class="axis"><b>Viewport width</b>'+table(['Tested pair','Result'],d.edges.length?d.edges.map(pair=>[pair.map(x=>x.width+' px').join(' → '),pair.map(result).join(' → ')]):[['Sampled widths','No transition bracketed']])+'<p class="small">Each pair is an observed transition. Untested widths may contain other failures. Green indicates clear values, orange indicates a flag.</p></div></article>'
 const history=d.history
 const memory='<section id="history" class="'+(history.length?"replay":"empty")+'" hidden><article><h2>Regression memory</h2><p>'+(history.length?'Replayed '+history.length+' saved cases from the prior run.':'This is a fresh run. Use its directory with --history to replay saved failures.')+'</p>'+table([...heads.slice(0,4),'State'],history.map(h=>[...describe(h.genes),h.status]),i=>['returned','still failing'].includes(history[i].status)?'hot':'pass')+'<p class="pad"><a href="memory.json">Local replay file</a></p></article></section>'
 const buttons=d.cases.map((x,i)=>'<button class="'+(bad(x)?'bad':'')+'" aria-pressed="'+(i===0)+'" data-summary="'+esc('Generation '+x.phase+' · '+describe(x.genes).join(' · ')+' · '+result(x))+'">'+(i+1)+'</button>').join('')
 const search='<article class="pad"><h2>Search history</h2><p>'+d.cases.filter(bad).length+' search cases flagged. The larger verification set also includes control, width and replay checks.</p><div class="cells">'+buttons+'</div><div class="sample"><b>Selected case</b><span aria-live="polite" id="detail"></span></div></article>'
 let impact='<article><h2>Awaiting impact trials</h2><p>Run impact.mjs on a fresh exploration before rendering the report.</p></article>'
 if(imp){
   const done=imp.state==='candidate',best=imp.ranked[0]
   impact='<article><h2>'+(done?'Leading candidate · '+esc(best.name):imp.state==='clear'?'No patch needed':'Manual review required')+'</h2><p>Ranked by new flags, then unresolved cases and movement of nearby text. Each row covers '+esc(imp.count)+' trials.</p>'+
    table(['Candidate','Resolved','Unresolved','New target flags','Other flags','Movements'],imp.ranked.map(r=>[r.name,r.solved,r.remaining,r.regressed,r.issues,r.moved]),i=>!i&&done?'pass':imp.ranked[i].regressed+imp.ranked[i].issues?'hot':'')+
    '<p class="small">Movements count nearby elements displaced or resized by more than 2 px, across trials. Review these changes visually.</p>'+
    (done?'<pre>'+esc(best.css)+'</pre><a href="impact/candidate.css">Inspect CSS</a> &nbsp; ':'')+
    (imp.isolated?'<a href="impact/sample.html">Isolated case</a> &nbsp; ':'')+
    (repro?'<a href="repro/index.html">Reduction report</a>':'')+'</article>'+
    (imp.total?'<div class="shots pad">'+['original','probe','best'].map((n,i)=>'<a href="impact/'+n+'.png">'+['Observed','Wrap only','Top trial'][i]+'<img src="impact/'+n+'.png" alt="'+n+' capture"></a>').join('')+'</div>':'')
 }
 return '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>BreakMyUI Pro · Failure DNA</title><style>'+css+'</style>'+heading+'<main>'+top+nav+'<section id="dna"><div class="grid">'+dna+limits+'</div>'+search+'</section><section id="impact" hidden>'+impact+'</section>'+memory+'<footer><a href="discovery.json">Measurements</a>'+(imp?'<a href="impact/impact.json">Trial results</a>':'')+'<a href="memory.json">Memory</a>Tested on Chromium '+esc(d.config.browser)+'. Text metrics depend on the font, text pattern and browser.</footer></main><script>const all=s=>[...document.querySelectorAll(s)];const tabs=all("nav button");tabs.forEach((b,i)=>b.onclick=()=>{tabs.forEach(t=>t.setAttribute("aria-selected",b===t));all("main section").forEach((s,j)=>s.hidden=j!==i)});const cells=all(".cells button");cells.forEach(b=>b.onclick=()=>{cells.forEach(c=>c.setAttribute("aria-pressed",c===b));document.querySelector("#detail").textContent=b.dataset.summary});cells[0].click()</script></html>'
}
async function main(){
 const {positionals:p,values:v}=parseArgs({allowPositionals:true,options:{help:{type:'boolean'},pdf:{type:'boolean'},channel:{type:'string'}}})
 if(v.help)return console.log('node profile.mjs RUN_DIR [--pdf] [--channel chrome|msedge]')
 if(p.length!==1||v.channel&&!['chrome','msedge'].includes(v.channel))throw Error('Check --help.')
 const dir=resolve(p[0]),file=n=>join(dir,n)
 const read=n=>{
  const st=lstatSync(file(n))
  if(!st.isFile()||st.nlink!==1||st.size>5000000)throw Error('Select regular JSON files under 5 MB.')
  return JSON.parse(readFileSync(file(n),'utf8'))
 }
 const d=read('discovery.json'),imp=existsSync(file('impact/impact.json'))?read('impact/impact.json'):null
 if(d.version!==3||!d.cases.length||d.limits.some(x=>!Number.isInteger(x.from)||!Number.isInteger(x.to)||x.to-x.from>300)||imp&&imp.runHash!==createHash('sha256').update(JSON.stringify(d)).digest('hex'))throw Error('Select matching v3 results.')
 const html=render(d,imp,existsSync(file('repro/index.html')))
 const out=file('profile.html'),opts={flag:'wx',mode:0o600}
 writeFileSync(out,html,opts)
 if(v.pdf){
  const {chromium}=createRequire(import.meta.url)('playwright')
  const b=await chromium.launch({channel:v.channel})
  try{
   const page=await b.newPage()
   await page.goto(pathToFileURL(out).href)
   writeFileSync(file('profile.pdf'),await page.pdf({preferCSSPageSize:true,printBackground:true}),opts)
  }finally{await b.close()}
 }
 console.log('Created profile.html'+(v.pdf?' and profile.pdf':''))
}
main().catch(e=>{console.error('Failure DNA:',e.code||e.message);process.exitCode=1})
