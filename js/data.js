/* Immutable 2025 source data (reconciled at person level) and fixed 2027 plan constants.
   Editable 2027 data (campaigns, tasks, experiments, check-ins) lives in Supabase. */
const BASELINE = {
  funnel: [
    {label:'Impressions', value:1032918},
    {label:'Clicks', value:32188},
    {label:'Landing sessions', value:24736},
    {label:'Registration starts', value:5574},
    {label:'Completed registrations', value:2840},
    {label:'Confirmed registrations', value:2540},
    {label:'Admitted check-ins', value:2070}
  ],
  channels: [
    {name:'College Partnerships', confirmed:420, attended:385, showUp:91.7, spend:31000, cac:81},
    {name:'Student Referrals', confirmed:320, attended:275, showUp:85.9, spend:19000, cac:69},
    {name:'Community Groups', confirmed:185, attended:165, showUp:89.2, spend:16000, cac:97},
    {name:'Campus Ambassadors', confirmed:480, attended:390, showUp:81.2, spend:42000, cac:108},
    {name:'Organic Search', confirmed:265, attended:215, showUp:81.1, spend:14000, cac:65},
    {name:'Creator Partners', confirmed:290, attended:175, showUp:60.3, spend:59000, cac:337},
    {name:'Paid Social', confirmed:580, attended:340, showUp:58.6, spend:93000, cac:274},
    {name:'Direct/Unattributed', confirmed:0, attended:125, showUp:null, spend:null, cac:null}
  ],
  totals: {
    confirmedRegistrants:2540, verifiedAttendees:2070, registeredAttendees:1945,
    cleanWalkIns:125, noShows:595, showUpRate:76.6,
    totalSpend:274000, blendedCAC:141, totalRegistrations:2840
  },
  targets: {
    original:{label:'Original plan (Jan)', goal:1800, actual:2070, pct:115.0},
    revised:{label:'Revised plan (Mar)', goal:2200, actual:2070, pct:94.1}
  },
  plan2027: {baseCase:2070, stretch:4500, budget:450000}
};

const PAID_CHANNELS = ['Paid Social','Creator Partners'];

/* 2027 model outputs (derived in the strategy; see deck slide 2) */
const PLAN = {
  envelope: 450000,          // channel budget envelope (Bet #2)
  programmeExtras: 150000,   // Bets #1 + #3 + #4 (Bet #5 is sponsor-funded)
  stageARegs: 3956, modelShowUp: 89.1, modelNoShows: 430, costPerAttendee: 137,
  bridge: [
    {label:'2025 baseline', add:2070, base:true},
    {label:'Bet #2 Channels', add:1381},
    {label:'Bet #1 Retention', add:200},
    {label:'Bet #3 Contests', add:500},
    {label:'Bet #4 Leaderboard', add:150},
    {label:'Bet #5 Subsidy', add:200},
    {label:'2027 stretch', add:4501, total:true}
  ]
};

/* Strategy metadata per bet: confidence class and campaign-calendar milestones */
const BET_META = {
  1:{conf:'high', confLabel:'High confidence', confNote:'Backed by 2025 show-up data', timeline:'Wk 10-12: pass batches with 24h reconfirmation, waitlist backfill', art:null},
  2:{conf:'high', confLabel:'High confidence', confNote:'Backed by 2025 channel cost data', timeline:'From Wk 1: budget moved, cost per registration tracked weekly', art:null},
  3:{conf:'experimental', confLabel:'Experimental', confNote:'No historical data; depends on college sign-ups', timeline:'Wk 4: 3+ colleges or fallback · Wk 6: go/no-go, announce 6 weeks out', art:'assets/competition.webp'},
  4:{conf:'experimental', confLabel:'Experimental', confNote:'Mechanism lift on an existing channel', timeline:'Wk 1-2: referral codes live · Wk 3: average referrals check', art:null},
  5:{conf:'external', confLabel:'External dependency', confNote:'Needs a transport or hostel sponsor', timeline:'Wk 6: sponsor target · Wk 8: drop if no sponsor', art:'assets/travel.webp'}
};
