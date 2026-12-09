import { schools, schoolDirectorySource } from './schools.js';
import { waterloo, fetchDailyMenu, venueService, isItemOffered, refreshWaterlooSchedule, mealFundDebit } from './waterloo.js';
import { matchesFoodPreferences, campusClock, campusDate, dateLabel, diningDays, allocate, money, parseMoney } from './planner.js';
import { campusBuildings, venueBuildingCodes, campusBounds } from './campus-data.js';
import { nearbyMeals, campusFix, hasMobileLocation } from './campus-nearby.js';
import { campusMapView, mountCampusMap, unmountCampusMap } from './campus-map-view.js';
import { requestDeviceLocation } from './native-location.js';
import { icon } from './icons.js';
import { credits } from './credits.js';
import { withMealHistory, addMeal, editMeal, removeMeal, rebaseMealBalance, daySpending } from './meal-history.js';
import { spendingView, journalResults, mealForm, readMealForm, syncMealFormDate } from './spending-view.js';
import { foodSearch, searchField } from './food-search.js';
import { canSyncWatCard, openCampusAccounts, openSetupWatCardBalance, setupWatCardAction } from './campus-account-view.js';
import { spendingPeriod } from './purchase-analytics.js';
import { saveCardHistory } from './watcard-import.js';
import {mealPicks, nutrients} from './meal-insights.js';
import {nutritionView, fillPortion} from './nutrition-view.js';

