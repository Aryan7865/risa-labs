/* CampusFest Growth Center: state, rendering and CRUD. One source of truth: `state` (Supabase-backed). */

/* ===== SUPABASE ===== */
const SUPABASE_URL = 'https://zwhmayqdkhtcjazmzxqf.supabase.co';
const SUPABASE_KEY = 'sb_publishable_5qoNP9dWivHDWf9lcyA9_Q_I3XQkueS';
const sb = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

/* ===== STATE ===== */
let state = { campaigns: [], tasks: [], experiments: [], checkins: [], activity: [], loaded: false };
let lastContext = { campaignId: null, experimentId: null };
const ui = { kpiMode: 'actual', chMetric: 'showUp', cFilter: 'all', eFilter: 'all', kpiAnimated: false };
const REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ===== HELPERS ===== */
function esc(s){const d=document.createElement('div');d.textContent=s==null?'':String(s);return d.innerHTML}
function fmt(n){if(n==null||isNaN(n))return '-';return Number(n).toLocaleString('en-IN')}
function fmtCurrency(n){if(n==null||isNaN(n))return 'N/A';return '₹'+Math.round(Number(n)).toLocaleString('en-IN')}
function fmtL(n){return '₹'+(Number(n)/100000).toFixed(2).replace(/\.00$/,'')+'L'}
function uid(){return Date.now().toString(36)+Math.random().toString(36).slice(2,6)}
function initials(s){return (s||'?').split(/\s+/).map(w=>w[0]).join('').slice(0,2).toUpperCase()}
function $(id){return document.getElementById(id)}
function icons(){if(window.lucide)lucide.createIcons({attrs:{'aria-hidden':'true'}})}
function timeAgo(iso){const d=(Date.now()-new Date(iso).getTime())/1000;if(d<60)return 'just now';if(d<3600)return Math.floor(d/60)+'m ago';if(d<86400)return Math.floor(d/3600)+'h ago';return Math.floor(d/86400)+'d ago'}
function baselineFor(name){return BASELINE.channels.find(c=>c.name.toLowerCase()===String(name||'').toLowerCase())}
function campaignTotal(){return state.campaigns.reduce((a,c)=>a+Number(c.budget_2027||0),0)}
function paidShare2027(){const t=campaignTotal();if(!t)return 0;return state.campaigns.filter(c=>PAID_CHANNELS.includes(c.name)).reduce((a,c)=>a+Number(c.budget_2027||0),0)/t*100}
function stretchTotal(){if(!state.experiments.length)return 4501;return BASELINE.totals.verifiedAttendees+state.experiments.reduce((a,e)=>a+Number(e.impact_attendees||0),0)}
function approx(n){return '~'+(Math.round(n/50)*50).toLocaleString('en-IN')}

function toast(msg,type='ok'){
  const t=document.createElement('div');t.className='toast '+type;t.setAttribute('role','status');
  t.innerHTML=`<i data-lucide="${type==='err'?'alert-circle':'check-circle-2'}"></i><span>${esc(msg)}</span>`;
  $('toasts').appendChild(t);icons();
  setTimeout(()=>{t.style.transition='opacity .2s';t.style.opacity='0';setTimeout(()=>t.remove(),220)},2800);
}
function setConn(ok,msg){$('conn').classList.toggle('live',ok);$('connText').textContent=msg;$('popConn').textContent=msg}

function countUp(el,to,{prefix='',suffix='',dec=0}={}){
  if(REDUCED){el.textContent=prefix+Number(to).toLocaleString('en-IN',{minimumFractionDigits:dec,maximumFractionDigits:dec})+suffix;return}
  const start=performance.now(),dur=700,final=prefix+Number(to).toLocaleString('en-IN',{minimumFractionDigits:dec,maximumFractionDigits:dec})+suffix;
  let finished=false;
  const step=t=>{if(finished)return;const p=Math.min(1,(t-start)/dur),e=1-Math.pow(1-p,3);
    el.textContent=prefix+(to*e).toLocaleString('en-IN',{minimumFractionDigits:dec,maximumFractionDigits:dec})+suffix;
    if(p<1)requestAnimationFrame(step);else finished=true};
  requestAnimationFrame(step);
  // rAF pauses in background tabs; guarantee the real value lands.
  setTimeout(()=>{finished=true;el.textContent=final},dur+80);
}

/* Confirm dialog -> Promise<boolean> */
function confirmDialog(title,text,okLabel='Delete'){
  return new Promise(res=>{
    $('confirmTitle').textContent=title;$('confirmText').textContent=text;$('confirmYes').textContent=okLabel;
    $('confirmModal').classList.add('open');$('scrim').classList.add('open');$('confirmNo').focus();
    const done=v=>{$('confirmModal').classList.remove('open');if(!$('panel').classList.contains('open'))$('scrim').classList.remove('open');
      $('confirmYes').onclick=$('confirmNo').onclick=null;res(v)};
    $('confirmYes').onclick=()=>done(true);$('confirmNo').onclick=()=>done(false);
  });
}

/* Side panel */
let panelReturnFocus=null;
function openPanel(title,body,foot){
  panelReturnFocus=document.activeElement;
  $('panelTitle').textContent=title;$('panelBody').innerHTML=body;$('panelFoot').innerHTML=foot;
  $('panel').classList.add('open');$('scrim').classList.add('open');icons();
  setTimeout(()=>{const f=$('panelBody').querySelector('input,select,textarea');if(f)f.focus()},120);
}
function closePanel(){$('panel').classList.remove('open');$('scrim').classList.remove('open');if(panelReturnFocus)panelReturnFocus.focus()}

/* ===== DATA ===== */
let lastLocalWrite=0;
async function fetchAll(){applySnapshot(await fetchSnapshot())}
function applySnapshot(s){
  state.campaigns=s.c;state.tasks=s.t;state.experiments=s.e;state.checkins=s.ch;state.activity=s.a;state.loaded=true;
}
async function fetchSnapshot(){
  const [c,t,e,ch,a]=await Promise.all([
    sb.from('campaigns').select('*').order('created_at',{ascending:true}),
    sb.from('tasks').select('*').order('created_at',{ascending:true}),
    sb.from('experiments').select('*').order('bet_number',{ascending:true}),
    sb.from('checkins').select('*').order('created_at',{ascending:false}),
    sb.from('activity_log').select('*').order('created_at',{ascending:false}).limit(30)
  ]);
  if(c.error||t.error||e.error)throw (c.error||t.error||e.error);
  return {c:c.data||[],t:t.data||[],e:e.data||[],ch:ch.error?[]:(ch.data||[]),a:a.error?[]:(a.data||[])};
}
async function logActivity(entityType,entityName,action,detail){
  const row={entity_type:entityType,entity_name:entityName,action,detail};
  state.activity.unshift({...row,id:'tmp'+Date.now(),created_at:new Date().toISOString()});
  renderActivity();renderBell();
  const {error}=await sb.from('activity_log').insert(row);if(error)console.error('activity log',error);
}

/* ===== THRESHOLDS ===== */
function computeFlag(exp,value){
  if(value==null||isNaN(value))return 'ok';
  if((exp.threshold_direction||'above_is_bad')==='below_is_bad'){
    if(exp.kill_value!=null&&value>=Number(exp.kill_value))return 'kill';
    if(exp.scale_value!=null&&value<=Number(exp.scale_value))return 'scale';
    return 'ok';
  }
  if(exp.kill_value!=null&&value<=Number(exp.kill_value))return 'kill';
  if(exp.scale_value!=null&&value>=Number(exp.scale_value))return 'scale';
  return 'ok';
}
function latestCheckin(expId){return state.checkins.find(c=>c.experiment_id===expId)||null}
function flaggedExperiments(){return state.experiments.map(e=>({e,ci:latestCheckin(e.id)})).filter(x=>x.ci&&(x.ci.flag==='kill'||x.ci.flag==='scale'))}

/* ===== ROUTING ===== */
const VIEWS={overview:'Overview',campaigns:'Campaigns',tasks:'Task Board',experiments:'Experiments',analyst:'AI Growth Analyst'};
function route(){
  let v=location.hash.slice(1)||'overview';
  if(v==='dashboard')v='overview';if(v==='analyst'||v==='ai')v='analyst';
  if(!VIEWS[v])v='overview';
  document.querySelectorAll('.view').forEach(s=>s.classList.toggle('active',s.id==='view-'+v));
  document.querySelectorAll('.nav-item[data-view]').forEach(a=>{const on=a.dataset.view===v;a.classList.toggle('active',on);on?a.setAttribute('aria-current','page'):a.removeAttribute('aria-current')});
  $('crumbTitle').textContent=VIEWS[v];document.title=VIEWS[v]+' · CampusFest Growth Center';
  $('app').classList.remove('nav-open');
  window.scrollTo({top:0,behavior:'instant'});
  if(v==='analyst')setTimeout(()=>$('chatInput').focus(),60);
  Object.values(charts).forEach(ch=>ch&&ch.resize());
}

