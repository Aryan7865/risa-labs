/* AI Growth Analyst: chat UI, action proposals, persisted history, live context panel.
   The intent engine (matchIntent) lives in ai-engine.js and calls renderConfirm() to stage actions. */

const SUGGESTED=[
  'Why is Paid Social underperforming?',
  'Which campaign should receive more budget?',
  'Reduce Paid Social budget by 30%',
  'Any alerts I should know about?',
  'Will we achieve the stretch target?',
  'Status of bet 2',
  'Show me the 2027 stretch target bridge'
];
let stagedProposal=null;
const proposals={};

/* Only <strong>, <em>, <br> survive; everything else is escaped. Stored messages are untrusted. */
function safeRich(html){
  return esc(String(html).replace(/\n/g,'<br>'))
    .replace(/&amp;(lt|gt|amp|quot|#39);/g,'&$1;')            // keep entities the engine already escaped (renders as text)
    .replace(/&lt;(\/?)(strong|em)&gt;/g,'<$1$2>').replace(/&lt;br\s*\/?&gt;/g,'<br>');
}

/* Called by the engine to stage a change. Nothing is applied here. */
function renderConfirm(p){stagedProposal=p}

function proposalHTML(id,p){
  let cur,next,delta,extra='',title;
  if(p.type==='budget'){
    const c=state.campaigns.find(x=>x.id===p.campaignId);const now=c?Number(c.budget_2027):0;
    const d=p.newBudget-now,pct=now?d/now*100:0,newTotal=campaignTotal()-now+p.newBudget;
    title=`Change ${esc(p.campaignName)} budget`;cur=fmtCurrency(now);next=fmtCurrency(p.newBudget);
    delta=`<span class="${d<0?'warn':'good'}">${d<0?'−':'+'}${fmtCurrency(Math.abs(d))} (${d<0?'':'+'}${pct.toFixed(0)}%)</span>`;
    extra=`Plan total ${fmtCurrency(campaignTotal())} → <b>${fmtCurrency(newTotal)}</b> · envelope ${fmtCurrency(PLAN.envelope)}`;
  }else if(p.type==='status'){
    const c=state.campaigns.find(x=>x.id===p.campaignId);
    title=`Change ${esc(p.campaignName)} status`;cur=esc(c?c.status:'-');next=esc(p.newStatus);delta='<span class="warn">status</span>';
    extra=`Budget stays at ${c?fmtCurrency(c.budget_2027):'-'}; only the status changes.`;
  }else{
    title='Create a task';cur='-';next='To do';delta='<span class="good">+1 task</span>';
    extra=`"${esc(p.desc)}" · owner ${esc(p.owner||'Unassigned')} · medium priority`;
  }
  return `<div class="proposal" id="${id}"><div class="ph"><i data-lucide="git-pull-request-arrow"></i>Proposed change · not applied yet</div>
    <div style="font-weight:600;margin-top:6px">${title}</div>
    <div class="diff"><div class="box"><div class="l">Current</div><div class="v">${cur}</div></div><i data-lucide="arrow-right" class="arrow dim"></i><div class="box"><div class="l">Proposed</div><div class="v lime">${next}</div></div><div class="delta">${delta}</div></div>
    <div class="dim" style="font-size:12.5px;margin-bottom:12px">${extra}</div>
    <div class="acts"><button class="btn primary sm" data-pconfirm="${id}"><i data-lucide="check"></i>Confirm</button><button class="btn ghost sm" data-pcancel="${id}">Cancel</button></div></div>`;
}

function sourceFor(q,resp){
  if(/^(I can't answer|That's outside)/.test(resp))return {ic:'shield-alert',t:'Out of scope for the Attendee dataset'};
  if(/budget|campaign|task|bet|alert|experiment|check.?in|status/i.test(q))return {ic:'database',t:'Live workspace data (Supabase) + 2025 dataset'};
  return {ic:'file-check-2',t:'Reconciled 2025 Attendee Dataset'};
}

function scrollChat(){const l=$('chatLog');l.scrollTop=l.scrollHeight}
function emptyState(){
  $('chatLog').innerHTML=`<div class="ai-empty" id="aiEmpty"><img src="assets/ai-orb.webp" alt="" aria-hidden="true"><h3>Ask about your growth plan</h3><p>Diagnose channels, compare costs, check bets against their thresholds, or ask for a change. Every number comes from the reconciled dataset or the live workspace, and nothing changes until you confirm.</p></div>`;
}
function addMsg(role,html,{src=null,proposal=null,persist=true}={}){
  const e=$('aiEmpty');if(e)e.remove();
  const m=document.createElement('div');m.className='msg '+role;
  m.innerHTML=`<div class="av">${role==='bot'?'AI':'GT'}</div><div class="bubble">${role==='user'?esc(html):safeRich(html)}${proposal||''}${src?`<div class="src-tag"><i data-lucide="${src.ic}"></i>${src.t}</div>`:''}</div>`;
  $('chatLog').appendChild(m);icons();scrollChat();
  if(persist)sb.from('chat_log').insert({role,message:String(html).slice(0,4000)}).then(({error})=>{if(error)console.warn('chat_log',error.message)});
  return m;
}
function typing(){const e=$('aiEmpty');if(e)e.remove();const m=document.createElement('div');m.className='msg bot';m.innerHTML='<div class="av">AI</div><div class="bubble"><span class="typing"><i></i><i></i><i></i></span></div>';$('chatLog').appendChild(m);scrollChat();return m}

function sendChat(text){
  const q=(text??$('chatInput').value).trim();if(!q)return;
  $('chatInput').value='';addMsg('user',q);
  stagedProposal=null;
  let resp;try{resp=matchIntent(q)}catch(err){console.error(err);resp="Something went wrong reading the data for that question. Try rephrasing it."}
  const p=stagedProposal;stagedProposal=null;
  const t=typing();
  setTimeout(()=>{t.remove();
    let card=null;if(p){const id='p'+uid();proposals[id]=p;card=proposalHTML(id,p)}
    addMsg('bot',resp,{src:sourceFor(q,resp),proposal:card});
    renderAIContext();
  },REDUCED?0:380+Math.random()*320);
}

async function resolveProposal(id,ok){
  const p=proposals[id],el=document.getElementById(id);if(!p||!el)return;
  el.querySelectorAll('button').forEach(b=>b.disabled=true);
  if(!ok){delete proposals[id];el.classList.add('done');el.querySelector('.acts').innerHTML='<span class="dim" style="font-size:12.5px">Cancelled · nothing was changed</span>';addMsg('bot','Cancelled. Nothing was changed.');return}
  let done=false,msg='';
  if(p.type==='budget'){const c=state.campaigns.find(x=>x.id===p.campaignId);const before=c?c.budget_2027:0;done=await setCampaignBudget(p.campaignId,p.newBudget);
    msg=`Done. <strong>${esc(p.campaignName)}</strong> budget moved from <strong>${fmtCurrency(before)}</strong> to <strong>${fmtCurrency(p.newBudget)}</strong>. The plan total is now <strong>${fmtCurrency(campaignTotal())}</strong>, and the Overview and Campaigns charts have updated.`}
  else if(p.type==='status'){done=await updateCampaignStatus(p.campaignId,p.newStatus,true);msg=`Done. <strong>${esc(p.campaignName)}</strong> is now <strong>${esc(p.newStatus)}</strong>.`}
  else if(p.type==='task'){done=await createTaskDirect(p.desc,p.owner);msg=`Done. Task created in To do: <strong>${esc(p.desc)}</strong>.`}
  delete proposals[id];el.classList.add('done');
  el.querySelector('.acts').innerHTML=done?'<span class="good" style="font-size:12.5px;display:flex;gap:6px;align-items:center"><i data-lucide="check-circle-2"></i>Applied to the workspace</span>':'<span class="bad" style="font-size:12.5px">Could not apply. Check the connection and try again.</span>';
  icons();if(done){toast('Change applied');addMsg('bot',msg,{src:{ic:'database',t:'Written to the live workspace'}})}
}

function renderAIContext(){
  if(!$('ctxKpi'))return;
  const t=BASELINE.totals;
  $('ctxKpi').innerHTML=[['Verified attendees 2025',fmt(t.verifiedAttendees)],['True show-up',t.showUpRate+'%'],['Blended CAC',fmtCurrency(t.blendedCAC)],['2027 stretch',approx(stretchTotal())]]
    .map(r=>`<div class="ctx-row"><span>${r[0]}</span><b class="num">${r[1]}</b></div>`).join('');
  $('ctxChannels').innerHTML=BASELINE.channels.filter(c=>c.cac!=null).sort((a,b)=>b.showUp-a.showUp).map(c=>{const paid=PAID_CHANNELS.includes(c.name);
    return `<div class="ctx-row"><span>${esc(c.name)}</span><span class="num"><b class="${paid?'warn':'good'}">${c.showUp}%</b> <span class="dim">· ${fmtCurrency(c.cac)}</span></span></div>`}).join('');
  const running=state.campaigns.filter(c=>c.status==='running');
  $('ctxCampaigns').innerHTML=state.loaded?(running.length?running.map(c=>`<div class="ctx-row"><span>${esc(c.name)}</span><b class="num">${fmtCurrency(c.budget_2027)}</b></div>`).join('')+`<div class="ctx-row"><span>Plan total</span><b class="num lime">${fmtCurrency(campaignTotal())}</b></div>`:'<div class="dim" style="font-size:13px">No running campaigns.</div>'):'<div class="sk" style="height:90px"></div>';
  const f=flaggedExperiments();
  $('ctxAlerts').innerHTML=!state.loaded?'<div class="sk" style="height:40px"></div>':f.length?f.map(({e,ci})=>`<div class="ctx-row"><span>Bet #${e.bet_number} ${esc(e.name)}</span><span class="chip ${ci.flag==='kill'?'bad':'teal'}">${ci.flag.toUpperCase()}</span></div>`).join('')
    :`<div class="dim" style="font-size:13px;display:flex;gap:8px"><i data-lucide="check-circle-2" class="good"></i>${state.checkins.length?'No bet has crossed a threshold.':'No check-ins logged yet.'}</div>`;
  icons();
}

async function loadHistory(){
  const {data,error}=await sb.from('chat_log').select('role,message,created_at').order('created_at',{ascending:false}).limit(30);
  if(error||!data||!data.length)return;
  data.reverse().forEach(r=>addMsg(r.role==='user'?'user':'bot',r.message,{persist:false}));
  const sep=document.createElement('div');sep.className='dim';sep.style.cssText='text-align:center;font-size:11.5px;margin:4px 0';sep.textContent='Earlier conversation · new messages below';$('chatLog').appendChild(sep);scrollChat();
}

document.addEventListener('DOMContentLoaded',()=>{
  emptyState();
  $('suggest').innerHTML=SUGGESTED.map(q=>`<button type="button">${esc(q)}</button>`).join('');
  $('suggest').addEventListener('click',e=>{const b=e.target.closest('button');if(b)sendChat(b.textContent)});
  $('composer').addEventListener('submit',e=>{e.preventDefault();sendChat()});
  $('chatLog').addEventListener('click',e=>{const c=e.target.closest('[data-pconfirm]');if(c)resolveProposal(c.dataset.pconfirm,true);const x=e.target.closest('[data-pcancel]');if(x)resolveProposal(x.dataset.pcancel,false)});
  $('clearChat').onclick=()=>{emptyState();toast('Conversation cleared from this screen')};
  renderAIContext();loadHistory();
});