const $=id=>document.getElementById(id);
const safe=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const source=(url,title)=>/^https:\/\/[a-z0-9.-]+\//i.test(url||'')?`<a href="${safe(url)}" target="_blank" rel="noopener noreferrer">${safe(title)}</a>`:'';
const settingsKey='dailyserving.profile.v1';
const terms=waterloo.terms;
const uw=schools.find(s=>s.id==='waterloo');
let clock=campusClock(), today=clock.date;
let browseDate='', openOnly=true;
let mapOrigin=null, mapRequest=0, locating=false, locationMessage='', mapMounted=false;
const defaultTerm=()=>terms.find(t=>today<=t.end)||terms.at(-1);
const fresh=()=>({plan:'B',term:defaultTerm().id,balance:0,weekends:false,holidays:true,mild:false,vegetarian:false,vegan:false,meals:2,done:false});
function read() {
  try {
    const p=JSON.parse(localStorage.getItem(settingsKey));
    if (p && p.done && Number.isSafeInteger(p.balance) && p.balance>=0 && terms.some(t=>t.id===p.term) && waterloo.plans.some(a=>a.id===p.plan)) return withMealHistory({...fresh(),...p});
  } catch {}
  return withMealHistory(fresh());
}
let state=read(),stage=state.done?'today':'school',selectedSchool=state.done?uw:null,selectedDate='',venueFilter='',activeItems=[],liveItems=new Map(),pending=new Map(),statusText=new Map();
let selectedPlan=state.plan, toastTimer,schoolLimit=40,activeItem;
let spendingRange=7, editingMeal=null, setupBaseline=null;
let nutritionRange=1, pickMode='personal';
let setupHistory=null;
let menuQuery='', journalQuery='';
const attempted=new Map();
const term=()=>terms.find(t=>t.id===state.term)||defaultTerm();
const plan=(id=selectedPlan)=>waterloo.plans.find(p=>p.id===id)||waterloo.plans[0];
const venue=id=>waterloo.venues.find(v=>v.id===id);
const days=()=>diningDays(term(),today,state);
function budget() {
  const d=days();
  const spent=d[0]===today?daySpending(state,today,'watcard').cents:0;
  return allocate(state.balance,d,spent);
}
function toast(message) {
  $('toast').textContent=message;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').textContent='',3400);
}
async function persistProfile(change) {
  // Each window applies its change to the newest saved profile inside the lock.
  function commit() {
    const next = change(read());
    try {localStorage.setItem(settingsKey,JSON.stringify(next));}
    catch {throw new Error('Couldn’t save on this device. Check available storage and try again.');}
    state=next;
  }
  if (navigator.locks?.request) await navigator.locks.request(settingsKey,commit);
  else commit();
}
function mealId() {return Array.from(crypto.getRandomValues(new Uint32Array(4)),n=>n.toString(16).padStart(8,'0')).join('');}
function checkEntry(current,expected) {
  const latest=current.entries.find(entry=>entry.id===expected.id);
  if (!latest || JSON.stringify(latest)!==JSON.stringify(expected)) throw new Error('This meal changed in another window. Reopen it to see the latest entry.');
}
async function submitChange(control, change, success, errorField) {
  if (control.disabled) return;
  control.disabled=true;
  try {
    await persistProfile(change);
    success();
  } catch (err) {
    if(errorField?.isConnected) errorField.textContent=err.message;
    else toast(err.message);
  } finally {control.disabled=false;}
}
function go(page){if(stage==='balance' && page!=='balance')setupHistory=null;if(stage==='map' && page!=='map')clearMapLocation();if(page==='balance')setupBaseline={balance:state.balance,term:state.term,plan:state.plan};if($('sheet').open)$('sheet').close();stage=page;render();window.scrollTo(0,0);$('main').focus({preventScroll:true});}
function theme() {
  const school = selectedSchool;
  document.body.dataset.stage = stage;
  document.body.dataset.theme = !school ? 'welcome' : school.id === 'waterloo' ? 'waterloo' : 'preview';
  for (const [key, value] of Object.entries({'--school-ink':school?.primary, '--school-fill':school?.accent})) {
    if (value) document.body.style.setProperty(key, value);
    else document.body.style.removeProperty(key);
  }
  document.querySelector('meta[name="theme-color"]').content = school?.id === 'waterloo' ? '#222321' : '#fff7f8';
  $('headerText').textContent = school?.name || 'Campus dining';
  $('planShortcut').hidden=!state.done || !['today','menu','map','spending','nutrition','profile'].includes(stage);
  $('headerAction').innerHTML = school?.id==='waterloo'
    ? '<img class="campusSeal" src="assets/photos/waterloo-seal.webp" alt="University of Waterloo seal">'
    : icon('info',20);
}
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
  return `<div class="welcomePhoto"><img src="assets/lunch.webp" alt="A toasted sandwich on a pink picnic cloth"></div>
    <h1>Find your campus</h1><p class="sub">Make your meal plan last through finals.</p>
    <button id="chooseSchool" class="fieldBtn" data-act="schools">${icon('search')}<span>Search Canadian schools</span>${icon('right',16)}</button>
    <button class="campusTicket" data-act="demo"><img src="assets/photos/waterloo-sign.webp" alt="The University of Waterloo campus sign"><span>Try the Waterloo demo ${icon('right',19)}</span></button>`;
}
function preview(){
  return `${back()}<div class="previewBand">${icon('campus',36)}</div><h1>${safe(selectedSchool.name)}</h1>
    <p class="sub">Meal plans for this campus are coming later.</p>${button('demo','Try the Waterloo demo')}${button('schools','Choose another school','secondary spaced')}`;
}
function plans(){
  const p=plan();
  const familyPlans=waterloo.plans.filter(opt=>opt.family===p.family);
  return `${back()}<div class="setupHeading"><h1>Your meal plan</h1><p>Waterloo meal plans, 2026–27</p></div>
  <div class="formGroup"><label for="planFamily">Where do you live?</label><select id="planFamily">
    <option value="traditional" ${p.family==='traditional'?'selected':''}>Traditional residence (V1, REV, CMH)</option>
    <option value="advantage" ${p.family==='advantage'?'selected':''}>Suite residence (e.g. MKV) or off campus</option>
  </select></div>
  <div class="planList">${familyPlans.map(opt=>`<button data-plan="${safe(opt.id)}" aria-pressed="${opt.id===p.id}" class="planChoice ${opt.id===p.id?'selected':''}"><span class="planLetter">${safe(opt.tier)}</span><span class="grow"><b>${safe(opt.name)}</b><small>${money(opt.funds*100)} meal funds</small></span><span class="radio"></span></button>`).join('')}</div>
  <details><summary>What’s included in ${safe(p.name)}?</summary><div class="lightBox">${[['Term cost',p.total],['Meal funds',p.funds],['Flex Dollars',p.flex],['Overhead',p.overhead],['Administration',p.fee]].map(([k,v])=>`<div class="line"><span>${k}</span><b>${money(v*100)}</b></div>`).join('')}</div>
  <p>On an active plan, half of an eligible food purchase comes from meal funds and half from prepaid overhead. These purchases are HST-exempt.</p>
  <p class="note">Unused meal funds carry forward while enrolled. Their price reduction and tax exemption carry forward with a new plan in the same academic year.</p>
  <p>${source(p.source,p.family==='advantage'?'Waterloo suite plans':'Waterloo residence plans')}${p.family==='advantage'?' · '+source(waterloo.sources.offCampusPlans,'Off-campus plans'):''} · ${source(waterloo.sources.planTerms,'Plan terms')}</p></details>
  ${button('balance','Continue')}`;
}
function balanceScreen(){
  return `${back()}<div class="setupHeading"><h1>What’s left?</h1><p>${safe(plan().name)} · Enter your meal funds, excluding Flex Dollars.</p></div>
  <form id="setup"><label for="balance">Meal-plan balance (CAD)</label><div class="cash"><span>$</span><input id="balance" name="balance" type="text" inputmode="decimal" placeholder="0.00" autocomplete="off" required value="${state.done?(state.balance/100).toFixed(2):''}"></div>
  <div class="balanceLinks">${button('sample','Use the $240 sample','textBtn')}${setupWatCardAction()}</div>
  <div class="formGroup"><label for="term">Planning term</label><select id="term">${terms.map(t=>`<option value="${safe(t.id)}" ${t.id===state.term?'selected':''}>${safe(t.name)} · through ${dateLabel(t.end)}</option>`).join('')}</select></div>
  <p class="error" id="formError" role="alert"></p><button class="primary spaced" type="submit">See my daily serving</button></form>`;
}
function cards(date,at=clock) {
  const rows=[...waterloo.items,...(liveItems.get(date)??waterloo.dailySnapshot?.[date]??[])];
  const seen=new Set();
  return rows.filter(item=>{
    const key=[item.venueId,item.name,item.station,item.price].join('|');
    if (seen.has(key)||!isItemOffered(item,date,at)) return false;
    seen.add(key);return true;
  });
}
const matches=item=>matchesFoodPreferences(item,state);
const charge=item=>item.price==null?null:mealFundDebit(plan(state.plan),Math.round(item.price*100));
const foodPhotos = {
  "Breakfast Bagel": "breakfast-bagel",
  "Tomato Grilled Cheese": "tomato-grilled-cheese",
  "Small Veggie Bowl": "veggie-bowl",
  "Samosa Chaat": "samosa-chaat",
  "Small Fattoush Salad with 1 Falafel": "fattoush-falafel",
  "Dill Slaw Fries": "dill-slaw-fries"
};
function foodPhoto(item) {
  if (foodPhotos[item.name]) return {file:foodPhotos[item.name], caption:'Dish illustration'};
  if (item.venueId==='mudies') return {file:'village-one', caption:'Rooftop terrace at Village 1'};
  if (item.venueId==='revelation') return {file:'ron-eydt-village', caption:'Entrance to Ron Eydt Village'};
  return null;
}
function foodRow(item, featured=false, reason='') {
  const idx=activeItems.push(item)-1, cost=charge(item), place=venue(item.venueId);
  const photo=stage==='menu' && venueFilter && !foodPhotos[item.name] ? null : foodPhoto(item);
  const where=[...new Set([place?.name,item.station].filter(Boolean))].join(' · ');
  return `<button class="food ${featured===true && photo?'featuredFood':''}" data-food="${idx}">
    ${photo?`<img class="dishThumb" src="assets/photos/${photo.file}.webp" loading="lazy" alt="">`:''}
    <span class="grow"><strong>${safe(item.name)}</strong><small>${safe(where)}</small>${reason?`<small class="pickReason">${safe(reason)}</small>`:''}</span>
    <span class="price">${cost===null?'Counter price':money(cost)}${cost===null?'':'<small>est. debit</small>'}</span></button>`;
}
function selectedAllocation() {const b=budget();return b.find(d=>d.date===selectedDate)||b[0];}
function menuDate(){if(stage==='map')return today;return stage==='menu' ? browseDate || today : selectedAllocation()?.date || today;}
function pickReason({orders,visits}) {
  if (orders) return `Ordered ${orders===1?'once':orders+' times'} in 30 days`;
  if (visits) return `${visits} ${visits===1?'purchase':'purchases'} here in 30 days`;
  return '';
}
function daysRing(remaining) {
  const total=diningDays(term(),term().start,state).length;
  const percent=total ? Math.round(remaining/total*100) : 0;
  return `<div class="daysRing" title="${remaining} of ${total} dining days left">
    <svg viewBox="0 0 90 90" aria-hidden="true"><circle cx="45" cy="45" r="40" class="track"/><circle cx="45" cy="45" r="40" pathLength="100" stroke-dasharray="${percent} 100" class="arc"/></svg>
    <span><b>${remaining}</b><small>days left</small></span></div>`;
}
function todayView() {
  const b=budget();
  if (!b.length) return `<h1>Dining plan</h1>${note(today>term().end?'This term has ended. Pick a new term to plan your next meal.':'No dining days remain with these settings.')}<div class="metric"><div>Meal balance</div><div class="value">${money(state.balance)}</div></div>${button('edit','Update plan','primary spaced')}`;
  const alloc=selectedAllocation(), day=alloc.date;
  const logged=daySpending(state,day,'watcard');
  const purchases=Math.max(0,state.meals-logged.count);
  const cap=purchases?Math.floor(alloc.cents/purchases):0;
  const ideas=mealPicks(cards(day),state,today,cap,charge,item=>venue(item.venueId)?.name,pickMode).slice(0,3);
  const specials=cards(day).filter(i=>matches(i)&&i.price==null).slice(0,2);
  return `<div class="servingHeading"><h1>${day===today?'Today’s serving':'Daily serving'}</h1>
    <div class="dayPicker">${icon('calendar',16)}<label for="viewDay">${dateLabel(day,{weekday:'short',month:'short',day:'numeric'})}</label>${icon('right',14)}
    <select id="viewDay" aria-label="Daily allocation date">${b.map(d=>`<option value="${d.date}" ${d.date===day?'selected':''}>${dateLabel(d.date,{weekday:'short',month:'short',day:'numeric'})} · ${money(d.cents)}</option>`).join('')}</select></div></div>
    <section class="budgetPanel"><div class="metric"><div><span>${day===today && logged.cents?'Left to spend today':'Daily allowance'}</span><div class="value">${money(alloc.cents)}</div></div>${daysRing(b.length)}</div>
    <div class="two"><div><small>WatCard balance</small><b>${money(state.balance)}</b></div><div><small>Plan through</small><b>${dateLabel(term().end)}</b></div></div></section>
    <div class="section"><div><h2>Meal suggestions</h2><p class="fine">${purchases?`${money(cap)} per purchase · ${purchases} left for the day`:'Daily purchases recorded'}</p></div>${button('menu','Full menu','textBtn')}</div>
    ${ideas.length?`<div class="pickModes" role="group" aria-label="Sort meal suggestions">
      <button data-pick="personal" aria-pressed="${pickMode==='personal'}">For you</button>
      <button data-pick="price" aria-pressed="${pickMode==='price'}">Lowest price</button></div>
      ${ideas.map((pick,i)=>foodRow(pick.item,i===0,pickReason(pick))).join('')}`:
      `<div class="noPicks"><p>${purchases?'No priced dishes fit this time and budget.':'You’ve logged your planned purchases.'}</p>${button('dayMenu','Browse the day’s menu','textBtn')}</div>`}
    ${specials.length?`<div class="section"><h2>Dining hall specials</h2></div>${specials.map(item=>foodRow(item)).join('')}`:''}
    <p class="note">On an active ${safe(plan(state.plan).name)} plan, meal funds cover half the eligible food price.</p>`;
}
function menuResults(date) {
  const nowOnly=date===today && openOnly;
  const search=foodSearch(menuQuery);
  const list=cards(date,nowOnly ? clock : null).filter(matches).filter(item=>{
    if (venueFilter && item.venueId!==venueFilter) return false;
    const loc=venue(item.venueId), code=venueBuildingCodes[item.venueId];
    return search(item.name,item.station,loc?.name,loc?.location,code,campusBuildings[code]?.name);
  });
  const status=`${list.length} menu ${list.length===1?'item':'items'}${nowOnly?' · Open now':''}`;
  const priced=list.filter(i=>i.price!=null), daily=list.filter(i=>i.price==null);
  // Surface each distinct dish before its additional campus locations.
  const names=new Set(), first=[], otherLocations=[];
  for (const item of priced) {
    (names.has(item.name)?otherLocations:first).push(item);
    names.add(item.name);
  }
  const fixed=[...first,...otherLocations];
  const html=list.length
    ? (fixed.length?`<div class="section"><h2>Value picks</h2></div>${fixed.map(item=>foodRow(item)).join('')}`:'')
      +(daily.length?`<div class="section"><h2>Residence specials</h2></div>${daily.map(item=>foodRow(item)).join('')}`:'')
    : `<div class="menuEmpty"><strong>No matching dishes</strong><p>${nowOnly?'Try all hours or change your filters.':'Try another location, search or date.'}</p>
       ${menuQuery||venueFilter||nowOnly?button('broadenMenu','Show all locations and hours','textBtn'):''}</div>`;
  return {status,html};
}
function menuView(){
  const date=menuDate(), isToday=date===today, results=menuResults(date);
  const loc=venue(venueFilter);
  const status=loc && venueService(loc,date,clock);
  const venuePhoto=loc && foodPhoto({venueId:loc.id});
  const dateText=dateLabel(date,{weekday:'short',month:'short',day:'numeric'});
  const snapshot=waterloo.dailySnapshot?.[date];
  const preferences=[state.vegan?'Vegan':state.vegetarian?'Vegetarian':'',state.mild?'Mild':''].filter(Boolean);
  return `<header class="menuHeading"><h1>Campus menu</h1><p class="sub">${isToday?`Waterloo · ${dateText} · <time id="campusTime">${clock.time}</time>`:`Preview · ${dateText} · Waterloo time`}</p></header>
  ${searchField('menuQuery','clearMenuQuery','Menu search','Dish, station or building',menuQuery,'menuResults')}
  <div class="menuFilters">
  <div class="dateFilters"><div><label for="menuDay">Menu date</label><input class="input" type="date" id="menuDay" value="${date}" min="${today}" max="${terms.at(-1).end > today ? terms.at(-1).end : today}">
  </div>${isToday?`<label class="setting"><span class="grow">Open now</span><input id="openOnly" type="checkbox" ${openOnly?'checked':''}></label>`:button('menuToday','Back to today','textBtn')}</div>
  <label for="venue">Location</label><select id="venue"><option value="">All dining locations</option>${waterloo.venues.map(v=>{
    const info=venueService(v,date,clock);
    const building=v.location.match(/\(([^)]+)\)$/)?.[1] || v.location;
    return `<option value="${safe(v.id)}" ${venueFilter===v.id?'selected':''}>${safe(v.name)} (${safe(building)}) · ${safe(info.label)}</option>`;
  }).join('')}</select></div>
  ${loc?`<div class="venueInfo">${venuePhoto?`<img src="assets/photos/${venuePhoto.file}.webp" alt="${venuePhoto.caption}">`:icon('clock',18)}<div><strong>${safe(loc.location)}</strong><small>${safe(status.label)}${loc.subwayOnly && date>=loc.subwayOnly[0] && date<=loc.subwayOnly[1]?' · Subway only':''}</small></div></div>`:''}
  <div class="menuMatchLine"><p class="searchCount" id="menuCount" role="status">${results.status}</p>${preferences.length?`<button class="prefSummary" data-act="profile" aria-label="Edit food preferences: ${preferences.join(', ')}">${icon('leaf',15)}${preferences.join(' · ')}</button>`:''}</div>
  <div id="menuResults">${results.html}</div>
  <p class="fine">${safe(statusText.get(date)||(snapshot?'Saved Waterloo menu.':'Checking Waterloo’s menu…'))}</p>
  ${button('refresh','Refresh menu','secondary spaced')}<p class="note">${source(loc?.url || waterloo.sources.hours,'Waterloo dining hours')}</p>`;
}
function setting(key,label){return `<label class="setting"><span class="grow">${label}</span><input type="checkbox" data-pref="${key}" ${state[key]?'checked':''}></label>`;}
function profile() {
  return `<div class="setupHeading"><h1>My plan</h1><p>${safe(plan(state.plan).name)} · ${safe(term().name)}</p></div>
    <div class="lightBox profileBalance"><span>WatCard balance</span><b>${money(state.balance)}</b>${button('edit','Edit plan or balance','textBtn')}</div>
    <button type="button" data-act="accounts" class="fieldBtn">${icon('card')}<span>WatCard account</span>${icon('right',16)}</button>
    <div class="section"><h2>Dining days</h2></div>${setting('weekends','Exclude weekends')}${setting('holidays','Exclude university holidays')}
    <div class="formGroup"><label for="meals">Purchases per dining day</label><select id="meals">${[1,2,3,4].map(n=>`<option ${n===state.meals?'selected':''}>${n}</option>`).join('')}</select></div>
    <div class="section"><h2>Food preferences</h2></div>${setting('vegan','Vegan picks')}${setting('vegetarian','Vegetarian picks')}${setting('mild','Avoid spicy dishes')}
    <p class="fine">Vegan picks use Waterloo’s vegan menu label. Vegetarian picks include vegan dishes. Ask staff about allergens.</p>
    ${button('sources','Sources and photo credits','secondary spaced')}${button('schools','Explore other campuses','textBtn spaced')}`;
}
function spending() {
  const currentDays=days(), spent=daySpending(state,today,'watcard').cents;
  const target=currentDays[0]===today ? Math.ceil((state.balance+spent)/currentDays.length) : null;
  return spendingView(state,today,spendingRange,target,journalQuery,canSyncWatCard);
}
function historyDates(termId,range) {
  const selected=spendingPeriod(today,range,termId);
  const full=spendingPeriod(today,'term',termId);
  if (!full.days || (range!=='term' && full.end < selected.start)) return selected.days ? selected : spendingPeriod(today,30,termId);
  const rolling=spendingPeriod(today,30,termId);
  return {start:full.start<rolling.start ? full.start : rolling.start,end:range==='term' ? full.end : today};
}
function openMealEditor(entry, previousMeal) {
  editingMeal=entry || null;
  showSheet(entry?'Edit meal':previousMeal?'Log this meal again':'Log a meal',mealForm(today,entry,previousMeal));
  if (stage==='nutrition') {
    $('mealNutrition').open=true;
    if (entry) {
      $('portion').focus({preventScroll:true});
      $('mealNutrition').scrollIntoView({block:'start'});
      return;
    }
  }
  if (previousMeal) syncMealFormDate($('mealEntry'),today);
  $(previousMeal?'mealCost':'mealName')?.focus({preventScroll:true});
}
function getMapModel() {
  const places=[];
  for (const venue of waterloo.venues) {
    const code=venueBuildingCodes[venue.id], building=campusBuildings[code];
    if (!building) continue;
    const service=venueService(venue,today,clock);
    places.push({id:venue.id,name:venue.name,buildingCode:code,lat:building.lat,lng:building.lng,
      open:service.state==='open',statusLabel:service.label});
  }
  const allocation=budget().find(day=>day.date===today);
  const remaining=Math.max(0,state.meals-daySpending(state,today,'watcard').count);
  const cap=allocation && remaining ? Math.floor(allocation.cents/remaining) : null;
  const choices=nearbyMeals(places,cards(today,clock).filter(matches),mapOrigin,cap,charge);
  return {venues:places,origin:mapOrigin,locating,locationMessage,mobile:hasMobileLocation(navigator,location),
    clockLabel:`${dateLabel(today)} · ${clock.time}`,today,budgetLabel:cap===null?'':`${money(cap)} per purchase`,
    emptyMessage:!places.some(v=>v.open)?'No mapped dining venues are confirmed open right now.'
      :!allocation?'Today is outside your planned dining days. Browse the campus venues on the map.'
      :!remaining?'Today’s planned purchases are recorded. You can still browse campus venues.'
      :!cap?'No meal funds are available for another purchase today.'
      :'No listed dishes match your budget and preferences at open campus venues.',
    meals:choices.map(({item,venue,cents,distance})=>{
      const photo=foodPhoto(item);
      return {item,name:item.name,venueId:venue.id,buildingCode:venue.buildingCode,distance,
        priceLabel:cents===null?'Counter price':`${money(cents)} est.`,photo:photo?`assets/photos/${photo.file}.webp`:null};
    })
  };
}