/* ===== CHARTS ===== */
const charts={};
const C={teal:'#38C9B0',lime:'#B8F36B',warn:'#FFAB70',bad:'#FF7A7A',blue:'#7AA7FF',grid:'rgba(140,163,196,.12)',text:'#98A7BC',navy:'#2B4A75'};
function chartDefaults(){
  Chart.defaults.color=C.text;Chart.defaults.borderColor=C.grid;
  Chart.defaults.font.family="'Geist','Inter',system-ui,sans-serif";Chart.defaults.font.size=12;
  Chart.defaults.animation.duration=REDUCED?0:700;
  Chart.defaults.plugins.tooltip.backgroundColor='#1B2A40';Chart.defaults.plugins.tooltip.borderColor='rgba(140,163,196,.3)';
  Chart.defaults.plugins.tooltip.borderWidth=1;Chart.defaults.plugins.tooltip.padding=10;Chart.defaults.plugins.tooltip.titleColor='#F3F6FC';
  Chart.defaults.plugins.tooltip.bodyColor='#C9D3E3';Chart.defaults.plugins.tooltip.cornerRadius=8;Chart.defaults.plugins.legend.labels.boxWidth=10;
  Chart.defaults.plugins.legend.labels.boxHeight=10;Chart.defaults.plugins.legend.labels.useBorderRadius=true;Chart.defaults.plugins.legend.labels.borderRadius=3;
}
const inr=v=>'₹'+Number(v).toLocaleString('en-IN');
const SHORT={'Campus Ambassadors':'Ambassadors','College Partnerships':'Colleges','Student Referrals':'Referrals','Organic Search':'Organic','Community Groups':'Community','Paid Social':'Paid Social','Creator Partners':'Creators'};
const shortName=n=>SHORT[n]||n;

function renderChannelChart(){
  const rows=BASELINE.channels.filter(c=>c.spend!=null);
  const m=ui.chMetric;
  const cfg={showUp:{label:'Show-up rate',fmt:v=>v+'%',max:100},cac:{label:'Cost per attendee',fmt:inr},attended:{label:'Verified attendees',fmt:v=>v.toLocaleString('en-IN')}}[m];
  const sorted=[...rows].sort((a,b)=>m==='cac'?a.cac-b.cac:b[m]-a[m]);
  const data=sorted.map(r=>r[m]);
  const colors=sorted.map(r=>PAID_CHANNELS.includes(r.name)?C.warn:C.teal);
  if(charts.channel)charts.channel.destroy();
  charts.channel=new Chart($('channelChart'),{type:'bar',
    data:{labels:sorted.map(r=>r.name),datasets:[{label:cfg.label,data,backgroundColor:colors,borderRadius:5,barThickness:20}]},
    options:{indexAxis:'y',responsive:true,maintainAspectRatio:false,
      plugins:{legend:{display:false},tooltip:{callbacks:{label:ctx=>{const r=sorted[ctx.dataIndex];return [`${cfg.label}: ${cfg.fmt(ctx.raw)}`,`Confirmed ${r.confirmed} · attended ${r.attended} · spend ${inr(r.spend)}`]}}}},
      scales:{x:{max:cfg.max,grid:{color:C.grid},ticks:{callback:v=>cfg.fmt(v)}},y:{grid:{display:false},ticks:{color:'#C9D3E3'}}}}});
}
function renderBudgetChart(){
  const cs=state.campaigns;
  if(charts.budget)charts.budget.destroy();
  charts.budget=new Chart($('budgetChart'),{type:'bar',
    data:{labels:cs.map(c=>shortName(c.name)),datasets:[
      {label:'2025 actual',data:cs.map(c=>Number(c.budget_2025||0)),backgroundColor:'rgba(152,167,188,.45)',borderRadius:4,barPercentage:.75,categoryPercentage:.7},
      {label:'2027 plan',data:cs.map(c=>Number(c.budget_2027||0)),backgroundColor:cs.map(c=>PAID_CHANNELS.includes(c.name)?C.warn:C.lime),borderRadius:4,barPercentage:.75,categoryPercentage:.7}]},
    options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false},tooltip:{callbacks:{title:items=>cs[items[0].dataIndex].name,label:ctx=>`${ctx.dataset.label}: ${inr(ctx.raw)}`}}},
      scales:{x:{grid:{display:false},ticks:{maxRotation:0,autoSkip:false}},y:{grid:{color:C.grid},ticks:{callback:v=>'₹'+(v/1000)+'K'}}}}});
  $('budgetTotalChip').textContent=`${fmtL(BASELINE.totals.totalSpend)} → ${fmtL(campaignTotal())}`;
}
function bridgeSteps(){
  const order=[2,1,3,4,5],names={1:'Bet #1 Retention',2:'Bet #2 Channels',3:'Bet #3 Contests',4:'Bet #4 Leaderboard',5:'Bet #5 Subsidy'};
  const steps=[{label:'2025 baseline',from:0,to:BASELINE.totals.verifiedAttendees,color:'#5E7699'}];let run=steps[0].to;
  order.forEach(n=>{const e=state.experiments.find(x=>Number(x.bet_number)===n);const add=e?Number(e.impact_attendees||0):(PLAN.bridge.find(b=>b.label.includes('#'+n))||{}).add||0;
    steps.push({label:names[n],from:run,to:run+add,add,color:n<=2?C.teal:n===3?C.warn:C.blue,status:e?e.status:''});run+=add});
  steps.push({label:'2027 stretch',from:0,to:run,color:C.lime});
  return steps;
}
function renderBridgeChart(){
  const s=bridgeSteps();
  if(charts.bridge)charts.bridge.destroy();
  charts.bridge=new Chart($('bridgeChart'),{type:'bar',
    data:{labels:s.map(x=>x.label),datasets:[{data:s.map(x=>[x.from,x.to]),backgroundColor:s.map(x=>x.color),borderRadius:4,barPercentage:.7}]},
    options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{display:false},tooltip:{callbacks:{label:ctx=>{const x=s[ctx.dataIndex];return x.add!=null?[`+${fmt(x.add)} attendees`,`Running total ${fmt(x.to)}`,x.status?`Status: ${x.status}`:'']:`${fmt(x.to)} attendees`}}}},
      scales:{x:{grid:{display:false},ticks:{maxRotation:0,autoSkip:false,callback:function(v){return this.getLabelForValue(v).split(' ')}}},y:{min:0,grid:{color:C.grid},ticks:{callback:v=>v.toLocaleString('en-IN')}}}},
    plugins:[{id:'vals',afterDatasetsDraw(chart){const {ctx}=chart;ctx.save();ctx.font="600 11.5px Geist, Inter, sans-serif";ctx.fillStyle='#F3F6FC';ctx.textAlign='center';
      chart.getDatasetMeta(0).data.forEach((bar,i)=>{const x=s[i];ctx.fillText(x.add!=null?'+'+fmt(x.add):(i===s.length-1?approx(x.to):fmt(x.to)),bar.x,bar.y-6)});ctx.restore()}}]});
}
function renderAllocChart(){
  const cs=state.campaigns,total=campaignTotal();
  const pal=['#B8F36B','#38C9B0','#7AA7FF','#6EE7D2','#A78BFA','#FFAB70','#FF7A7A','#F5D06B','#8FB3FF'];
  const col=(c,i)=>c.name==='Paid Social'?'#FFAB70':c.name==='Creator Partners'?'#FF7A7A':pal[i%5];
  if(charts.alloc)charts.alloc.destroy();
  charts.alloc=new Chart($('allocChart'),{type:'doughnut',
    data:{labels:cs.map(c=>c.name),datasets:[{data:cs.map(c=>Number(c.budget_2027||0)),backgroundColor:cs.map(col),borderColor:'#111C2D',borderWidth:3,hoverOffset:6}]},
    options:{responsive:true,maintainAspectRatio:false,cutout:'68%',plugins:{legend:{display:false},tooltip:{callbacks:{label:ctx=>`${ctx.label}: ${inr(ctx.raw)} (${total?(ctx.raw/total*100).toFixed(1):0}%)`}}}},
    plugins:[{id:'center',afterDraw(ch){const {ctx,chartArea:a}=ch;const x=(a.left+a.right)/2,y=(a.top+a.bottom)/2;ctx.save();ctx.textAlign='center';ctx.fillStyle='#98A7BC';ctx.font="500 12px Geist, Inter, sans-serif";ctx.fillText('2027 plan',x,y-10);ctx.fillStyle='#F3F6FC';ctx.font="650 20px Geist, Inter, sans-serif";ctx.fillText(fmtL(total),x,y+14);ctx.restore()}}]});
  $('allocLegend').innerHTML=cs.map((c,i)=>`<div class="ctx-row"><span style="display:flex;align-items:center;gap:8px"><i style="width:9px;height:9px;border-radius:3px;background:${col(c,i)};display:inline-block"></i>${esc(c.name)}</span><span class="num">${fmtCurrency(c.budget_2027)} <span class="dim">${total?(c.budget_2027/total*100).toFixed(0):0}%</span></span></div>`).join('');
}

