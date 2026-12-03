import { schools, schoolDirectorySource } from './schools.js';
import { waterloo, fetchDailyMenu, hoursOn, isItemOffered, refreshWaterlooSchedule } from './waterloo.js';
import { campusDate, dateLabel, diningDays, allocate, money, parseMoney } from './planner.js';
import { icon } from './icons.js';

const $=id=>document.getElementById(id);
const safe=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const source=(url,title)=>/^https:\/\/[a-z0-9.-]+\//i.test(url||'')?`<a href="${safe(url)}" target="_blank" rel="noopener noreferrer">${safe(title)}</a>`:'';
const settingsKey='dailyserving.profile.v1';
const terms=waterloo.terms;
const uw=schools.find(s=>s.id==='waterloo');
let today=campusDate();
const defaultTerm=()=>terms.find(t=>today<=t.end)||terms.at(-1);
const fresh=()=>({plan:'B',term:defaultTerm().id,balance:0,weekends:false,holidays:true,mild:false,vegetarian:false,meals:2,spentDate:'',spent:0,purchases:0,done:false});
function read() {
  try {
    const p=JSON.parse(localStorage.getItem(settingsKey));
    if (p && p.done && Number.isSafeInteger(p.balance) && p.balance>=0 && terms.some(t=>t.id===p.term) && waterloo.plans.some(a=>a.id===p.plan)) return {...fresh(),...p};
  } catch {}
  return fresh();
}
let state=read(),stage=state.done?'today':'school',selectedSchool=state.done?uw:null,selectedDate='',venueFilter='',activeItems=[],liveItems=new Map(),pending=new Map(),statusText=new Map();
let selectedPlan=state.plan, toastTimer,schoolLimit=40,activeItem;
const attempted=new Map();
const term=()=>terms.find(t=>t.id===state.term)||defaultTerm();
const plan=()=>waterloo.plans.find(p=>p.id===selectedPlan)||waterloo.plans[0];
const venue=id=>waterloo.venues.find(v=>v.id===id);
const days=()=>diningDays(term(),today,state);
function budget() {
  const d=days();
  const spent=d[0]===today&&state.spentDate===today?state.spent:0;
  return allocate(state.balance,d,spent);
}
function toast(message) {
  $('toast').textContent=message;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').textContent='',3400);
}
function save(){try{localStorage.setItem(settingsKey,JSON.stringify(state))}catch{toast('Device storage is unavailable. Changes last for this session.');}}
function go(page){if($('sheet').open)$('sheet').close();stage=page;render();window.scrollTo(0,0);$('main').focus({preventScroll:true});}
function theme() {
  const s=selectedSchool;
  const tokens=s?{'--accent':s.primary,'--fill':s.accent,'--wash':s.id==='waterloo'?'#fff6d9':'#f2f3f5','--action':s.primary,'--on-action':'#fff'}:{};
  for(const k of ['--accent','--fill','--wash','--action','--on-action'])document.body.style.removeProperty(k);
  for(const [k,v] of Object.entries(tokens))document.body.style.setProperty(k,v);
  $('headerText').textContent=s?s.name:'Campus dining';
  $('headerAction').innerHTML=icon('info',21);
}
function steps(n){return `<div class="steps">${[1,2,3].map(x=>`<span class="${x<=n?'on':''}"></span>`).join('')}<small>${['Choose campus','Choose plan','Set your balance'][n-1]}</small></div>`;}
const back=(act='back')=>`<button data-act="${act}" class="back">${icon('left',16)} Back</button>`;
const button=(action,label,cls='primary')=>`<button class="${cls}" data-act="${action}">${label}</button>`;
const note=(text,i='info')=>`<div class="infoLine">${icon(i,18)}<span>${text}</span></div>`;
function showSheet(title,content){
  const d=$('sheet');
  $('sheetBody').innerHTML=`<div class="sheetHead"><h2 id="sheetTitle">${safe(title)}</h2><button class="iconBtn" data-act="close" aria-label="Close">${icon('close')}</button></div>${content}`;
  if(!d.open)d.showModal();
  d.scrollTop=0;
}
function schoolView(){
  return `<div class="hero"><img src="assets/lunch.webp" alt="A toasted sandwich and iced drink on a pink picnic cloth"></div>
  ${steps(1)}<h1>Find your campus.</h1><p class="sub">Plan what you can spend on food each day, right through finals.</p>
  <label for="chooseSchool">Your school</label><button id="chooseSchool" class="fieldBtn" data-act="schools">${icon('search')}<span>Search Canadian schools</span>${icon('right',16)}</button>
  <section class="demoBox"><h2>Try Waterloo</h2><p>Explore WatCard dining with a sample balance or enter your own.</p><button class="primary" data-act="demo"><span>${icon('tray')} Launch Waterloo demo</span>${icon('right',17)}</button></section>`;
}
function preview(){
  return `${back()}<div class="schoolBadge spaced">${icon('campus',28)}</div><h1 class="spaced">${safe(selectedSchool.name)}</h1><p class="sub">Meal planning for this campus is coming later. Explore the full experience with Waterloo’s dining data.</p>${button('demo','Try the Waterloo demo')}${button('schools','Choose another school','secondary spaced')}`;
}
function plans(){
  const p=plan();
  return `${back()}${steps(2)}<h1>Your meal plan.</h1><p class="sub">Choose your Waterloo traditional residence plan for 2026–27.</p>
  <div class="planList">${waterloo.plans.map(opt=>`<button data-plan="${safe(opt.id)}" aria-pressed="${opt.id===p.id}" class="planChoice ${opt.id===p.id?'selected':''}"><span class="planLetter">${safe(opt.id)}</span><span class="grow"><b>Traditional ${safe(opt.id)}</b><br><small>${money(opt.funds*100)} meal funds</small></span><span class="radio"></span></button>`).join('')}</div>
  <details><summary>What’s included in plan ${safe(p.id)}?</summary><div class="lightBox">${[['Term cost',p.total],['Meal funds',p.funds],['Flex Dollars',p.flex],['Overhead',p.overhead],['Administration',p.fee]].map(([k,v])=>`<div class="line"><span>${k}</span><b>${money(v*100)}</b></div>`).join('')}</div>${source('https://uwaterloo.ca/food-services/traditional-residence-meal-plans','Waterloo plan details')}</details>
  ${button('balance','Continue')}`;
}
function balanceScreen(){
  return `${back()}${steps(3)}<h1>What’s left?</h1><p class="sub">Enter your current WatCard meal funds. Keep your Flex Dollars separate.</p>
  <form id="setup"><label for="balance">Meal-plan balance (CAD)</label><div class="cash"><span>$</span><input id="balance" name="balance" type="text" inputmode="decimal" placeholder="0.00" autocomplete="off" required value="${state.done?(state.balance/100).toFixed(2):''}"></div>
  ${button('sample','Use a $240 sample balance','textBtn')}
  <div class="formGroup"><label for="term">Planning term</label><select id="term">${terms.map(t=>`<option value="${safe(t.id)}" ${t.id===state.term?'selected':''}>${safe(t.name)} · through ${dateLabel(t.end)}</option>`).join('')}</select></div>
  <p class="fine">DailyServing uses today’s date in Waterloo. You can adjust dining days and food preferences in My plan.</p><p class="error" id="formError" role="alert"></p><button class="primary spaced" type="submit">See my daily serving</button></form>`;
}
function cards(date) {
  const rows=[...waterloo.items,...(liveItems.get(date)??waterloo.dailySnapshot?.[date]??[])];
  const seen=new Set();
  return rows.filter(item=>{
    const key=[item.venueId,item.name,item.station,item.price].join('|');
    if (seen.has(key)||!isItemOffered(item,date)) return false;
    seen.add(key);return true;
  });
}
function matches(item) {
  return (!state.mild || ['likely-mild','mild'].includes(item.spice)) && (!state.vegetarian || (item.tags||[]).some(t=>['vegetarian','vegan'].includes(t)));
}
const charge=item=>item.price==null?null:Math.round(Number(item.price)*100/2);
function foodRow(item) {
  const idx=activeItems.push(item)-1, cost=charge(item);
  const place=venue(item.venueId);
  return `<button class="food" data-food="${idx}"><span class="foodIcon">${icon((item.tags||[]).some(t=>['vegetarian','vegan','vegetable-forward'].includes(t))?'leaf':'menu')}</span><span class="grow"><strong>${safe(item.name)}</strong><small>${safe([item.station,place?.name].filter(Boolean).join(' · '))}</small></span><span class="price">${cost===null?'See menu':money(cost)}<small>${cost===null?'Price at counter':'est. debit'}</small></span></button>`;
}
function selectedAllocation() {const b=budget();return b.find(d=>d.date===selectedDate)||b[0];}
function menuDate(){return selectedAllocation()?.date||today;}
function recommended(date,cap) {
  const unique=new Set();
  return cards(date).filter(i=>matches(i)&&charge(i)!==null&&charge(i)<=cap)
    .sort((a,b)=>charge(b)-charge(a)||a.name.localeCompare(b.name)).filter(i=>!unique.has(i.name)&&unique.add(i.name));
}
function todayView(){
  const b=budget(), first=b[0];
  if (!first) return `<h1>Dining plan</h1>${note(today>term().end?'Your selected term has ended. Choose the next term and confirm your current balance.':'No eligible dining days remain with these settings.')}<div class="metric"><div>Meal funds remaining</div><div class="value">${money(state.balance)}</div></div>${button('edit','Update plan','primary spaced')}`;
  const alloc=selectedAllocation(),day=alloc.date;
  const remainingPurchases=Math.max(0,state.meals-(state.spentDate===day?state.purchases:0));
  const cap=remainingPurchases?Math.floor(alloc.cents/remainingPurchases):0;
  const ideas=recommended(day,cap);
  const specials=cards(day).filter(i=>matches(i)&&i.price==null).slice(0,2);
  return `<div class="line"><span class="fine">${safe(term().name)}</span><span class="fine">${dateLabel(day,{weekday:'short',month:'short',day:'numeric'})}</span></div><h1>${day===today?'Today’s serving':'Your daily serving'}</h1>
  <section class="metric"><div class="stitch">${icon('tray')}</div><b>Meal funds to spend ${day===today?'today':'on '+dateLabel(day)}</b><div class="value">${money(alloc.cents)}</div><small>About ${money(alloc.cents*2)} in eligible menu prices</small></section>
  <div class="two"><div><small>Meal balance</small><b>${money(state.balance)}</b></div><div><small>Dining days left</small><b>${b.length} days</b><small>through ${dateLabel(term().end)}</small></div></div>
  <label for="viewDay">Daily allocation</label><select id="viewDay">${b.map(d=>`<option value="${d.date}" ${d.date===day?'selected':''}>${dateLabel(d.date,{weekday:'short',month:'short',day:'numeric'})} · ${money(d.cents)} meal funds</option>`).join('')}</select>
  <div class="section"><h2>Meal suggestions</h2>${button('menu','See menu','textBtn')}</div><p class="fine">${remainingPurchases?`Up to ${money(cap)} in meal funds per purchase, split across ${remainingPurchases} remaining ${remainingPurchases===1?'purchase':'purchases'}.`:'All planned purchases for this day have been recorded.'}</p>
  ${ideas.length?ideas.slice(0,3).map(foodRow).join(''):remainingPurchases?`<p class="empty gap">No published-price items match this target and your preferences. Browse the menu to check an unpriced special or change your plan.</p>`:''}
  ${specials.length?`<div class="section"><h2>On the dining-hall menu</h2></div><p class="fine">These match your preferences. Enter the counter price to check your budget.</p>${specials.map(foodRow).join('')}`:''}
  <p class="note">Estimates use the 50% Waterloo reduction for eligible food on an active traditional plan. Counter prices and availability can change.</p>`;
}
function menuView(){
  if (!selectedAllocation()) return `<h1>Campus menu.</h1>${note('Your plan has no remaining dining dates. Update the term or dining-day preferences to see applicable menus.')}${button('profile','Open my plan','primary spaced')}`;
  const date=menuDate();
  const list=cards(date).filter(matches).filter(i=>!venueFilter||i.venueId===venueFilter);
  const fixed=list.filter(i=>i.price!=null), daily=list.filter(i=>i.price==null);
  const loc=venue(venueFilter);
  return `<h1>Campus menu.</h1><p class="sub">Explore Waterloo dining for ${dateLabel(date,{weekday:'long',month:'short',day:'numeric'})}.</p>
  <label for="venue">Dining location</label><select id="venue"><option value="">All dining locations</option>${waterloo.venues.map(v=>`<option value="${safe(v.id)}" ${venueFilter===v.id?'selected':''}>${safe(v.name)} · ${safe(v.location)}</option>`).join('')}</select>
  ${loc?note(`${safe(loc.location)} · ${safe(hoursOn(loc,date))}`,'clock'):''}
  <div class="section"><h2>Value picks</h2></div><p class="fine">Published menu prices with estimated WatCard debits.</p>${fixed.map(foodRow).join('')||'<p class="empty gap">No verified priced items match this date, location, and your preferences.</p>'}
  <div class="section"><h2>Residence specials</h2></div><p class="fine">${safe(statusText.get(date)||(waterloo.dailySnapshot?.[date]?'Saved dated Waterloo menu.':'Checking for a dated Waterloo menu…'))}</p>${daily.map(foodRow).join('')||'<p class="empty gap">No matching specials in the available menu. Check the dining hall before visiting.</p>'}
  ${button('refresh','Refresh daily menu','secondary spaced')}<p class="note">${source('https://uwaterloo.ca/food-services/locations-and-hours','Check Waterloo dining hours')}</p>`;
}
function setting(key,label,detail){return `<label class="setting"><span class="grow">${label}<small>${detail}</small></span><input type="checkbox" data-pref="${key}" ${state[key]?'checked':''}></label>`;}
function profile(){
  return `<h1>My plan.</h1><p class="sub">University of Waterloo · Traditional ${safe(state.plan)}</p><div class="lightBox"><div class="line"><span>Meal balance</span><b>${money(state.balance)}</b></div><div class="line"><span>${safe(term().name)}</span><b>Until ${dateLabel(term().end)}</b></div>${button('edit','Edit balance or plan','textBtn')}</div>
  <div class="section"><h2>Dining days</h2></div>${setting('weekends','Exclude weekends','Leave Saturdays and Sundays out of the budget.')}${setting('holidays','Exclude university holidays','Skip listed university holidays and closures.')}
  <div class="formGroup"><label for="meals">Planned campus purchases per dining day</label><select id="meals">${[1,2,3,4].map(n=>`<option ${n===state.meals?'selected':''}>${n}</option>`).join('')}</select></div>
  <div class="section"><h2>Taste preferences</h2></div>${setting('mild','Avoid spicy dishes','Only suggest items marked mild or likely mild.')}${setting('vegetarian','Vegetarian picks','Show items tagged vegetarian or vegan.')}
  <p class="fine">Taste tags can be inferred from dish descriptions. Ask dining staff about ingredients or allergens.</p>
  ${button('sources','Sources and plan details','secondary spaced')}${button('schools','Explore other campuses','textBtn spaced')}`;
}
function render(){
  theme();activeItems=[];
  const views={school:schoolView,preview,plans,balance:balanceScreen,today:todayView,menu:menuView,profile};
  $('main').innerHTML=views[stage]();
  $('nav').innerHTML=['today','menu','profile'].includes(stage)?[['today','tray','Serving'],['menu','menu','Menu'],['profile','sliders','My plan']].map(([key,i,label])=>`<button ${stage===key?'aria-current="page"':''} data-act="${key}">${icon(i,21)}${label}</button>`).join(''):'';
  if(['today','menu'].includes(stage)&&!attempted.has(menuDate()))queueMicrotask(()=>refreshMenu(false));
}
async function refreshMenu(force) {
  const date=menuDate();
  if(pending.has(date)||(!force&&attempted.has(date)))return;
  attempted.set(date,true);pending.set(date,true);statusText.set(date,'Checking the university’s dated menu…');
  if(stage==='menu')render();
  try{
    const records=await fetchDailyMenu(date,{signal:AbortSignal.timeout(12000)});
    if(!Array.isArray(records))throw new Error('Menu unavailable');
    liveItems.set(date,records);statusText.set(date,`Checked Waterloo’s ${dateLabel(date)} menu. Prices for rotating specials are confirmed at the counter.`);
  }catch{statusText.set(date,waterloo.dailySnapshot?.[date]?'Live update unavailable. Showing the saved menu for this date.':'A live menu for this date is unavailable. Try refreshing or check Waterloo Food Services.');}
  finally{pending.delete(date);if(['today','menu'].includes(stage)&&date===menuDate()&&!$('sheet').open)render();}
}
function schoolSearch(){
  schoolLimit=40;showSheet('Choose your campus',`<label for="q" class="fine">Search by school, city where listed, or province</label><input id="q" type="search" placeholder="School name or province" autocomplete="off"><div id="resultCount" class="notice"></div><div class="schoolResults" id="results"></div>`);
  updateSchools();$('q').focus();
}
function updateSchools(){
  const normalize=s=>s.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu,'');
  const q=normalize($('q').value.trim());
  const all=schools.filter(s=>normalize([s.name,s.province,s.city,...(s.aliases||[])].join(' ')).includes(q));
  const top=['waterloo','toronto'];
  const others=all.filter(s=>!top.includes(s.id));
  const majors=s=>s.brandSource||s.aliases?.length;
  const ranked=[...all.filter(s=>top.includes(s.id)).sort((a,b)=>top.indexOf(a.id)-top.indexOf(b.id)),...others.filter(majors),...others.filter(s=>!majors(s))];
  $('resultCount').textContent=`${all.length} matching ${all.length===1?'school':'schools'}`;
  if (!ranked.length) {
    $('results').innerHTML=`<p class="notice">Your school may be missing from this directory. You can still open a campus preview.</p>${button('customSchool','Preview this campus','secondary spaced')}`;
    return;
  }
  $('results').innerHTML=ranked.slice(0,schoolLimit).map(s=>`<button data-school="${safe(s.id)}" class="schoolRow"><span class="schoolBadge">${icon('campus')}</span><span class="grow"><strong>${safe(s.name)}</strong><small>${safe(s.province)} · ${s.id==='waterloo'?'Demo available':'Campus preview'}</small></span>${icon('right',15)}</button>`).join('')+(ranked.length>schoolLimit?button('more','Show more schools','textBtn'):'');
}
function detail(item){
  activeItem=item;const loc=venue(item.venueId), day=menuDate(), cost=charge(item);
  const cap=selectedAllocation()?.cents??0;
  showSheet(item.name,`<p>${safe(loc?.name)} · ${safe(loc?.location)}</p>${item.station?`<p class="fine">${safe(item.station)}</p>`:''}
  <div class="infoLine">${icon('clock',18)}<span>${dateLabel(day)} · ${safe(hoursOn(loc,day))}</span></div>
  <div class="lightBox">${cost==null?`<label for="posted">Menu price at the counter (CAD)</label><input class="input" id="posted" inputmode="decimal" placeholder="Enter posted price">`:`<div class="line"><span>Published menu price</span><b>${money(Math.round(item.price*100))}</b></div>`}
  <div class="line"><span>Estimated WatCard debit</span><b id="debit">${cost==null?'—':money(cost)}</b></div>
  <div class="line"><span>Day’s allocation after purchase</span><b id="afterDay">—</b></div>
  <div class="line"><span>Meal balance after purchase</span><b id="after">—</b></div></div>
  <p class="fine">${safe(item.spice==='likely-mild'?'Likely mild, based on description. ':item.spice==='spicy'?'Spicy. ':'Spice level unconfirmed. ')}${source(item.source||loc?.url,'University listing')}</p>
  ${day===today?button('log','Record this purchase','primary spaced'):`<p class="notice">Preview for ${dateLabel(day)}. Purchases can be recorded on today’s dining plan.</p>`}
  <p class="note">Recording updates only the balance on this device. Check the actual debit on your WatCard receipt.</p>`);
  function quote(){
    const n=cost??(parseMoney($('posted')?.value??'')==null?null:Math.round(parseMoney($('posted').value)/2));
    $('debit').textContent=n==null?'—':money(n);
    $('after').textContent=n==null?'—':money(state.balance-n);
    $('afterDay').textContent=n==null?'—':money(cap-n);
    const log=document.querySelector('[data-act="log"]');
    if(log){log.disabled=n===null||n<=0||n>state.balance;log.dataset.cents=n??'';}
  }
  if($('posted'))$('posted').oninput=quote;quote();
}
function showSources(){
  showSheet('About this planner',`<p>DailyServing is an independent student prototype inspired by BudgetSmart. Your meal balance and preferences stay on this device.</p><div class="section"><h2>Waterloo sources</h2></div>
  <p>${source('https://uwaterloo.ca/food-services/traditional-residence-meal-plans','Traditional residence meal plans')}</p>
  <p>${source(waterloo.sources.exams,'Final examination dates')}</p><p>${source(waterloo.sources.prices,'Published Value Picks')}</p><p>${source(waterloo.sources.hours,'Dining hours and locations')}</p><p>${source(waterloo.sources.menu,'Dated residence menus')}</p>
  <p class="notice">The budget divides your remaining meal funds across eligible days through the final exam period. Any extra cents go to the earliest days. The menu-price estimate assumes eligible purchases on a current traditional plan.</p><p class="note">${source(schoolDirectorySource,'Canadian postsecondary directory')}</p>`);
}
function navigateBack(){
  if($('sheet').open){$('sheet').close();return true;}
  if(stage==='balance'){go('plans');return true;}
  if(stage==='plans'||stage==='preview'){selectedSchool=state.done?uw:null;go(state.done?'profile':'school');return true;}
  if(stage==='profile'||stage==='menu'){go('today');return true;}
  return false;
}
document.addEventListener('click',e=>{
  const node=e.target.closest('button');if(!node)return;
  if(node.hasAttribute('data-plan')){selectedPlan=node.dataset.plan;render();document.querySelector(`[data-plan="${selectedPlan}"]`)?.focus();return;}
  if(node.hasAttribute('data-school')){
    selectedSchool=schools.find(s=>s.id===node.dataset.school);
    if(selectedSchool)go(selectedSchool.id==='waterloo'?(state.done?'today':'plans'):'preview');return;
  }
  if(node.hasAttribute('data-food')){const item=activeItems[Number(node.dataset.food)];if(item)detail(item);return;}
  const a=node.dataset.act;
  if(a)e.preventDefault();
  if(node.id==='headerAction'||a==='sources'){showSources();return;}
  switch(a){
    case 'close':$('sheet').close();break;
    case 'schools':schoolSearch();break;
    case 'customSchool':{
      const name=$('q')?.value.trim().slice(0,160);
      if(name){selectedSchool={id:'custom',name,primary:'#352C30',accent:'#F8E9ED'};go('preview');}
      break;
    }
    case 'more':schoolLimit+=60;updateSchools();break;
    case 'demo':selectedSchool=uw;go(state.done?'today':'plans');break;
    case 'edit':selectedSchool=uw;selectedPlan=state.plan;go('plans');break;
    case 'back':navigateBack();break;
    case 'balance':case 'today':case 'menu':case 'profile':go(a);break;
    case 'sample':$('balance').value='240.00';$('balance').focus();break;
    case 'refresh':refreshMenu(true);break;
    case 'log':{
      const cents=Number(node.dataset.cents);
      if(!activeItem||!Number.isSafeInteger(cents)||cents<=0||cents>state.balance||menuDate()!==campusDate())return;
      state.balance-=cents;state.purchases=(state.spentDate===today?state.purchases:0)+1;state.spent=(state.spentDate===today?state.spent:0)+cents;state.spentDate=today;save();
      $('sheet').close();render();toast(`${money(cents)} recorded in this planner.`);break;
    }
  }
});
document.addEventListener('input',e=>{if(e.target.id==='q'){schoolLimit=40;updateSchools();}});
document.addEventListener('change',e=>{
  const el=e.target;
  if(el.dataset.pref){state[el.dataset.pref]=el.checked;selectedDate='';save();toast('Preferences saved.');}
  if(el.id==='meals'){state.meals=Number(el.value);save();toast('Purchase target updated.');}
  if(el.id==='venue'){venueFilter=el.value;render();}
  if(el.id==='viewDay'){selectedDate=el.value;render();}
});
document.addEventListener('submit',e=>{
  if(e.target.id!=='setup')return;e.preventDefault();
  const value=parseMoney($('balance').value);
  if(value===null){$('formError').textContent='Enter a positive amount or zero, with up to two decimal places.';return;}
  const newTerm=$('term').value;
  if(newTerm!==state.term){state.spent=0;state.purchases=0;state.spentDate='';}
  Object.assign(state,{done:true,plan:selectedPlan,term:newTerm,balance:value});selectedDate='';save();go('today');syncSchedule();
});
$('sheet').addEventListener('click',e=>{if(e.target===$('sheet'))$('sheet').close();});
async function syncSchedule(){
  try{
    await refreshWaterlooSchedule(today,{signal:AbortSignal.timeout(12000)});
    if((stage==='today'||stage==='menu')&&!$('sheet').open)render();
  } catch { /* The bundled official calendar and venue hours remain available offline. */ }
}
function checkDay(){
  const date=campusDate();if(date===today)return;
  today=date;selectedDate='';attempted.clear();liveItems.clear();if($('sheet').open)$('sheet').close();if(state.done){render();syncSchedule();}
}
window.addEventListener('dailyserving:back',e=>{if(navigateBack())e.preventDefault();});
window.addEventListener('focus',checkDay);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkDay();});setInterval(checkDay,30000);
window.addEventListener('storage',e=>{if(e.key===settingsKey){state=read();selectedPlan=state.plan;selectedSchool=state.done?uw:null;if($('sheet').open)$('sheet').close();go(state.done?'today':'school');}});
render();
if(state.done)syncSchedule();
setTimeout(()=>{
  const splash=$('splash'), big=$('splashMark'), target=$('mark');
  if(matchMedia('(prefers-reduced-motion: reduce)').matches){splash.remove();return;}
  const a=big.getBoundingClientRect(),b=target.getBoundingClientRect();
  splash.classList.add('leaving');
  big.style.transform=`translate(${b.x+b.width/2-a.x-a.width/2}px,${b.y+b.height/2-a.y-a.height/2}px) scale(${b.width/a.width})`;
  setTimeout(()=>splash.remove(),460);
},matchMedia('(prefers-reduced-motion: reduce)').matches?100:1000);