function clearMapLocation() {
  mapRequest++;mapOrigin=null;locationMessage='';locating=false;
}

async function locateForDining() {
  if(stage!=='map' || locating || !hasMobileLocation(navigator,location))return;
  const request=++mapRequest;
  locating=true;locationMessage='Finding your location…';
  // Start on the tap itself so native permission prompts have user activation.
  try {
    const pendingFix=requestDeviceLocation();
    render();
    const fix=campusFix(await pendingFix,campusBounds);
    if(stage!=='map' || request!==mapRequest)return;
    mapOrigin=fix.origin;
    locationMessage=fix.message;
  } catch(error) {
    if(stage!=='map' || request!==mapRequest)return;
    mapOrigin=null;
    locationMessage=error?.code===1?'Location permission is off. Choose a building to find nearby food.'
      :error?.code===3?'Location timed out. Try again or choose a building.'
      :'Location unavailable. Choose a campus building.';
  } finally {
    if(stage==='map' && request===mapRequest){locating=false;render();}
  }
}

function displayMap(model) {
  mountCampusMap(model,{
    onLocate:locateForDining,
    onClearLocation(){clearMapLocation();render();},
    onOrigin(code){
      const building=campusBuildings[code];
      if(!building)return;
      clearMapLocation();
      mapOrigin={lat:building.lat,lng:building.lng,buildingCode:building.code,label:building.name};
      render();
    },
    onMeal(index){const meal=model.meals[index];if(meal)detail(meal.item);},
    onVenue(id){
      if(!model.venues.some(v=>v.id===id))return;
      venueFilter=id;menuQuery='';browseDate='';openOnly=true;go('menu');
    }
  });
}