/* ===== OVERVIEW ===== */
function kpiDefs(){
  const t=BASELINE.totals;
  if(ui.kpiMode==='plan') return [
    {l:'2027 stretch target',v:Math.round(stretchTotal()/50)*50,pre:'~',sub:'Baseline + the five bets',ico:'target',tone:'lime'},
    {l:'2027 base case',v:t.verifiedAttendees,pre:'~',sub:'Flat replay of 2025',ico:'equal'},
    {l:'Modelled registrations',v:PLAN.stageARegs,pre:'~',sub:'Stage A: ₹4.5L at ₹110 / ₹175 per reg',ico:'user-plus'},
    {l:'Modelled show-up',v:PLAN.modelShowUp,suf:'%',dec:1,pre:'~',sub:'Stage B: 90% / 75% by bucket',ico:'user-check',tone:'teal'},
    {l:'Channel budget (live)',v:campaignTotal(),pre:'₹',sub:`Envelope ${fmtCurrency(PLAN.envelope)}`,ico:'wallet'},
    {l:'Modelled cost / attendee',v:PLAN.costPerAttendee,pre:'~₹',sub:'₹6.0L programme spend',ico:'indian-rupee'}];
  return [
    {l:'Confirmed registrations',v:t.confirmedRegistrants,sub:`of ${fmt(t.totalRegistrations)} completed registrations`,ico:'clipboard-check'},
    {l:'Verified attendees',v:t.verifiedAttendees,sub:'1,945 registered + 125 walk-ins',ico:'users',tone:'teal'},
    {l:'True show-up rate',v:t.showUpRate,suf:'%',dec:1,sub:'595 confirmed no-shows (raw data said 82.3%)',ico:'alert-triangle',tone:'warn'},
    {l:'Blended CAC',v:t.blendedCAC,pre:'₹',sub:'₹2.74L spend ÷ 1,945 attributed attendees',ico:'indian-rupee'},
    {l:'2027 base case',v:t.verifiedAttendees,pre:'~',sub:'Flat replay of 2025 actual',ico:'equal'},
    {l:'2027 stretch target',v:Math.round(stretchTotal()/50)*50,pre:'~',sub:'2.2x base across five bets',ico:'target',tone:'lime'}];
}
function renderKPIs(animate){
  const tones={teal:'var(--teal)',warn:'var(--warn)',lime:'var(--accent)'};
  const defs=kpiDefs();
  $('kpis').innerHTML=defs.map((k,i)=>`<div class="kpi"><div class="kpi-top"><span class="kpi-label">${k.l}</span><span class="kpi-ico" style="${k.tone?`color:${tones[k.tone]}`:''}"><i data-lucide="${k.ico}"></i></span></div><div class="kpi-val" id="kv${i}" style="${k.tone?`color:${tones[k.tone]}`:''}">${k.pre||''}${Number(k.v).toLocaleString('en-IN',{minimumFractionDigits:k.dec||0,maximumFractionDigits:k.dec||0})}${k.suf||''}</div><div class="kpi-sub">${k.sub}</div></div>`).join('');
  if(animate)defs.forEach((k,i)=>countUp($('kv'+i),k.v,{prefix:k.pre||'',suffix:k.suf||'',dec:k.dec||0}));
  icons();
}
function renderFunnel(){
  const f=BASELINE.funnel,max=Math.log10(f[0].value);
  const cols=['#7AA7FF','#6E9CF5','#5AB8E0','#45C4C4','#38C9B0','#7DDB8A','#B8F36B'];
  const last=f.length-1;
  $('funnel').innerHTML=f.map((s,i)=>{const w=Math.log10(s.value)/max*100;
    // Last stage includes 125 walk-ins who never registered, so show-up must use registered attendees only (1,945 / 2,540).
    const conv=i===last?BASELINE.totals.registeredAttendees/BASELINE.totals.confirmedRegistrants*100:i?(s.value/f[i-1].value*100):null;
    const tone=i===last?'warn':conv!=null&&conv<30?'bad':'muted';
    return `<div class="funnel-row"><span class="lab">${s.label}</span><div class="funnel-track"><div class="funnel-bar" data-w="${w}" style="background:${cols[i]}">${fmt(s.value)}</div></div><span class="conv num ${tone}">${conv==null?'100%':conv.toFixed(1)+'%'}${i===last?' show-up':''}</span></div>`}).join('');
  requestAnimationFrame(()=>document.querySelectorAll('.funnel-bar').forEach(b=>b.style.width=b.dataset.w+'%'));
}
function renderTargets(){
  $('targets').innerHTML=[BASELINE.targets.original,BASELINE.targets.revised].map(t=>{const over=t.pct>=100;
    return `<div style="margin-bottom:12px"><div style="display:flex;justify-content:space-between;font-size:13px;margin-bottom:6px"><span>${t.label} <span class="dim">· goal ${fmt(t.goal)}</span></span><b class="num ${over?'good':'bad'}">${over?'+':''}${(t.pct-100).toFixed(1)}%</b></div>
    <div class="mini-bar" style="height:8px"><i style="width:${Math.min(t.pct,100)}%;background:${over?C.teal:C.bad}"></i></div></div>`}).join('')+
    `<p class="dim" style="font-size:12.5px">2,070 attendees on 91.3% of the ₹3.0L revised budget.</p>`;
  const paidSpend=BASELINE.channels.filter(c=>PAID_CHANNELS.includes(c.name)).reduce((a,c)=>a+c.spend,0);
  const paidAtt=BASELINE.channels.filter(c=>PAID_CHANNELS.includes(c.name)).reduce((a,c)=>a+c.attended,0);
  const sp=paidSpend/BASELINE.totals.totalSpend*100,ap=paidAtt/BASELINE.totals.registeredAttendees*100;
  const row=(l,v,col)=>`<div style="display:grid;grid-template-columns:118px 1fr 48px;gap:10px;align-items:center;font-size:12.5px;margin-bottom:8px"><span class="muted">${l}</span><div style="display:flex;height:10px;border-radius:5px;overflow:hidden;background:var(--elev-2)"><i style="width:${100-v}%;background:${C.teal}"></i><i style="width:${v}%;background:${col}"></i></div><b class="num" style="text-align:right">${v.toFixed(0)}%</b></div>`;
  $('spendSplit').innerHTML=row('Share of spend',sp,C.warn)+row('Share of attendees',ap,C.warn)+
    `<p class="dim" style="font-size:12.5px">Paid channels took ${sp.toFixed(0)}% of spend for ${ap.toFixed(0)}% of registered attendees.</p>`;
}
function renderInsights(){
  const ch=BASELINE.channels.filter(c=>c.cac!=null);const cheap=[...ch].sort((a,b)=>a.cac-b.cac)[0],dear=[...ch].sort((a,b)=>b.cac-a.cac)[0];
  const good=ch.filter(c=>!PAID_CHANNELS.includes(c.name)),paid=ch.filter(c=>PAID_CHANNELS.includes(c.name));
  const sum=(a,k)=>a.reduce((s,c)=>s+c[k],0);
  const gReg=sum(good,'spend')/sum(good,'confirmed'),pReg=sum(paid,'spend')/sum(paid,'confirmed');
  const gShow=sum(good,'attended')/sum(good,'confirmed')*100,pShow=sum(paid,'attended')/sum(paid,'confirmed')*100;
  const total=campaignTotal(),gap=PLAN.envelope-total,flags=flaggedExperiments();
  const items=[
    {ic:'alert-triangle',tone:'warn',t:'Show-up is 76.6%, not 82.3%',p:'The raw rate counted 145 walk-ins as shows without counting them as registrants. Rebuilt per person, 595 confirmed people never came.',src:'2025 dataset'},
    {ic:'git-compare',tone:'teal',t:`Relationship channels convert ${(pReg/gReg).toFixed(1)}x cheaper`,p:`${fmtCurrency(gReg)} per registration at ${gShow.toFixed(1)}% show-up, against ${fmtCurrency(pReg)} at ${pShow.toFixed(1)}% for Paid Social and Creators.`,src:'2025 dataset'},
    {ic:'badge-indian-rupee',tone:'lime',t:`${cheap.name} is cheapest at ${fmtCurrency(cheap.cac)} per attendee`,p:`${dear.name} costs ${fmtCurrency(dear.cac)}, ${(dear.cac/cheap.cac).toFixed(1)}x more for each person who actually showed up.`,src:'2025 dataset'},
    {ic:'pie-chart',tone:'blue',t:`Paid channels hold ${paidShare2027().toFixed(1)}% of the 2027 plan`,p:`Down from 55% of 2025 spend. ${gap>=0?`${fmtCurrency(gap)} of the ${fmtCurrency(PLAN.envelope)} envelope is unallocated.`:`The plan is ${fmtCurrency(-gap)} over the ${fmtCurrency(PLAN.envelope)} envelope.`}`,src:'Live plan'},
    flags.length?{ic:'siren',tone:'bad',t:`${flags.length} bet${flags.length>1?'s':''} crossed a threshold`,p:flags.map(f=>`Bet #${f.e.bet_number} → ${f.ci.flag.toUpperCase()} (${f.ci.metric_value}${f.e.metric_unit||''})`).join(' · '),src:'Live check-ins'}
      :{ic:'flask-conical',tone:'blue',t:'No threshold breaches yet',p:state.checkins.length?'Every logged check-in is inside its normal band.':'Log weekly numbers on the Experiments page and breaches appear here automatically.',src:'Live check-ins'}
  ];
  const bg={warn:'var(--warn-soft)',teal:'var(--teal-soft)',lime:'var(--accent-soft)',blue:'var(--blue-soft)',bad:'var(--bad-soft)'},fg={warn:'var(--warn)',teal:'var(--teal)',lime:'var(--accent)',blue:'var(--blue)',bad:'var(--bad)'};
  $('insights').innerHTML=items.map(x=>`<div class="insight"><div class="ic" style="background:${bg[x.tone]};color:${fg[x.tone]}"><i data-lucide="${x.ic}"></i></div><div><b>${esc(x.t)}</b><p>${esc(x.p)}</p><div class="src">Source: ${x.src}</div></div></div>`).join('');
}
function renderChannelTable(){
  const rows=BASELINE.channels;
  $('channelTable').innerHTML=`<thead><tr><th>Channel</th><th class="r">Confirmed</th><th class="r">Attended</th><th>Show-up</th><th class="r">Spend</th><th class="r">₹ / attendee</th></tr></thead><tbody>`+
    rows.map(c=>{const paid=PAID_CHANNELS.includes(c.name),walk=c.spend==null;
      return `<tr><td><span style="display:flex;align-items:center;gap:8px"><i style="width:8px;height:8px;border-radius:50%;background:${walk?C.text:paid?C.warn:C.teal};display:inline-block"></i>${esc(walk?'Walk-ins (clean)':c.name)}</span></td><td class="r num">${walk?'-':fmt(c.confirmed)}</td><td class="r num">${fmt(c.attended)}</td>
      <td>${walk?'<span class="dim">n/a</span>':`<div style="display:flex;align-items:center;gap:8px"><div class="mini-bar" style="flex:1"><i style="width:${c.showUp}%;background:${paid?C.warn:C.teal}"></i></div><span class="num" style="width:42px">${c.showUp}%</span></div>`}</td>
      <td class="r num">${walk?'<span class="dim">not attributed</span>':fmtCurrency(c.spend)}</td><td class="r num ${paid?'warn':''}">${walk?'<span class="dim">unavailable</span>':fmtCurrency(c.cac)}</td></tr>`}).join('')+
    `<tr><td><b>Total</b></td><td class="r num"><b>2,540</b></td><td class="r num"><b>2,070</b></td><td><b>76.6%</b></td><td class="r num"><b>₹2,74,000</b></td><td class="r num"><b>₹141</b></td></tr></tbody>`;
}
function renderActivity(){
  const el=$('activity');if(!el)return;
  if(!state.loaded){el.innerHTML=[1,2,3,4].map(()=>'<div class="sk" style="height:34px;margin-bottom:8px"></div>').join('');return}
  if(!state.activity.length){el.innerHTML='<div class="empty">No activity yet. Changes anyone makes appear here.</div>';return}
  el.innerHTML=state.activity.slice(0,9).map(a=>`<div class="act"><span class="d ${esc(a.action)}"></span><div style="min-width:0"><div><b>${esc(a.entity_name||a.entity_type)}</b> <span class="muted">${esc(a.detail||a.action)}</span></div><div class="tm">${timeAgo(a.created_at)}</div></div></div>`).join('');
}
function renderAlerts(){
  const f=flaggedExperiments();
  $('alerts').innerHTML=f.map(({e,ci})=>{const k=ci.flag==='kill';
    return `<div class="alert-row ${ci.flag}"><i data-lucide="${k?'octagon-alert':'rocket'}" style="color:${k?C.bad:C.teal};margin-top:2px"></i><div style="font-size:13.5px"><b>Bet #${e.bet_number} · ${esc(e.name)}: ${k?'kill':'scale'} threshold crossed</b><div class="muted">Latest check-in ${esc(ci.week_label)}: ${ci.metric_value}${esc(e.metric_unit||'')}. ${k?'Next step: '+esc(e.kill_threshold||''):'Next step: '+esc(e.scale_threshold||'')}</div></div><a class="btn sm" style="margin-left:auto" href="#experiments">Open</a></div>`}).join('');
}
function renderOverview(animate){renderKPIs(animate);renderInsights();renderBudgetChart();renderBridgeChart();renderActivity();renderAlerts();icons()}

