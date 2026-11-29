/* AI Growth Analyst intent engine: grounded in BASELINE + live state. Moved verbatim from v1. */
function matchIntent(q){
  const low=q.toLowerCase().replace(/[?!.,]/g,'');

  /* Out of scope - check FIRST */
  if(/(sponsor(ship)?.*cash|sponsor(ship)?.*revenue|sponsor(ship)?.*money|total.*sponsor|how much.*sponsor)/i.test(low))
    return `I can't answer that from this dataset. The CampusFest Growth Center is built on the <strong>Attendee Dataset</strong> (Challenge A) - it has no sponsorship revenue data. That would require the Sponsor Dataset (Challenge B).`;

  if(/(revenue|profit|ticket.*price|ticket.*sales|merchandise|merch.*sales)/i.test(low))
    return `That's outside the scope of this product. I only have access to the Attendee Growth dataset, which covers marketing funnel, registrations, and check-ins - not revenue, ticket pricing, or merchandise data.`;

  /* ACTION INTENTS - check before informational to avoid broad patterns swallowing them */

  /* Create task action */
  if(/(create|add|make|new)\s+(a\s+)?task/i.test(low)){
    const descMatch=low.match(/task\s*[:\-]?\s*["']?(.+?)["']?\s*$/);
    const desc=descMatch?descMatch[1].trim():'New task from AI analyst';
    renderConfirm({type:'task',desc:desc.charAt(0).toUpperCase()+desc.slice(1),owner:'Unassigned',description:`<strong>Create task:</strong> "${esc(desc)}" - assigned to Unassigned, status: todo`});
    return `I've staged a task creation. Review the change below, then confirm or cancel.`;
  }

  /* Resolve a campaign mention, falling back to last-discussed context for pronouns ("it", "that campaign") */
  function resolveCampaign(text){
    const campMatch=text.match(/(campus ambassador|paid social|creator partner|college partnership|student referral|organic search|community group)/i);
    if(campMatch){
      const c=state.campaigns.find(x=>x.name.toLowerCase().includes(campMatch[1].toLowerCase()));
      if(c){lastContext.campaignId=c.id;return c}
    }
    if(/\b(its?|that campaign|that channel|same one|this campaign)\b/i.test(text) && lastContext.campaignId){
      return state.campaigns.find(x=>x.id===lastContext.campaignId)||null;
    }
    return null;
  }

  /* Reduce budget action */
  if(/(reduce|cut|lower|decrease)\s.*budget/i.test(low)){
    const c=resolveCampaign(low);
    const pctMatch=low.match(/(\d+)\s*%/);
    if(c){
      const reduction=pctMatch?parseInt(pctMatch[1])/100:0.3;
      const newBudget=Math.round(Number(c.budget_2027)*(1-reduction));
      renderConfirm({type:'budget',campaignId:c.id,campaignName:c.name,newBudget,
        description:`<strong>Budget change:</strong> ${esc(c.name)} from ${fmtCurrency(c.budget_2027)} → ${fmtCurrency(newBudget)} (${Math.round(reduction*100)}% reduction)`});
      return `I've staged a budget reduction for <strong>${esc(c.name)}</strong>. Review the change below, then confirm or cancel.`;
    }
    return `Please specify which campaign's budget to reduce. Available: ${state.campaigns.map(c=>c.name).join(', ')}.`;
  }

  /* Increase budget action */
  if(/(increase|raise|boost|scale up)\s.*budget/i.test(low)){
    const c=resolveCampaign(low);
    const pctMatch=low.match(/(\d+)\s*%/);
    if(c){
      const increase=pctMatch?parseInt(pctMatch[1])/100:0.2;
      const newBudget=Math.round(Number(c.budget_2027)*(1+increase));
      renderConfirm({type:'budget',campaignId:c.id,campaignName:c.name,newBudget,
        description:`<strong>Budget change:</strong> ${esc(c.name)} from ${fmtCurrency(c.budget_2027)} → ${fmtCurrency(newBudget)} (${Math.round(increase*100)}% increase)`});
      return `I've staged a budget increase for <strong>${esc(c.name)}</strong>. Review the change below, then confirm or cancel.`;
    }
    return `Please specify which campaign's budget to increase. Available: ${state.campaigns.map(c=>c.name).join(', ')}.`;
  }

  /* Pause campaign */
  if(/(pause|stop|halt)\s.*(campaign)/i.test(low)){
    const c=resolveCampaign(low);
    if(c){
      renderConfirm({type:'status',campaignId:c.id,campaignName:c.name,newStatus:'paused',
        description:`<strong>Status change:</strong> ${esc(c.name)} → paused`});
      return `I've staged pausing <strong>${esc(c.name)}</strong>. Review the change below, then confirm or cancel.`;
    }
    return `Which campaign should I pause? Available: ${state.campaigns.map(c=>c.name).join(', ')}.`;
  }

  /* Proactive alerts - anything flagged from logged check-ins */
  if(/(alert|flag|anything.*wrong|needs?.*attention|what.*issue|any.*problem|what.*broken|status check|health check)/i.test(low)){
    const flagged=state.experiments.map(e=>({e,ci:latestCheckin(e.id)})).filter(x=>x.ci&&(x.ci.flag==='kill'||x.ci.flag==='scale'));
    if(!flagged.length){
      const anyCheckins=state.checkins.length>0;
      return anyCheckins
        ? `No experiments are currently past a scale or kill threshold based on logged check-ins. Everything is tracking within its normal band.`
        : `No check-ins have been logged yet, so I have nothing to flag. Log weekly numbers on the Experiments tab (e.g. cost/registration for Bet #2) and I'll proactively flag kill/scale threshold breaches here.`;
    }
    let resp=`<strong>${flagged.length} experiment(s) need attention:</strong>\n\n`;
    flagged.forEach(({e,ci})=>{
      const isKill=ci.flag==='kill';
      resp+=`${isKill?'⚠️':'🚀'} <strong>Bet #${e.bet_number}: ${esc(e.name)}</strong> - ${isKill?'KILL':'SCALE'} threshold crossed (latest: ${ci.metric_value}${esc(e.metric_unit||'')} on "${esc(ci.week_label)}")\n${isKill?'Kill action: '+esc(e.kill_threshold||''):'Scale action: '+esc(e.scale_threshold||'')}\n\n`;
    });
    return resp;
  }

  /* Check-in / status of a specific bet */
  if(/(check.?in|progress|status).*\b(bet|experiment)\b|\bbet\s*#?\s*\d/i.test(low)){
    const betMatch=low.match(/bet\s*#?\s*(\d)/i);
    let e=betMatch?state.experiments.find(x=>String(x.bet_number)===betMatch[1]):null;
    if(!e && lastContext.experimentId) e=state.experiments.find(x=>x.id===lastContext.experimentId);
    if(e){
      lastContext.experimentId=e.id;
      const history=state.checkins.filter(c=>c.experiment_id===e.id).slice(0,5);
      if(!history.length) return `<strong>Bet #${e.bet_number}: ${esc(e.name)}</strong> has no check-ins logged yet. Status is currently <strong>${e.status}</strong>. Scale threshold: ${esc(e.scale_threshold||'n/a')}. Kill threshold: ${esc(e.kill_threshold||'n/a')}.`;
      let resp=`<strong>Bet #${e.bet_number}: ${esc(e.name)}</strong> - status: ${e.status}\n\n`;
      history.forEach(c=>{resp+=`• ${esc(c.week_label)}: <strong>${c.metric_value}${esc(e.metric_unit||'')}</strong> - flagged <strong>${c.flag.toUpperCase()}</strong>${c.note?' ('+esc(c.note)+')':''}\n`});
      return resp;
    }
    return `Which bet? Try "status of bet 2" or just the bet number (1-5).`;
  }

  /* Will we achieve / hit the 2027 stretch target */
  if(/achiev\w*|\bwill we\b|\bcan we (hit|make|reach)|\bis (it|this) (possible|achievable|realistic)\b|\bwill (it|we) happen\b|\bgonna (hit|make)\b/i.test(low))
    return `Realistically: the base case (~2,070, flat replay) is near-certain since it is just the 2025 actual repeated. The stretch target (~4,500) is achievable but not guaranteed, and here is the honest breakdown:\n\n<strong>High confidence (backed by 2025 channel data):</strong>\n• Bet #2 Acquisition reallocation: +1,381 (biggest lever, directly sourced from reconciled CAC/show-up data)\n• Bet #1 Retention fix: +200 (small, well-bounded improvement)\n\n<strong>Medium confidence (reasoned but unproven):</strong>\n• Bet #4 Referral leaderboard: +150\n• Bet #5 Travel subsidy: +200 (depends entirely on locking a sponsor by week 8)\n\n<strong>Lower confidence (zero historical data, treated as an experiment):</strong>\n• Bet #3 Competitions: +500 (benchmarked against COEP MindSpark, scaled down, but could land anywhere from 0 to 800)\n\nSo about 1,581 of the 2,430 incremental attendees (65%) are grounded in real 2025 numbers. The remaining 35% depends on execution, mostly whether sponsors and partner colleges commit on time. That is exactly why every bet has a kill threshold and fallback, so if Bet #3 or #5 underperforms, we still land well above the 2025 baseline instead of missing the whole plan.`;

  /* Bridge / stretch target */
  if(/(bridge|stretch|how.*get.*4|breakdown.*target|2027.*target|build.*to.*4)/i.test(low))
    return `<strong>2027 Stretch Target Bridge: 2,070 → ~4,500</strong>\n\n• Baseline (2025 actual): <strong>2,070</strong>\n• + Acquisition reallocation (Bet #2): <strong>+1,381</strong> → 3,451\n• + Retention improvement (Bet #1): <strong>+200</strong> → 3,651\n• + Inter-college competitions (Bet #3): <strong>+500</strong> → 4,151\n• + Referral/leaderboard (Bet #4): <strong>+150</strong> → 4,301\n• + Outstation travel subsidy (Bet #5): <strong>+200</strong> → <strong>4,501 ≈ 4,500</strong>\n\nEach bet claims a distinct, non-overlapping slice. Acquisition (Bet #2) and retention (Bet #1) are modeled as independent stages - no stacked multipliers.`;

  /* Worst show-up */
  if(/\b(worst|lowest|poorest|bad)\b.*(show.?up|attendance|conversion|retention)/i.test(low))
    return `<strong>Paid Social</strong> (58.6%) and <strong>Creator Partners</strong> (60.3%) have the worst show-up rates - both well below the 76.6% blended average.\n\nThese two channels account for 870 of 2,540 confirmed registrants but deliver only 515 actual attendees. This is exactly why Bet #1 targets the "bad channels" bucket with a 59.2% → 75% show-up improvement goal, and why Bet #2 reallocates most of their budget to proven channels.`;

  /* Best show-up */
  if(/(best|highest|top).*(show.?up|attendance|conversion|retention)/i.test(low))
    return `<strong>College Partnerships</strong> leads with a <strong>91.7%</strong> show-up rate (385 of 420 confirmed), followed by <strong>Community Groups</strong> at 89.2% and <strong>Student Referrals</strong> at 85.9%.\n\nThese three "good channels" share a pattern: direct, relationship-based outreach where the registrant has a personal connection to the event. This is why Bet #2 concentrates the 2027 budget here.`;

  /* Cheapest channel */
  if(/(cheap|lowest.*cac|lowest.*cost|best.*cac|most.*efficient|least.*expensive)/i.test(low))
    return `<strong>Organic Search</strong> is the cheapest at <strong>₹65 per attendee</strong>, followed by <strong>Student Referrals</strong> at ₹69.\n\nFor context, the blended CAC across all channels is ₹141. The most expensive are Creator Partners (₹337) and Paid Social (₹274) - both 3-4x more expensive than organic channels, which is why the 2027 reallocation plan shifts budget away from them.`;

  /* Target / pace */
  if(/\b(target|pace|attainment|goal)\b|on track|on.?pace/i.test(low))
    return `Mixed results against the two target versions:\n\n• <strong>Original Plan</strong> (Jan, goal: 1,800): <strong>+15.0%</strong> over target - we hit 2,070 ✓\n• <strong>Revised Plan</strong> (Mar, goal: 2,200): <strong>−5.9%</strong> under target - fell short by 130 ✗\n\nThe honest framing: 2,070 actual attendees on 91.3% of the revised budget. We beat the initial, more conservative goal but missed the scaled-up ambition. The 2027 base case uses 2,070 (the actual), not 2,200 (the unmet target).`;

  /* Gap / no-shows */
  if(/(gap|no.?show|drop.?off|registr.*attend|why.*not.*show|leakage|churn)/i.test(low))
    return `<strong>595 confirmed registrants never showed up</strong> - a 23.4% no-show rate (true show-up: 76.6%).\n\nThe gap is <em>not</em> uniform across channels:\n• <strong>Good channels</strong> (College Partnerships, Referrals, Community, Ambassadors, Organic): 85.6% show-up - relatively tight\n• <strong>Bad channels</strong> (Paid Social, Creator Partners): 59.2% show-up - massive leakage\n\nSeparately, 145 people checked in with <em>no registration at all</em> (walk-ins). Of those, 125 are genuine external attendees and 20 are staff/test records (excluded from the KPI). The clean total is <strong>2,070 verified attendees</strong>.`;

  /* How many campaigns */
  if(/(how many|count|number of).*(campaign)/i.test(low)){
    const n=state.campaigns.length;
    const names=state.campaigns.map(c=>c.name).join(', ');
    return `There are currently <strong>${n} campaigns</strong> in the 2027 plan: ${names}.\n\nTotal budget: <strong>${fmtCurrency(state.campaigns.reduce((a,c)=>a+Number(c.budget_2027||0),0))}</strong>. ${state.campaigns.filter(c=>c.status==='running').length} are running, ${state.campaigns.filter(c=>c.status==='paused').length} paused.`;
  }

  /* Campaign list / status */
  if(/(list|show|all).*(campaign)/i.test(low)||/(campaign).*(status|list|overview)/i.test(low)){
    let resp='<strong>2027 Campaign Overview:</strong>\n\n';
    state.campaigns.forEach(c=>{resp+=`• <strong>${esc(c.name)}</strong> - ${c.status} - ${fmtCurrency(c.budget_2027)} - Owner: ${esc(c.owner||'Unassigned')}\n`});
    resp+=`\nTotal budget: <strong>${fmtCurrency(state.campaigns.reduce((a,c)=>a+Number(c.budget_2027||0),0))}</strong>`;
    return resp;
  }

  /* Paid Social specific */
  if(/(paid social|what.*do.*about.*paid)/i.test(low)){
    const ps=state.campaigns.find(c=>c.name.toLowerCase().includes('paid social'));
    if(ps)lastContext.campaignId=ps.id;
    return `<strong>Paid Social</strong> is our worst-performing channel on both metrics:\n• Show-up rate: <strong>58.6%</strong> (vs 76.6% average)\n• CAC: <strong>₹274/attendee</strong> (vs ₹141 blended)\n\nIn the 2027 plan, we've already cut its budget from ₹93,000 (2025) to <strong>${ps?fmtCurrency(ps.budget_2027):'₹25,000'}</strong> - a ~73% reduction. It's currently <strong>${ps?ps.status:'paused'}</strong>.\n\nWe haven't killed it entirely because we can't rule out assisted/brand-awareness conversions from the available data. The recommendation: keep it at this minimal level and monitor cost-per-registration weekly (Bet #2's threshold: kill if it exceeds ₹130/reg for 2 weeks).`;
  }

  /* Experiments / bets */
  if(/\b(experiment|bet|bets|growth.?bet|hypothesis)\b/i.test(low)){
    let resp='<strong>5 Growth Experiments:</strong>\n\n';
    state.experiments.forEach(e=>{resp+=`<strong>Bet #${e.bet_number}: ${esc(e.name)}</strong> [${e.status}]\n${esc(e.hypothesis)}\nKPI: ${esc(e.primary_kpi)} | Kill: ${esc(e.kill_threshold)}\n\n`});
    return resp;
  }

  /* Tasks */
  if(/(task|to.?do|what.*need.*do|action.*item)/i.test(low)){
    const todo=state.tasks.filter(t=>t.status==='todo').length;
    const doing=state.tasks.filter(t=>t.status==='doing').length;
    const done=state.tasks.filter(t=>t.status==='done').length;
    let resp=`<strong>Task Board:</strong> ${todo} to-do, ${doing} in progress, ${done} done.\n\n`;
    state.tasks.forEach(t=>{resp+=`• [${t.status}] <strong>${esc(t.title)}</strong> - ${esc(t.owner||'Unassigned')}\n`});
    return resp;
  }

  /* Funnel */
  if(/(funnel|conversion|impression|click|ctr|top.?of.?funnel)/i.test(low))
    return `<strong>2025 Acquisition Funnel:</strong>\n\n• Impressions: <strong>1,032,918</strong>\n• Clicks: <strong>32,188</strong> (CTR 3.1%)\n• Landing Sessions: <strong>24,736</strong>\n• Registration Starts: <strong>5,574</strong>\n• Completed Registrations: <strong>2,840</strong>\n• Confirmed: <strong>2,540</strong> (183 cancelled, 88 waitlisted, 29 interested)\n• Verified Attendees: <strong>2,070</strong> (1,945 from confirmed + 125 clean walk-ins)\n\nBiggest drop-off: Impressions→Clicks (96.9% drop) - typical for awareness campaigns. The more actionable gap is Confirmed→Attended: 595 no-shows (23.4%), targeted by Bet #1.`;

  /* CAC / spend */
  if(/(cac|cost.*acqui|spend|budget.*2025|how much.*spend|marketing.*spend)/i.test(low))
    return `<strong>2025 Marketing Spend & CAC:</strong>\n\nTotal spend: <strong>₹2,74,000</strong> (91.3% of the ₹3,00,000 revised budget)\nBlended CAC per attributed attendee: <strong>₹141</strong> (₹274K / 1,945 registered attendees)\n\n<strong>By channel:</strong>\n• Organic Search: ₹65 (cheapest)\n• Student Referrals: ₹69\n• College Partnerships: ₹81\n• Community Groups: ₹97\n• Campus Ambassadors: ₹108\n• Paid Social: ₹274\n• Creator Partners: ₹337 (most expensive)\n\nThe walk-in segment (125 attendees) has <strong>CAC unavailable</strong> - no attribution, not ₹0.`;

  /* Walk-ins */
  if(/(walk.?in|unattributed|direct|no.*registration)/i.test(low))
    return `<strong>145 unique people</strong> checked in with no registration record at all. After verification against People.person_type:\n\n• <strong>125 external</strong> (genuine walk-ins) - included in the clean KPI\n• <strong>10 staff</strong> + <strong>10 test</strong> - excluded from growth metrics\n\nClean total: 1,945 registered attendees + 125 walk-ins = <strong>2,070 verified attendees</strong>.\n\n"No campaign attribution" ≠ zero acquisition cost. Some may have come via word-of-mouth from paid channels. The honest label is <strong>CAC unavailable</strong>.`;

  /* Recommendation */
  if(/(recommend|suggest|what should|which.*should|where.*focus|priorit|advice)/i.test(low))
    return `Based on the 2025 data, my top recommendations:\n\n<strong>1. Double down on proven channels</strong> - College Partnerships (91.7% show-up, ₹81 CAC) and Student Referrals (85.9%, ₹69) deliver 3-4x better ROI than Paid Social/Creator Partners.\n\n<strong>2. Fix the no-show problem first</strong> - 595 confirmed registrants never showed up. Bet #1 (FCFS passes + reconfirmation) is low-cost (₹20K) and directly targets the leakiest part of the funnel.\n\n<strong>3. Test competitions small before committing</strong> - Bet #3 is the highest-upside bet (+500) but has zero historical data. Start with 2-3 partner colleges, don't commit the full ₹80K prize pool until sign-ups validate demand.\n\n<strong>4. Keep Paid Social on life support</strong> - Don't kill it (can't rule out assisted conversions), but keep it minimal at ~₹25K and monitor weekly.`;

  /* Capacity */
  if(/(capacity|venue|how many.*can.*hold|maximum|ceiling)/i.test(low))
    return `The dataset has no venue-capacity field - this is an <strong>assumption</strong>, not a sourced fact.\n\nWe assume a cumulative 2-day unique-attendance cap of <strong>~6,000</strong> (distinct from simultaneous venue occupancy, which we don't model). Our stretch target of ~4,500 sits comfortably under this. The assumption is sized conservatively vs COEP's real benchmark range, since Sahyadri Heights University is a smaller fictional institution.`;

  /* Greeting */
  if(/\b(hello+|hi+|hey+|hiya|yo)\b|what can you|\bhelp\b|what do you/i.test(low))
    return `I'm your AI Growth Analyst for CampusFest 2027. I can:\n\n• <strong>Diagnose</strong> - channel performance, funnel drop-offs, no-show patterns\n• <strong>Compare</strong> - channels by show-up rate, CAC, or efficiency\n• <strong>Report</strong> - targets, experiments, tasks, budget allocation\n• <strong>Act</strong> - propose budget changes, create tasks, pause campaigns (with your confirmation)\n• <strong>Monitor</strong> - ask "any alerts?" and I'll proactively flag any bet that's crossed its scale/kill threshold from logged weekly check-ins\n• <strong>Remember context</strong> - ask about Paid Social, then just say "cut its budget by 20%" and I'll know what "its" means\n\nAll my answers are grounded in the reconciled 2025 Attendee Dataset, and my live data comes from the shared Supabase database - so these answers reflect what every teammate sees on the dashboard right now.`;

  /* Fallback */
  return `I don't have specific data to answer that question from the Attendee Dataset. I can help with:\n\n• Channel performance (show-up rates, CAC, comparisons)\n• Funnel analysis (impressions → attendance)\n• Target attainment and 2027 projections\n• Campaign/task/experiment status\n• Budget recommendations\n• Creating tasks or changing campaign budgets\n\nTry rephrasing, or ask one of the suggested questions above.`;
}