function replacePage(markup) {
  const main=$('main'), active=document.activeElement;
  const field=active?.closest('.foodSearch');
  if (field?.parentNode===main) {
    const next=document.createElement('template');
    next.innerHTML=markup;
    const replacement=next.content.getElementById(active.id)?.closest('.foodSearch');
    if (replacement?.parentNode===next.content) {
      // A feed or storage event may arrive mid-word. Keep the focused field and mobile keyboard mounted.
      while (field.previousSibling) field.previousSibling.remove();
      while (field.nextSibling) field.nextSibling.remove();
      while (replacement.previousSibling) field.before(next.content.firstChild);
      while (replacement.nextSibling) main.append(replacement.nextSibling);
      return;
    }
  }
  main.innerHTML=markup;
}
function render(){
  theme();activeItems=[];
  const views={school:schoolView,preview,plans,balance:balanceScreen,today:todayView,menu:menuView,spending,profile,
    nutrition:()=>nutritionView(state,today,nutritionRange)};
  if(mapMounted){unmountCampusMap(stage!=='map');mapMounted=false;}
  if(stage==='map'){
    const model=getMapModel();
    $('main').innerHTML=campusMapView(model);
    displayMap(model);mapMounted=true;
  } else replacePage(views[stage]());
  $('nav').innerHTML=!$('planShortcut').hidden?[['today','tray','Serving'],['menu','menu','Menu'],['map','pin','Map'],['spending','chart','Spending'],['nutrition','leaf','Nutrition']].map(([key,i,label])=>`<button ${stage===key?'aria-current="page"':''} data-act="${key}">${icon(i,21)}${label}</button>`).join(''):'';
  if(['today','menu','map'].includes(stage)&&!attempted.has(menuDate()))queueMicrotask(()=>refreshMenu(false));
}
async function refreshMenu(force) {
  const date=menuDate();
  if(pending.has(date)||(!force&&attempted.has(date)))return;
  attempted.set(date,true);pending.set(date,true);statusText.set(date,'Checking the university’s dated menu…');
  if(stage==='menu')render();
  try{
    const records=await fetchDailyMenu(date,{signal:AbortSignal.timeout(12000)});
    if(!Array.isArray(records))throw new Error('Menu unavailable');
    liveItems.set(date,records);statusText.set(date,`Waterloo menu · ${dateLabel(date)}`);
  }catch{statusText.set(date,liveItems.has(date)||waterloo.dailySnapshot?.[date]?`Offline menu · ${dateLabel(date)}`:'Waterloo’s dated menu is unavailable.');}
  finally{pending.delete(date);if(['today','menu','map'].includes(stage)&&date===menuDate()&&!$('sheet').open)render();}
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
  const allocation=budget().find(d=>d.date===day);
  const service=venueService(loc,day,clock);
  const photo=foodPhoto(item);
  const canRecord=day===today && allocation;
  showSheet(item.name,`${photo?`<figure class="detailPhoto"><img src="assets/photos/${photo.file}.webp" alt=""><figcaption>${photo.caption}</figcaption></figure>`:""}<p>${safe(loc?.name)} · ${safe(loc?.location)}</p>${item.station?`<p class="fine">${safe(item.station)}</p>`:''}
  <div class="infoLine">${icon('clock',18)}<span id="itemHours">${dateLabel(day)} · ${safe(service.label)}</span></div>
  <div class="lightBox">${cost==null?`<label for="posted">Posted food price (CAD, before tax)</label><input class="input" id="posted" inputmode="decimal" placeholder="Enter menu price">`:`<div class="line"><span>Published menu price</span><b>${money(Math.round(item.price*100))}</b></div>`}
  <div class="line"><span>Estimated WatCard debit</span><b id="debit">${cost==null?'—':money(cost)}</b></div>
  ${canRecord?`<div class="formGroup"><label for="receiptDebit">Confirm WatCard debit (CAD)</label><input class="input" id="receiptDebit" inputmode="decimal" aria-describedby="receiptHint" placeholder="Enter receipt amount"><small id="receiptHint">Use the estimate or enter the amount on your receipt.</small><p class="error" id="receiptError" role="status"></p></div>`:''}
  <div class="line"><span>Day’s allocation after purchase</span><b id="afterDay">—</b></div>
  <div class="line"><span>Meal balance after purchase</span><b id="after">—</b></div></div>
  <p class="fine">${safe(item.spice==='likely-mild'?'Likely mild, based on description. ':item.spice==='spicy'?'Spicy. ':'Spice level unconfirmed. ')}${source(item.source||loc?.url,'University listing')}</p>
  ${canRecord?button('log','Record this purchase','primary spaced'):`<p class="notice">${day===today?'Today is outside your planned dining days.':'Preview for '+dateLabel(day)+'.'}</p>`}`);
  const receipt=$('receiptDebit'), posted=$('posted');
  let receiptEdited=false;
  function quote(){
    const estimate=cost??mealFundDebit(plan(state.plan),parseMoney(posted?.value??''));
    $('debit').textContent=estimate==null?'—':money(estimate);
    if(receipt && !receiptEdited)receipt.value=estimate==null?'':(estimate/100).toFixed(2);
    const n=receipt?parseMoney(receipt.value):estimate;
    $('after').textContent=n==null?'—':money(state.balance-n);
    $('afterDay').textContent=n==null||!allocation?'—':money(allocation.cents-n);
    const log=document.querySelector('[data-act="log"]');
    if(log){
      log.disabled=n===null||n<=0||n>state.balance;
      log.dataset.cents=n??'';
      $('receiptError').textContent=n>state.balance?'This exceeds your meal balance.':receipt.value && (n==null||n<=0)?'Enter a positive debit with up to two decimal places.':'';
    }
  }
  if(posted)posted.oninput=quote;
  if(receipt)receipt.oninput=()=>{receiptEdited=true;quote();};
  quote();
}
function showSources(){
  showSheet('About DailyServing',`<p>An independent student project inspired by BudgetSmart. Your balance stays on this device.</p>
    ${selectedSchool?.id==='waterloo'?'<figure class="sealPhoto"><img src="assets/photos/waterloo-seal.webp" alt="Gold University of Waterloo seal embossed on a dark cover"><figcaption>University of Waterloo seal</figcaption></figure>':''}
    <div class="section"><h2>Waterloo sources</h2></div>
    ${[[waterloo.sources.plans,'Traditional residence plans'],[waterloo.sources.suitePlans,'Suite residence plans'],[waterloo.sources.offCampusPlans,'Off-campus plans'],[waterloo.sources.planTerms,'Meal plan terms'],[waterloo.sources.prices,'Value Picks and prices'],[waterloo.sources.hours,'Locations and opening hours'],[waterloo.sources.menu,'Daily residence menus'],[waterloo.sources.exams,'Final examination dates']].map(([url,title])=>`<p>${source(url,title)}</p>`).join('')}
    <p class="note">${source(schoolDirectorySource,'Canadian school directory')}</p>
    <details><summary>Image credits and licenses</summary>${credits()}</details>`);
}
function navigateBack(){
  if($('sheet').open){$('sheet').close();return true;}
  if(stage==='balance'){go('plans');return true;}
  if(stage==='plans'||stage==='preview'){selectedSchool=state.done?uw:null;go(state.done?'profile':'school');return true;}
  if(['profile','spending','menu','map','nutrition'].includes(stage)){go('today');return true;}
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

  if (node.dataset.nutritionRange || node.dataset.pick) {
    if (node.dataset.pick) pickMode=node.dataset.pick;
    else nutritionRange=Number(node.dataset.nutritionRange);
    render();
    document.querySelector(node.dataset.pick ? '.pickModes [aria-pressed=true]' : '[data-nutrition-range][aria-pressed=true]')?.focus({preventScroll:true});
    return;
  }
  if (node.dataset.range) {
    spendingRange=node.dataset.range==='term'?'term':Number(node.dataset.range)===30?30:7;render();
    document.querySelector('[data-range="'+spendingRange+'"]')?.focus();
    return;
  }
  if (node.dataset.mealId) {
    const entry=state.entries.find(row=>row.id===node.dataset.mealId);
    if (entry) openMealEditor(entry);
    return;
  }
  if (node.id==='clearMenuQuery' || node.id==='clearJournalQuery') {
    const field=$(node.id==='clearMenuQuery'?'menuQuery':'journalQuery');
    field.value='';updateSearchResults(field);field.focus({preventScroll:true});return;
  }
  const a=node.dataset.act;
  if(a)e.preventDefault();
  if(node.id==='headerAction'||a==='sources'){showSources();return;}
  switch(a){
    case 'syncPurchases':
    case 'accounts':
      showSheet('WatCard account','<div id="campusAccounts" class="campusAccounts"></div>');
      openCampusAccounts($('campusAccounts'),{read,persistProfile,historyRange:historyDates(state.term,a==='syncPurchases'?spendingRange:'term'),onSaved(message,destination='spending'){go(destination);toast(message);}});
      break;
    case 'watcardBalance':
      showSheet('Use my WatCard','<div id="setupWatCard" class="campusAccounts"></div>');
      openSetupWatCardBalance($('setupWatCard'),historyDates($('term').value,'term'),(cents,page) => {
        setupHistory=page;
        $('sheet').close();
        if (cents!==null) $('balance').value = (cents / 100).toFixed(2);
        $('balance').focus();
        toast(cents===null?'Enter your balance. Your purchases will be saved with your plan.':'Your purchases will be saved with your plan.');
      });
      break;
    case 'broadenMenu':
      menuQuery='';venueFilter='';openOnly=false;render();$('menuQuery').focus({preventScroll:true});break;
    case 'clearNutrition':
      $('portion').value='';
      fillPortion(node.form);
      break;
    case 'dayMenu':
      browseDate=menuDate();openOnly=false;venueFilter='';menuQuery='';go('menu');break;
    case 'addMeal':openMealEditor();break;
    case 'repeatMeal':
      if (editingMeal) openMealEditor(null,editingMeal);
      break;
    case 'removeMeal':{
      const entry=editingMeal;
      if (!entry || entry.id!==node.dataset.id) break;
      const balanceNote=entry.deduct && entry.cents ? `Your planner balance will increase by ${money(entry.cents)}.` : 'Your balance will stay the same.';
      showSheet('Remove this meal?',`<p>${safe(entry.name)} · ${dateLabel(entry.date)}</p><p class="sub">${balanceNote}</p>${button('confirmRemoval','Remove meal')}${button('keepMeal','Keep meal','secondary spaced')}`);
      break;
    }
    case 'keepMeal':if(editingMeal)openMealEditor(editingMeal);break;
    case 'confirmRemoval':{
      const entry=editingMeal;
      if (!entry) break;
      submitChange(node,p=>{checkEntry(p,entry);return removeMeal(p,entry.id);},()=>{
        editingMeal=null;$('sheet').close();render();toast('Meal removed.');
      });break;
    }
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
    case 'menu':
      if(stage!=='menu'){browseDate='';openOnly=true;}
      go('menu');break;
    case 'menuToday':browseDate='';openOnly=true;render();break;
    case 'balance':case 'today':case 'map':case 'spending':case 'nutrition':case 'profile':go(a);break;
    case 'sample':$('balance').value='240.00';$('balance').focus();break;
    case 'refresh':refreshMenu(true);break;
    case 'log':{
      const cents=Number(node.dataset.cents), date=campusDate();
      if(!activeItem || !Number.isSafeInteger(cents) || cents<=0 || menuDate()!==date) return;
      const receipt={id:node.dataset.receiptId??=mealId(),name:activeItem.name,
        location:venue(activeItem.venueId)?.name||'',date,cents,deduct:true,plan:state.plan,term:state.term};
      submitChange(node,p=>{
        if(p.plan!==receipt.plan || p.term!==receipt.term) throw new Error('Your plan changed. Reopen this dish before recording it.');
        return addMeal(p,receipt,date);
      },()=>{$('sheet').close();render();toast(`${money(cents)} added to Spending.`);},$('receiptError'));
      break;
    }
  }
});
function updateSearchResults(field) {
  if (field.id==='menuQuery') {
    menuQuery=field.value;
    activeItems=[];
    const results=menuResults(menuDate());
    $('menuResults').innerHTML=results.html;
    $('menuCount').textContent=results.status;
    $('clearMenuQuery').hidden=!menuQuery;
  } else if (field.id==='journalQuery') {
    journalQuery=field.value;
    const results=journalResults(state,today,journalQuery,spendingPeriod(today,spendingRange,state.term));
    $('journalResults').innerHTML=results.html;
    $('journalCount').textContent=results.status;
    $('clearJournalQuery').hidden=!journalQuery;
  }
}
document.addEventListener('input',e=>{
  if (e.target.form?.id==='mealEntry' && nutrients.includes(e.target.name)) {
    $('portion').value='';
    $('mealNutrition').querySelector('summary').textContent='Nutrition · your values';
  }
  if(e.target.id==='q'){schoolLimit=40;updateSchools();}
  else if (e.target.type==='search') updateSearchResults(e.target);
  else if (e.target.id==='mealName' && e.target.value.trim() && !e.target.form.dataset.diningTouched) {
    const dining=e.target.form.elements.namedItem('dining');
    if (dining) dining.checked=true;
  }
});
document.addEventListener('change',e=>{
  const el=e.target;
  if(el.id==='portion') fillPortion(el.form);
  if (el.name==='dining' && el.form?.id==='mealEntry') el.form.dataset.diningTouched='yes';
  if(el.id==='planFamily'){
    const choices=waterloo.plans.filter(p=>p.family===el.value);
    const tier=plan().tier;
    selectedPlan=(choices.find(p=>p.tier===tier)||choices[0]).id;
    render();$('planFamily').focus();
  }
  if (['mealDate','mealDeduct','mealPayment'].includes(el.id)) syncMealFormDate(el.form,today,el);
  if(el.dataset.pref || el.id==='meals') {
    const key=el.dataset.pref || 'meals', value=el.dataset.pref ? el.checked : Number(el.value);
    persistProfile(p=>({...p,[key]:value})).then(()=>{selectedDate='';toast('Preferences saved.');}).catch(err=>{render();toast(err.message);});
  }
  if(el.id==='venue'){venueFilter=el.value;render();$('venue').focus({preventScroll:true});}
  if(el.id==='menuDay'){
    if(el.validity.valid)browseDate=el.value===today?'':el.value;
    render();$('menuDay').focus({preventScroll:true});
  }
  if(el.id==='openOnly'){openOnly=el.checked;render();$('openOnly').focus({preventScroll:true});}
  if(el.id==='viewDay'){selectedDate=el.value;render();}
});
document.addEventListener('submit',e=>{
  const form=e.target;
  if (form.id==='mealEntry') {
    e.preventDefault();
    const original=editingMeal, error=$('mealError'), control=form.querySelector('[type=submit]');
    let receipt;
    try {receipt=readMealForm(form);}
    catch(err){error.textContent=err.message;return;}
    const date=campusDate(), id=form.dataset.newId??=mealId();
    submitChange(control,p=>{
      if(!original || receipt.date!==original.date || receipt.payment!==(original.payment||'watcard')) {
        const recordedTerm=terms.find(t=>receipt.date>=t.start && receipt.date<=t.end);
        receipt.term=recordedTerm?.id ?? null;
        receipt.plan=receipt.payment==='watcard' && receipt.date===date && receipt.term===p.term ? p.plan : null;
      }
      if(!original) return addMeal(p,{...receipt,id},date);
      checkEntry(p,original);return editMeal(p,original.id,receipt,date);
    },()=>{editingMeal=null;$('sheet').close();render();toast(original?'Meal updated.':'Meal added.');},error);
    return;
  }
  if(form.id!=='setup')return;e.preventDefault();
  const value=parseMoney($('balance').value);
  if(value===null){$('formError').textContent='Enter zero or more, with up to two decimal places.';return;}
  const newTerm=$('term').value,newPlan=selectedPlan;
  submitChange(form.querySelector('[type=submit]'),p=>{
    if(setupBaseline && Object.keys(setupBaseline).some(k=>setupBaseline[k]!==p[k])) throw new Error('Your balance or plan changed in another window. Go back and reopen the balance step.');
    const changed=p.balance!==value || p.plan!==newPlan || p.term!==newTerm;
    const next={...(changed?rebaseMealBalance(p,value):p),done:true,plan:newPlan,term:newTerm};
    return setupHistory ? saveCardHistory(next,setupHistory,campusDate()) : next;
  },()=>{selectedDate='';go(setupHistory?'spending':'today');syncSchedule();},$('formError'));
});
$('sheet').addEventListener('click',e=>{if(e.target===$('sheet'))$('sheet').close();});
async function syncSchedule(){
  try{
    await refreshWaterlooSchedule(today,{signal:AbortSignal.timeout(12000)});
    if(['today','menu','map'].includes(stage)&&!$('sheet').open)render();
  } catch { /* The bundled official calendar and venue hours remain available offline. */ }
}
function checkDay(){
  const previous=clock;
  clock=campusClock();
  if(clock.date!==today){
    today=clock.date;selectedDate='';browseDate='';openOnly=true;
    attempted.clear();liveItems.clear();statusText.clear();
    if($('mealEntry')) $('mealDate').max=today;
    else if($('sheet').open)$('sheet').close();
    if(state.done){render();syncSchedule();}
    return;
  }
  if(previous.minute===clock.minute || !['today','menu','map'].includes(stage) || menuDate()!==today)return;
  if($('campusTime'))$('campusTime').textContent=clock.time;
  const mapTime=document.querySelector('[data-map-clock]');
  if(mapTime)mapTime.textContent=`${dateLabel(today)} · ${clock.time}`;
  if($('itemHours') && $('sheet').open && activeItem){
    $('itemHours').textContent=dateLabel(today)+' · '+venueService(activeItem.venueId,today,clock).label;
  }
  const boundary=waterloo.venues.some(v=>venueService(v,today,previous).label!==venueService(v,today,clock).label);
  if(boundary)render();
}
window.addEventListener('dailyserving:back',e=>{if(navigateBack())e.preventDefault();});
window.addEventListener('focus',checkDay);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkDay();});
function tick(){checkDay();setTimeout(tick,60000-Date.now()%60000);}
setTimeout(tick,60000-Date.now()%60000);
window.addEventListener('storage',e=>{
  if(e.key!==settingsKey && e.key!==null)return;
  state=read();
  if(!state.done){selectedSchool=null;selectedPlan=state.plan;go('school');return;}
  if(['plans','balance'].includes(stage))return;
  if(stage==='school'||stage==='preview'){selectedSchool=uw;selectedPlan=state.plan;go('today');return;}
  selectedPlan=state.plan;render();
});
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