/* ===== NAV / BELL ===== */
let bellSeen=0;
function renderBell(){
  const f=flaggedExperiments();
  const b=$('bellBadge');const unread=f.length+(state.loaded?Math.min(9,Math.max(0,state.activity.length-bellSeen)):0);
  b.hidden=!unread;b.textContent=unread;
  $('bellMeta').textContent=`${f.length} alert${f.length===1?'':'s'}`;
  $('bellList').innerHTML=(f.map(({e,ci})=>`<div class="pop-item"><i data-lucide="${ci.flag==='kill'?'octagon-alert':'rocket'}" style="color:${ci.flag==='kill'?C.bad:C.teal}"></i><div><b>Bet #${e.bet_number} ${ci.flag.toUpperCase()}</b><div class="muted" style="font-size:12px">${esc(e.name)} · ${ci.metric_value}${esc(e.metric_unit||'')} (${esc(ci.week_label)})</div></div></div>`).join('')+
    state.activity.slice(0,10).map(a=>`<div class="pop-item"><i data-lucide="history" class="dim"></i><div><div style="font-size:12.5px"><b>${esc(a.entity_name||'')}</b> <span class="muted">${esc(a.detail||'')}</span></div><div class="dim" style="font-size:11.5px">${timeAgo(a.created_at)}</div></div></div>`).join(''))||'<div class="empty" style="margin:6px">Nothing new</div>';
  $('navCampaigns').textContent=state.campaigns.length;$('navTasks').textContent=state.tasks.filter(t=>t.status!=='done').length;
  $('navExp').textContent=f.length||state.experiments.length;$('navExp').classList.toggle('alert',!!f.length);
  icons();
}

/* ===== CAMPAIGNS ===== */
const skStats=()=>[1,2,3,4].map(()=>'<div class="stat"><div class="sk" style="height:12px;width:60%"></div><div class="sk" style="height:24px;width:45%;margin-top:10px"></div><div class="sk" style="height:10px;width:70%;margin-top:10px"></div></div>').join('');
function renderCampaigns(){
  const total=campaignTotal(),gap=PLAN.envelope-total;
  if(!state.loaded){$('campStats').innerHTML=skStats();$('campCount').textContent='Loading…';$('campTable').innerHTML='<tbody>'+[1,2,3,4,5].map(()=>'<tr><td colspan="6"><div class="sk" style="height:22px"></div></td></tr>').join('')+'</tbody>';return}
  $('campStats').innerHTML=[
    {l:'Planned envelope',v:fmtCurrency(PLAN.envelope),s:'2027 channel budget (+64% vs 2025)'},
    {l:'Allocated',v:fmtCurrency(total),s:`${state.campaigns.length} campaigns`},
    {l:gap>=0?'Unallocated':'Over envelope',v:fmtCurrency(Math.abs(gap)),s:gap>=0?'Available to reassign':'Reduce a campaign to fit',c:gap<0?'bad':gap>0?'lime':''},
    {l:'Paid channel share',v:paidShare2027().toFixed(1)+'%',s:'Was 55.5% of 2025 spend',c:'warn'}
  ].map(x=>`<div class="stat"><div class="l">${x.l}</div><div class="v ${x.c||''}">${x.v}</div><div class="s">${x.s}</div></div>`).join('');
  const list=state.campaigns.filter(c=>ui.cFilter==='all'||c.status===ui.cFilter);
  $('campCount').textContent=`${list.length} of ${state.campaigns.length} shown · click a row to edit`;
  if(!state.loaded){$('campTable').innerHTML='<tbody>'+[1,2,3,4,5].map(()=>'<tr><td colspan="6"><div class="sk" style="height:22px"></div></td></tr>').join('')+'</tbody>';return}
  $('campTable').innerHTML=`<thead><tr><th>Campaign</th><th class="r">2025 actual</th><th class="r">2027 budget</th><th>Share</th><th>Status</th><th></th></tr></thead><tbody>`+
    (list.length?list.map(c=>{const b=baselineFor(c.name),share=total?c.budget_2027/total*100:0,paid=PAID_CHANNELS.includes(c.name),ch=c.budget_2025?((c.budget_2027-c.budget_2025)/c.budget_2025*100):null;
      return `<tr class="click" data-cid="${c.id}" tabindex="0"><td><div style="font-weight:550">${esc(c.name)}</div><div class="dim" style="font-size:12px">${esc(c.owner||'Unassigned')}${b?` · ${b.showUp}% show-up · ${fmtCurrency(b.cac)}/attendee`:''}</div></td>
      <td class="r num muted">${c.budget_2025?fmtCurrency(c.budget_2025):'-'}</td><td class="r num"><b>${fmtCurrency(c.budget_2027)}</b>${ch!=null?`<div class="${ch>=0?'good':'warn'}" style="font-size:11.5px">${ch>=0?'+':''}${ch.toFixed(0)}%</div>`:''}</td>
      <td style="min-width:110px"><div style="display:flex;align-items:center;gap:8px"><div class="mini-bar" style="flex:1"><i style="width:${share}%;background:${paid?C.warn:C.lime}"></i></div><span class="num dim" style="font-size:12px;width:34px">${share.toFixed(0)}%</span></div></td>
      <td><select class="input mini" data-cstatus="${c.id}" aria-label="Status of ${esc(c.name)}">${['planned','running','paused','scaled','ended'].map(s=>`<option ${s===c.status?'selected':''}>${s}</option>`).join('')}</select></td>
      <td class="r"><button class="icon-btn" style="width:30px;height:30px" data-cdel="${c.id}" aria-label="Delete ${esc(c.name)}"><i data-lucide="trash-2"></i></button></td></tr>`}).join(''):`<tr><td colspan="6"><div class="empty">No ${ui.cFilter} campaigns.</div></td></tr>`)+'</tbody>';
  renderAllocChart();icons();
}
function campaignPanel(c){
  const isNew=!c;c=c||{name:'',owner:'',budget_2027:'',status:'planned',budget_2025:0};
  const b=baselineFor(c.name);
  const perf=b?`<div class="eyebrow">2025 performance</div><div class="perf"><div><div class="l">Spend</div><div class="v">${fmtCurrency(b.spend)}</div></div><div><div class="l">Attended</div><div class="v">${fmt(b.attended)}</div></div><div><div class="l">Show-up</div><div class="v ${PAID_CHANNELS.includes(b.name)?'warn':'good'}">${b.showUp}%</div></div><div><div class="l">Cost / attendee</div><div class="v">${fmtCurrency(b.cac)}</div></div></div>`:'';
  openPanel(isNew?'New campaign':c.name,
    `${perf}<form id="campForm" class="form-grid" novalidate>
      <div class="field full"><label for="f-name">Campaign name</label><input class="input" id="f-name" value="${esc(c.name)}" required></div>
      <div class="field"><label for="f-budget">2027 budget (₹)</label><input class="input num" id="f-budget" type="number" min="0" step="1000" value="${esc(c.budget_2027)}" required></div>
      <div class="field"><label for="f-status">Status</label><select class="input" id="f-status">${['planned','running','paused','scaled','ended'].map(s=>`<option ${s===c.status?'selected':''}>${s}</option>`).join('')}</select></div>
      <div class="field full"><label for="f-owner">Owner</label><input class="input" id="f-owner" value="${esc(c.owner||'')}" placeholder="e.g. Growth Team"></div>
      <div class="full dim" style="font-size:12.5px" id="f-impact"></div></form>`,
    `${isNew?'':`<button class="btn danger" id="pDel" style="margin-right:auto"><i data-lucide="trash-2"></i>Delete</button>`}<button class="btn ghost" id="pCancel">Cancel</button><button class="btn primary" id="pSave">${isNew?'Create campaign':'Save changes'}</button>`);
  const upd=()=>{const v=Number($('f-budget').value||0),newTotal=campaignTotal()-Number(isNew?0:c.budget_2027||0)+v,gap=PLAN.envelope-newTotal;
    $('f-impact').innerHTML=`Plan total after save: <b class="num">${fmtCurrency(newTotal)}</b> · ${gap>=0?`${fmtCurrency(gap)} unallocated`:`<span class="bad">${fmtCurrency(-gap)} over the envelope</span>`}`};
  $('f-budget').addEventListener('input',upd);upd();
  $('pCancel').onclick=closePanel;
  $('pSave').onclick=()=>saveCampaign(isNew?null:c.id);
  $('campForm').onsubmit=e=>{e.preventDefault();saveCampaign(isNew?null:c.id)};
  if(!isNew)$('pDel').onclick=()=>deleteCampaign(c.id);
}
async function saveCampaign(id){
  const name=$('f-name').value.trim(),budget=Number($('f-budget').value),status=$('f-status').value,owner=$('f-owner').value.trim();
  if(!name){toast('Campaign name is required','err');$('f-name').focus();return}
  if(!Number.isFinite(budget)||budget<0||$('f-budget').value===''){toast('Enter a budget of ₹0 or more','err');$('f-budget').focus();return}
  if(id){
    const c=state.campaigns.find(x=>x.id===id);const prev={...c};
    Object.assign(c,{name,budget_2027:budget,status,owner});renderAllState();closePanel();
    const {error}=await sb.from('campaigns').update({name,budget_2027:budget,status,owner,updated_at:new Date().toISOString()}).eq('id',id);
    if(error){Object.assign(c,prev);renderAllState();toast('Save failed: '+error.message,'err');return}
    toast('Campaign updated');
    const d=[];if(prev.budget_2027!=budget)d.push(`budget ${fmtCurrency(prev.budget_2027)} → ${fmtCurrency(budget)}`);if(prev.status!==status)d.push(`status → ${status}`);if(prev.owner!==owner)d.push(`owner → ${owner||'Unassigned'}`);if(prev.name!==name)d.push('renamed');
    if(d.length)logActivity('campaign',name,'update',d.join(', '));
  }else{
    const row={id:uid(),name,channel:name.toLowerCase().replace(/\s+/g,'_'),owner,budget_2027:budget,budget_2025:0,status};
    state.campaigns.push(row);renderAllState();closePanel();
    const {error}=await sb.from('campaigns').insert(row);
    if(error){state.campaigns=state.campaigns.filter(x=>x.id!==row.id);renderAllState();toast('Save failed: '+error.message,'err');return}
    toast('Campaign created');logActivity('campaign',name,'create','added with budget '+fmtCurrency(budget));
  }
}
async function setCampaignBudget(id,value){
  const c=state.campaigns.find(x=>x.id===id);if(!c)return false;const prev=c.budget_2027;
  c.budget_2027=value;renderAllState();
  const {error}=await sb.from('campaigns').update({budget_2027:value,updated_at:new Date().toISOString()}).eq('id',id);
  if(error){c.budget_2027=prev;renderAllState();toast('Sync failed','err');return false}
  logActivity('campaign',c.name,'update',`budget ${fmtCurrency(prev)} → ${fmtCurrency(value)} (via AI analyst)`);return true;
}
async function updateCampaignStatus(id,status,via){
  const c=state.campaigns.find(x=>x.id===id);if(!c)return false;const prev=c.status;
  c.status=status;renderAllState();
  const {error}=await sb.from('campaigns').update({status}).eq('id',id);
  if(error){c.status=prev;renderAllState();toast('Update failed','err');return false}
  logActivity('campaign',c.name,'update','status changed to '+status+(via?' (via AI analyst)':''));return true;
}
async function deleteCampaign(id){
  const c=state.campaigns.find(x=>x.id===id);if(!c)return;
  if(!await confirmDialog(`Delete ${c.name}?`,`This removes the campaign and its ${fmtCurrency(c.budget_2027)} allocation for everyone in the workspace.`))return;
  closePanel();state.campaigns=state.campaigns.filter(x=>x.id!==id);renderAllState();
  const {error}=await sb.from('campaigns').delete().eq('id',id);
  if(error){state.campaigns.push(c);renderAllState();toast('Delete failed','err');return}
  toast('Campaign deleted');logActivity('campaign',c.name,'delete','was removed');
}

/* ===== TASKS ===== */
const STATUS_LABEL={todo:'To do',doing:'Doing',done:'Done'};
function campaignName(id){const c=state.campaigns.find(x=>x.id===id);return c?c.name:null}
function renderTasks(){
  const q=($('taskSearch').value||'').toLowerCase(),pr=$('taskPrio').value,ow=$('taskOwner').value;
  const owners=[...new Set(state.tasks.map(t=>t.owner||'Unassigned'))].sort();
  const cur=ow;$('taskOwner').innerHTML='<option value="">All owners</option>'+owners.map(o=>`<option ${o===cur?'selected':''}>${esc(o)}</option>`).join('');
  const list=state.tasks.filter(t=>(!q||(t.title||'').toLowerCase().includes(q)||(t.owner||'').toLowerCase().includes(q))&&(!pr||t.priority===pr)&&(!ow||(t.owner||'Unassigned')===ow));
  $('taskCount').textContent=`${list.length} of ${state.tasks.length} tasks`;
  ['todo','doing','done'].forEach(s=>{
    const items=list.filter(t=>t.status===s);$('n-'+s).textContent=items.length;
    if(!state.loaded){$('col-'+s).innerHTML='<div class="sk" style="height:86px;margin-bottom:8px"></div><div class="sk" style="height:86px"></div>';return}
    $('col-'+s).innerHTML=items.length?items.map(t=>{const cn=campaignName(t.linked_campaign);
      return `<article class="task" draggable="true" data-tid="${t.id}" tabindex="0" aria-label="${esc(t.title)}">
        <div class="t">${esc(t.title)}</div>
        <div class="meta"><span class="prio ${esc(t.priority||'medium')}">${esc(t.priority||'medium')}</span>${cn?`<span class="chip" style="font-size:11.5px;padding:2px 8px"><i data-lucide="megaphone"></i>${esc(cn)}</span>`:''}</div>
        <div class="foot"><span class="owner"><i>${initials(t.owner||'Unassigned')}</i>${esc(t.owner||'Unassigned')}</span>
          <select class="input mini" data-tstatus="${t.id}" aria-label="Move task">${['todo','doing','done'].map(x=>`<option value="${x}" ${x===t.status?'selected':''}>${STATUS_LABEL[x]}</option>`).join('')}</select></div></article>`}).join('')
      :`<div class="empty">${q||pr||ow?'No matching tasks':'Drop a task here'}</div>`;
  });
  icons();
}
function taskPanel(t,defaultStatus){
  const isNew=!t;t=t||{title:'',owner:'',priority:'medium',status:defaultStatus||'todo',linked_campaign:''};
  openPanel(isNew?'New task':'Edit task',
    `<form id="taskForm" class="form-grid" novalidate>
      <div class="field full"><label for="t-title">Task</label><textarea class="input" id="t-title" required placeholder="e.g. Draft the 24h reconfirmation message">${esc(t.title)}</textarea></div>
      <div class="field"><label for="t-owner">Owner</label><input class="input" id="t-owner" value="${esc(t.owner||'')}" placeholder="Unassigned"></div>
      <div class="field"><label for="t-prio">Priority</label><select class="input" id="t-prio">${['high','medium','low'].map(p=>`<option ${p===t.priority?'selected':''}>${p}</option>`).join('')}</select></div>
      <div class="field"><label for="t-status">Status</label><select class="input" id="t-status">${['todo','doing','done'].map(s=>`<option value="${s}" ${s===t.status?'selected':''}>${STATUS_LABEL[s]}</option>`).join('')}</select></div>
      <div class="field"><label for="t-camp">Linked campaign</label><select class="input" id="t-camp"><option value="">None</option>${state.campaigns.map(c=>`<option value="${c.id}" ${c.id===t.linked_campaign?'selected':''}>${esc(c.name)}</option>`).join('')}</select></div>
    </form>`,
    `${isNew?'':`<button class="btn danger" id="pDel" style="margin-right:auto"><i data-lucide="trash-2"></i>Delete</button>`}<button class="btn ghost" id="pCancel">Cancel</button><button class="btn primary" id="pSave">${isNew?'Create task':'Save changes'}</button>`);
  $('pCancel').onclick=closePanel;$('pSave').onclick=()=>saveTask(isNew?null:t.id);
  if(!isNew)$('pDel').onclick=()=>deleteTask(t.id);
}
async function saveTask(id){
  const title=$('t-title').value.trim(),owner=$('t-owner').value.trim()||'Unassigned',priority=$('t-prio').value,status=$('t-status').value,linked_campaign=$('t-camp').value||null;
  if(!title){toast('Task title is required','err');$('t-title').focus();return}
  if(id){
    const t=state.tasks.find(x=>x.id===id),prev={...t};Object.assign(t,{title,owner,priority,status,linked_campaign});renderAllState();closePanel();
    const {error}=await sb.from('tasks').update({title,owner,priority,status,linked_campaign,updated_at:new Date().toISOString()}).eq('id',id);
    if(error){Object.assign(t,prev);renderAllState();toast('Save failed','err');return}
    toast('Task updated');logActivity('task',title,'update',prev.status!==status?'moved to '+STATUS_LABEL[status]:'details edited');
  }else{
    const row={id:uid(),title,owner,priority,status,linked_campaign};state.tasks.push(row);renderAllState();closePanel();
    const {error}=await sb.from('tasks').insert(row);
    if(error){state.tasks=state.tasks.filter(x=>x.id!==row.id);renderAllState();toast('Save failed','err');return}
    toast('Task created');logActivity('task',title,'create','added to '+STATUS_LABEL[status]);
  }
}
async function updateTaskStatus(id,status){
  const t=state.tasks.find(x=>x.id===id);if(!t||t.status===status)return;const prev=t.status;
  t.status=status;renderAllState();
  const {error}=await sb.from('tasks').update({status}).eq('id',id);
  if(error){t.status=prev;renderAllState();toast('Update failed','err');return}
  logActivity('task',t.title,'update','moved to '+STATUS_LABEL[status]);
}
async function deleteTask(id){
  const t=state.tasks.find(x=>x.id===id);if(!t)return;
  if(!await confirmDialog('Delete this task?',`"${t.title}" will be removed for everyone.`))return;
  closePanel();state.tasks=state.tasks.filter(x=>x.id!==id);renderAllState();
  const {error}=await sb.from('tasks').delete().eq('id',id);
  if(error){state.tasks.push(t);renderAllState();toast('Delete failed','err');return}
  toast('Task deleted');logActivity('task',t.title,'delete','was removed');
}
async function createTaskDirect(title,owner){
  const row={id:uid(),title,owner:owner||'Unassigned',status:'todo',priority:'medium'};state.tasks.push(row);renderAllState();
  const {error}=await sb.from('tasks').insert(row);
  if(error){state.tasks=state.tasks.filter(x=>x.id!==row.id);renderAllState();toast('Sync failed','err');return false}
  logActivity('task',title,'create','added to To do (via AI analyst)');return true;
}

/* ===== EXPERIMENTS ===== */
function gaugeHTML(e,latest){
  const sv=e.scale_value!=null?Number(e.scale_value):null,kv=e.kill_value!=null?Number(e.kill_value):null;if(sv==null)return '';
  const below=e.threshold_direction==='below_is_bad',u=e.metric_unit||'';
  let max=below?Math.max(kv||sv,sv)*1.4:(u.includes('%')?100:Math.max(sv,kv||0)*1.5);
  if(latest)max=Math.max(max,Number(latest.metric_value)*1.1);
  const p=v=>Math.max(0,Math.min(100,v/max*100));
  let zones='';
  if(below){zones=`<div class="zone" style="left:0;width:${p(sv)}%;background:rgba(56,201,176,.55);border-radius:5px 0 0 5px"></div>${kv!=null?`<div class="zone" style="left:${p(kv)}%;right:0;background:rgba(255,171,112,.55);border-radius:0 5px 5px 0"></div>`:''}`}
  else{zones=`${kv?`<div class="zone" style="left:0;width:${p(kv)}%;background:rgba(255,171,112,.55);border-radius:5px 0 0 5px"></div>`:''}<div class="zone" style="left:${p(sv)}%;right:0;background:rgba(56,201,176,.55);border-radius:0 5px 5px 0"></div>`}
  const mk=(v,label,cls,pos)=>`<div class="mark" style="left:${p(v)}%;background:${cls}"><span class="${pos}" style="color:${cls}">${label}</span></div>`;
  return `<div class="gauge" aria-hidden="true">${zones}${mk(sv,'scale '+(below?'≤ ':'≥ ')+sv+u,C.teal,'up')}${kv?mk(kv,'kill '+(below?'> ':'< ')+kv+u,C.warn,'up'):''}${latest?mk(Number(latest.metric_value),'latest '+latest.metric_value+u,'#F3F6FC','dn'):''}</div>`;
}
function renderExperiments(){
  if(!state.loaded){$('expStats').innerHTML=skStats();$('expList').innerHTML=[1,2].map(()=>'<div class="sk" style="height:260px"></div>').join('');return}
  const exps=state.experiments,flags=flaggedExperiments(),total=exps.reduce((a,e)=>a+Number(e.impact_attendees||0),0);
  const high=exps.filter(e=>(BET_META[e.bet_number]||{}).conf==='high').reduce((a,e)=>a+Number(e.impact_attendees||0),0);
  $('expStats').innerHTML=[
    {l:'Expected new attendees',v:'+'+fmt(total),s:'Across the five bets'},
    {l:'Data-backed share',v:total?Math.round(high/total*100)+'%':'-',s:'From high-confidence bets #1 and #2',c:'lime'},
    {l:'Running now',v:exps.filter(e=>e.status==='running').length+' / '+exps.length,s:'Others are planned or decided'},
    {l:'Threshold alerts',v:flags.length,s:flags.length?'See flagged bets below':'No breaches in logged check-ins',c:flags.length?'bad':''}
  ].map(x=>`<div class="stat"><div class="l">${x.l}</div><div class="v ${x.c||''}">${x.v}</div><div class="s">${x.s}</div></div>`).join('');
  if(!state.loaded){$('expList').innerHTML=[1,2].map(()=>'<div class="sk" style="height:260px"></div>').join('');return}
  const list=exps.filter(e=>ui.eFilter==='all'||(BET_META[e.bet_number]||{}).conf===ui.eFilter);
  if(!list.length){$('expList').innerHTML='<div class="empty">No bets in this group.</div>';return}
  const confChip={high:'teal',experimental:'warn',external:'blue'};
  $('expList').innerHTML=list.map(e=>{const m=BET_META[e.bet_number]||{},hist=state.checkins.filter(c=>c.experiment_id===e.id),latest=hist[0];
    return `<article class="card exp" id="exp-${e.id}">
      <div class="exp-head">
        <div class="exp-num">${e.bet_number}</div>
        <div style="min-width:0;flex:1">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap"><span class="exp-title">${esc(e.name)}</span><span class="chip ${confChip[m.conf]||''}" title="${esc(m.confNote||'')}">${esc(m.confLabel||'')}</span>${latest&&latest.flag!=='ok'?`<span class="chip ${latest.flag==='kill'?'bad':'teal'}"><i data-lucide="${latest.flag==='kill'?'octagon-alert':'rocket'}"></i>${latest.flag.toUpperCase()}</span>`:''}</div>
          <p class="exp-hyp">${esc(e.hypothesis)}</p>
        </div>
        ${m.art?`<img class="exp-art" src="${m.art}" alt="" aria-hidden="true">`:''}
        <div class="exp-right">
          <div class="exp-impact">+${fmt(e.impact_attendees)}<small>expected attendees</small></div>
          <div style="display:flex;gap:6px;align-items:center"><select class="input mini" data-estatus="${e.id}" aria-label="Status of bet ${e.bet_number}">${['planned','running','scaled','killed'].map(s=>`<option ${s===e.status?'selected':''}>${s}</option>`).join('')}</select><button class="icon-btn" style="width:28px;height:28px" data-eedit="${e.id}" aria-label="Edit bet ${e.bet_number}"><i data-lucide="pencil"></i></button></div>
        </div>
      </div>
      <div class="exp-facts">
        <div><div class="l">Budget</div><div class="v">${Number(e.budget)?fmtCurrency(e.budget):'Sponsor-funded'}</div></div>
        <div><div class="l">Owner</div><div class="v">${esc(e.owner||'Unassigned')}</div></div>
        <div><div class="l">Leading indicator</div><div class="v">${esc(e.primary_kpi||'-')}</div></div>
        <div><div class="l">Timeline</div><div class="v">${esc(m.timeline||'-')}</div></div>
      </div>
      <div class="thresholds">
        <div class="th scale"><div class="h"><i data-lucide="trending-up"></i>Scale when</div><div class="rule">${esc(e.scale_threshold||'-')}</div>${e.scale_value!=null?`<div class="num">${e.threshold_direction==='below_is_bad'?'≤':'≥'} ${e.scale_value} ${esc(e.metric_unit||'')}</div>`:''}</div>
        <div class="th kill"><div class="h"><i data-lucide="octagon-x"></i>Kill when</div><div class="rule">${esc(e.kill_threshold||'-')}</div>${e.kill_value?`<div class="num">${e.threshold_direction==='below_is_bad'?'>':'<'} ${e.kill_value} ${esc(e.metric_unit||'')}</div>`:''}</div>
      </div>
      <div class="exp-foot">
        ${gaugeHTML(e,latest)}
        <div class="eyebrow">Weekly check-ins · ${esc(e.metric_unit||'')}</div>
        <div class="ci-list">${hist.length?hist.slice(0,4).map(c=>`<div class="ci"><span class="w">${esc(c.week_label)}</span><b class="num">${c.metric_value}${esc(e.metric_unit||'')}</b><span class="pill st-${c.flag==='kill'?'killed':c.flag==='scale'?'scaled':'planned'}" style="margin-left:auto">${c.flag}</span>${c.note?`<span class="dim" style="max-width:40%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(c.note)}</span>`:''}</div>`).join(''):'<div class="empty" style="padding:12px">No check-ins yet. Log this week\'s number below.</div>'}</div>
        <form class="ci-form" data-ciform="${e.id}">
          <input class="input" name="w" placeholder="Week, e.g. Wk 4" aria-label="Week label">
          <input class="input num" name="v" type="number" step="any" placeholder="Value (${esc(e.metric_unit||'')})" aria-label="Metric value">
          <input class="input" name="n" placeholder="Note (optional)" aria-label="Note">
          <button class="btn" type="submit"><i data-lucide="plus"></i>Log</button>
        </form>
      </div>
    </article>`}).join('');
  icons();
}
async function updateExpStatus(id,status){
  const e=state.experiments.find(x=>x.id===id);if(!e)return;const prev=e.status;e.status=status;renderAllState();
  const {error}=await sb.from('experiments').update({status}).eq('id',id);
  if(error){e.status=prev;renderAllState();toast('Update failed','err');return}
  toast(`Bet #${e.bet_number} marked ${status}`);logActivity('experiment',e.name,'update','status changed to '+status);
}
async function addCheckin(expId,form){
  const e=state.experiments.find(x=>x.id===expId);if(!e)return;
  const week_label=form.w.value.trim(),metric_value=parseFloat(form.v.value),note=form.n.value.trim();
  if(!week_label||isNaN(metric_value)){toast('Enter a week label and a number','err');return}
  const flag=computeFlag(e,metric_value),row={id:uid(),experiment_id:expId,week_label,metric_value,metric_label:e.primary_kpi,note,flag};
  state.checkins.unshift(row);renderAllState();
  const {error}=await sb.from('checkins').insert(row);
  if(error){state.checkins=state.checkins.filter(x=>x.id!==row.id);renderAllState();toast('Check-in save failed','err');return}
  toast(flag==='kill'?`Logged: kill threshold crossed on Bet #${e.bet_number}`:flag==='scale'?`Logged: scale threshold reached on Bet #${e.bet_number}`:'Check-in logged',flag==='kill'?'err':'ok');
  logActivity('experiment',e.name,flag==='kill'?'delete':flag==='scale'?'create':'update',`check-in ${week_label}: ${metric_value}${e.metric_unit||''} → ${flag.toUpperCase()}`);
}
function experimentPanel(e){
  openPanel(`Edit bet #${e.bet_number}`,
    `<form id="expForm" class="form-grid" novalidate>
      <div class="field full"><label for="x-name">Name</label><input class="input" id="x-name" value="${esc(e.name)}"></div>
      <div class="field full"><label for="x-hyp">Hypothesis</label><textarea class="input" id="x-hyp">${esc(e.hypothesis||'')}</textarea></div>
      <div class="field"><label for="x-owner">Owner</label><input class="input" id="x-owner" value="${esc(e.owner||'')}"></div>
      <div class="field"><label for="x-budget">Budget (₹, 0 = sponsor-funded)</label><input class="input num" id="x-budget" type="number" min="0" value="${esc(e.budget||0)}"></div>
      <div class="field"><label for="x-impact">Expected attendees</label><input class="input num" id="x-impact" type="number" min="0" value="${esc(e.impact_attendees||0)}"></div>
      <div class="field"><label for="x-status">Status</label><select class="input" id="x-status">${['planned','running','scaled','killed'].map(s=>`<option ${s===e.status?'selected':''}>${s}</option>`).join('')}</select></div>
      <div class="field full"><label for="x-kpi">Leading indicator</label><input class="input" id="x-kpi" value="${esc(e.primary_kpi||'')}"></div>
      <div class="field full"><label for="x-scale">Scale rule</label><input class="input" id="x-scale" value="${esc(e.scale_threshold||'')}"></div>
      <div class="field full"><label for="x-kill">Kill rule</label><input class="input" id="x-kill" value="${esc(e.kill_threshold||'')}"></div>
      <div class="field"><label for="x-sv">Scale value (${esc(e.metric_unit||'')})</label><input class="input num" id="x-sv" type="number" step="any" value="${e.scale_value??''}"></div>
      <div class="field"><label for="x-kv">Kill value (${esc(e.metric_unit||'')})</label><input class="input num" id="x-kv" type="number" step="any" value="${e.kill_value??''}"></div>
      <p class="full dim" style="font-size:12.5px">Changing expected attendees updates the growth bridge and stretch target on the Overview.</p>
    </form>`,
    `<button class="btn ghost" id="pCancel">Cancel</button><button class="btn primary" id="pSave">Save changes</button>`);
  $('pCancel').onclick=closePanel;
  $('pSave').onclick=async()=>{
    const f={name:$('x-name').value.trim(),hypothesis:$('x-hyp').value.trim(),owner:$('x-owner').value.trim(),budget:Number($('x-budget').value||0),impact_attendees:parseInt($('x-impact').value||0),status:$('x-status').value,primary_kpi:$('x-kpi').value.trim(),scale_threshold:$('x-scale').value.trim(),kill_threshold:$('x-kill').value.trim(),
      scale_value:$('x-sv').value===''?null:Number($('x-sv').value),kill_value:$('x-kv').value===''?null:Number($('x-kv').value)};
    if(!f.name){toast('Name is required','err');return}
    const prev={...e};Object.assign(e,f);renderAllState();closePanel();
    const {error}=await sb.from('experiments').update({...f,updated_at:new Date().toISOString()}).eq('id',e.id);
    if(error){Object.assign(e,prev);renderAllState();toast('Save failed: '+error.message,'err');return}
    toast(`Bet #${e.bet_number} updated`);logActivity('experiment',f.name,'update','details edited');
  };
}

/* ===== RENDER ALL ===== */
function renderAllState(){
  lastLocalWrite=Date.now();
  renderOverview(false);renderCampaigns();renderTasks();renderExperiments();renderBell();
  if(typeof renderAIContext==='function')renderAIContext();
}

/* ===== REALTIME ===== */
let rtTimer=null;
function setupRealtime(){
  // A snapshot read that started before a local optimistic edit is stale; discard it and re-read.
  const refresh=(tries=0)=>{clearTimeout(rtTimer);rtTimer=setTimeout(async()=>{
    const started=Date.now();
    try{const snap=await fetchSnapshot();
      if(lastLocalWrite>=started&&tries<5){refresh(tries+1);return}
      applySnapshot(snap);renderAllState()}catch(e){console.error(e)}},350)};
  ['campaigns','tasks','experiments','checkins','activity_log'].forEach(table=>sb.channel('rt:'+table).on('postgres_changes',{event:'*',schema:'public',table},()=>refresh()).subscribe());
}

/* ===== EVENTS ===== */
function bindEvents(){
  window.addEventListener('hashchange',route);
  $('collapseBtn').onclick=()=>{const c=$('app').classList.toggle('collapsed');try{localStorage.setItem('cf_side',c?'1':'0')}catch(e){}
    $('collapseBtn').querySelector('span').textContent=c?'Expand':'Collapse';setTimeout(()=>Object.values(charts).forEach(ch=>ch&&ch.resize()),260)};
  $('menuBtn').onclick=()=>$('app').classList.add('nav-open');
  document.addEventListener('click',e=>{
    if($('app').classList.contains('nav-open')&&!e.target.closest('#sidebar')&&!e.target.closest('#menuBtn'))$('app').classList.remove('nav-open');
    [['bellBtn','bellPop'],['profileBtn','profilePop']].forEach(([b,p])=>{if(!e.target.closest('#'+b)&&!e.target.closest('#'+p)){$(p).classList.remove('open');$(b).setAttribute('aria-expanded','false')}});
  });
  $('bellBtn').onclick=()=>{const o=$('bellPop').classList.toggle('open');$('bellBtn').setAttribute('aria-expanded',o);if(o){bellSeen=state.activity.length;setTimeout(renderBell,1500)}};
  $('profileBtn').onclick=()=>{const o=$('profilePop').classList.toggle('open');$('profileBtn').setAttribute('aria-expanded',o)};
  const refresh=async()=>{try{await fetchAll();renderAllState();toast('Data refreshed')}catch(e){toast('Refresh failed','err')}};
  $('refreshBtn').onclick=refresh;$('popRefresh').onclick=()=>{$('profilePop').classList.remove('open');refresh()};
  $('popAnalyst').onclick=()=>{$('profilePop').classList.remove('open');location.hash='analyst'};
  document.addEventListener('keydown',e=>{if(e.key==='Escape'){if($('confirmModal').classList.contains('open'))$('confirmNo').click();else if($('panel').classList.contains('open'))closePanel();
    ['bellPop','profilePop'].forEach(p=>$(p).classList.remove('open'));$('app').classList.remove('nav-open')}});
  $('panelClose').onclick=closePanel;$('scrim').onclick=()=>{if(!$('confirmModal').classList.contains('open'))closePanel()};

  document.querySelectorAll('[data-kpimode]').forEach(b=>b.onclick=()=>{ui.kpiMode=b.dataset.kpimode;document.querySelectorAll('[data-kpimode]').forEach(x=>{x.classList.toggle('on',x===b);x.setAttribute('aria-selected',x===b)});renderKPIs(true)});
  document.querySelectorAll('[data-chmetric]').forEach(b=>b.onclick=()=>{ui.chMetric=b.dataset.chmetric;document.querySelectorAll('[data-chmetric]').forEach(x=>x.classList.toggle('on',x===b));renderChannelChart()});
  document.querySelectorAll('[data-cfilter]').forEach(b=>b.onclick=()=>{ui.cFilter=b.dataset.cfilter;document.querySelectorAll('[data-cfilter]').forEach(x=>x.classList.toggle('on',x===b));renderCampaigns()});
  document.querySelectorAll('[data-efilter]').forEach(b=>b.onclick=()=>{ui.eFilter=b.dataset.efilter;document.querySelectorAll('[data-efilter]').forEach(x=>x.classList.toggle('on',x===b));renderExperiments()});

  $('newCampaignBtn').onclick=()=>campaignPanel(null);
  $('campTable').addEventListener('click',e=>{
    const del=e.target.closest('[data-cdel]');if(del){e.stopPropagation();deleteCampaign(del.dataset.cdel);return}
    if(e.target.closest('select'))return;
    const tr=e.target.closest('tr[data-cid]');if(tr)campaignPanel(state.campaigns.find(c=>c.id===tr.dataset.cid));
  });
  $('campTable').addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.matches('tr[data-cid]'))campaignPanel(state.campaigns.find(c=>c.id===e.target.dataset.cid))});
  $('campTable').addEventListener('change',e=>{const s=e.target.closest('[data-cstatus]');if(s)updateCampaignStatus(s.dataset.cstatus,s.value).then(ok=>ok&&toast('Status updated'))});

  $('newTaskBtn').onclick=()=>taskPanel(null);
  document.querySelectorAll('[data-add]').forEach(b=>b.onclick=()=>taskPanel(null,b.dataset.add));
  ['taskSearch','taskPrio','taskOwner'].forEach(id=>$(id).addEventListener('input',renderTasks));
  const board=$('board');
  board.addEventListener('click',e=>{if(e.target.closest('select'))return;const c=e.target.closest('.task');if(c)taskPanel(state.tasks.find(t=>t.id===c.dataset.tid))});
  board.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.classList.contains('task'))taskPanel(state.tasks.find(t=>t.id===e.target.dataset.tid))});
  board.addEventListener('change',e=>{const s=e.target.closest('[data-tstatus]');if(s)updateTaskStatus(s.dataset.tstatus,s.value)});
  board.addEventListener('dragstart',e=>{const c=e.target.closest('.task');if(!c)return;e.dataTransfer.setData('text/plain',c.dataset.tid);e.dataTransfer.effectAllowed='move';c.classList.add('dragging')});
  board.addEventListener('dragend',e=>{const c=e.target.closest('.task');if(c)c.classList.remove('dragging');document.querySelectorAll('.col').forEach(x=>x.classList.remove('drag-over'))});
  document.querySelectorAll('.col').forEach(col=>{
    col.addEventListener('dragover',e=>{e.preventDefault();col.classList.add('drag-over')});
    col.addEventListener('dragleave',e=>{if(!col.contains(e.relatedTarget))col.classList.remove('drag-over')});
    col.addEventListener('drop',e=>{e.preventDefault();col.classList.remove('drag-over');const id=e.dataTransfer.getData('text/plain');if(id)updateTaskStatus(id,col.dataset.status)});
  });

  $('expList').addEventListener('change',e=>{const s=e.target.closest('[data-estatus]');if(s)updateExpStatus(s.dataset.estatus,s.value)});
  $('expList').addEventListener('click',e=>{const b=e.target.closest('[data-eedit]');if(b)experimentPanel(state.experiments.find(x=>x.id===b.dataset.eedit))});
  $('expList').addEventListener('submit',e=>{const f=e.target.closest('[data-ciform]');if(f){e.preventDefault();addCheckin(f.dataset.ciform,f)}});
  let rs;window.addEventListener('resize',()=>{clearTimeout(rs);rs=setTimeout(()=>Object.values(charts).forEach(ch=>ch&&ch.resize()),150)});
}

/* ===== INIT ===== */
let _rt=false;
async function connectAndLoad(){
  setConn(false,'Connecting…');
  try{
    await fetchAll();renderAllState();renderKPIs(!ui.kpiAnimated);ui.kpiAnimated=true;
    setConn(true,'Supabase · Live');
    if(!_rt){setupRealtime();_rt=true}
  }catch(err){console.error(err);setConn(false,'Offline · retrying');toast('Could not reach the database. Retrying…','err');setTimeout(connectAndLoad,4000)}
}
function init(){
  try{if(localStorage.getItem('cf_side')==='1'&&innerWidth>900){$('app').classList.add('collapsed');$('collapseBtn').querySelector('span').textContent='Expand'}}catch(e){}
  const h=new Date().getHours();$('greet').textContent=(h<12?'Good morning':h<17?'Good afternoon':'Good evening')+', Growth Team';
  chartDefaults();bindEvents();route();
  renderFunnel();renderTargets();renderChannelTable();renderChannelChart();renderInsights();renderKPIs(false);
  renderActivity();renderCampaigns();renderTasks();renderExperiments();icons();
  connectAndLoad();
}
document.addEventListener('DOMContentLoaded',init);
