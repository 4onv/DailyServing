import './vendor/leaflet/leaflet.js';
import { campusBuildings, campusBounds } from './campus-data.js';
import { campusFeatures } from './campus-basemap.js';
import { icon } from './icons.js';

const L = globalThis.L;
const buildings = Object.values(campusBuildings);
const escapes = {'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'};
const escape = value => String(value ?? '').replace(/[&<>"']/g, character => escapes[character]);
const point = building => [building.lat, building.lng];
const campusCenter = [43.4712, -80.5452];
const startingZoom = 16;
const symbols = {
  locate: '<circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2" fill="currentColor"/><path d="M12 2v4m0 12v4M2 12h4m12 0h4"/>',
  extent: '<path d="M4 9V4h5m6 0h5v5m0 6v5h-5M9 20H4v-5"/>'
};
const mapIcon = (name, size=18) => '<svg width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+symbols[name]+'</svg>';

let map, observer, model, callbacks, labels;
let selectedCode = '', selectedVenueId = '', query = '', expanded = false;
let savedView = null, lastOrigin = '', searchFocus = false, resetCamera = false;
let byBuilding = new Map();
const find = id => document.getElementById(id);
const distanceLabel = meters => meters < 1000 ? Math.round(meters / 10) * 10+' m' : (meters / 1000).toFixed(1)+' km';

function mealRows(data) {
  if (!data.meals.length) return '<p class="mapEmpty">'+escape(data.emptyMessage || 'No campus dishes match right now.')+'</p>';
  const outlets = new Map(data.venues.map(v => [v.id, v]));
  const visible = expanded ? data.meals : data.meals.slice(0,4);
  const rows = visible.map((meal,i) => {
    const venue = outlets.get(meal.venueId);
    const distance = Number.isFinite(meal.distance) ? distanceLabel(meal.distance) : '';
    const image = /^assets\/photos\/[\w-]+\.webp$/.test(meal.photo || '') ? '<img src="'+escape(meal.photo)+'" alt="" loading="lazy">' : '';
    return '<button type="button" class="mapMeal'+(meal.priceLabel==='Counter price'?' counterPrice':'')+'" data-map-meal="'+i+'">'+image+
      '<span class="mapMealText"><strong>'+escape(meal.name)+'</strong><small>'+escape([venue?.name,meal.buildingCode].filter(Boolean).join(' · '))+'</small></span>'+
      '<span class="mapMealValue"><b>'+escape(meal.priceLabel)+'</b>'+(distance?'<small>'+distance+'</small>':'')+'</span></button>';
  }).join('');
  const more = data.meals.length > 4 ? '<button type="button" class="textBtn moreMapMeals" id="mapMoreMeals" aria-expanded="'+expanded+'">'+(expanded?'Show fewer meals':'See all '+data.meals.length+' meals')+'</button>' : '';
  return rows + more;
}

export function campusMapView(data) {
  const origin = data.origin;
  const startOptions = buildings.slice().sort((a,b)=>a.code.localeCompare(b.code,undefined,{numeric:true})).map(b=>
    '<option value="'+escape(b.code)+'"'+(b.code===origin?.buildingCode?' selected':'')+'>'+escape(b.code+' · '+b.name)+'</option>').join('');
  const usingFix = origin && !origin.buildingCode;
  const locate = data.mobile ? '<button type="button" class="mapLocate" id="mapLocate"'+(data.locating?' disabled':'')+'>'+mapIcon('locate',16)+
    (data.locating?'Locating…':usingFix?'Update location':'Use my location')+'</button>' : '';
  return '<section id="campusMapView"><div class="campusMapHeading"><h1>Campus map</h1>'+
    (data.clockLabel?'<span data-map-clock>'+escape(data.clockLabel)+'</span>':'')+'</div>'+
    '<div class="mapStage"><div class="mapSearch"><label for="campusMapSearch" class="mapSr">Search campus buildings and dining outlets</label>'+icon('search',17)+
    '<input type="search" id="campusMapSearch" value="'+escape(query)+'" autocomplete="off" placeholder="Find a building or food outlet" aria-controls="mapSearchResults"><div id="mapSearchResults" hidden></div></div>'+
    '<div class="campusCanvas"><div id="campusMapCanvas" role="region" aria-label="Interactive University of Waterloo campus dining map"></div>'+
    '<button id="mapExtent" class="mapExtent" type="button" aria-label="Show all campus dining buildings" title="Show all campus dining buildings">'+mapIcon('extent')+'</button>'+
    '<div class="mapNorth" aria-hidden="true"><span>▲</span>N</div></div>'+
    '<div class="campusMapCredit"><span>'+icon('menu',12)+' Dining</span><small>© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a> · <a href="https://uwaterloo.ca/map/" target="_blank" rel="noopener">Official map</a></small></div>'+
    '<div id="mapSelection" aria-live="polite"></div></div>'+
    '<div class="mapOriginRow"><div class="mapOriginField"><label for="mapOrigin">Starting point</label><select id="mapOrigin"><option value="">'+(usingFix?'Your location':'Choose a building')+'</option>'+startOptions+'</select></div>'+locate+'</div>'+
    (data.locationMessage || usingFix?'<div class="mapStatusRow"><p class="mapStatus" role="status">'+escape(data.locationMessage)+'</p>'+(usingFix?'<button type="button" id="mapClear" class="textBtn">Clear location</button>':'')+'</div>':'')+
    '<div class="mapMealsHeader"><h2>'+(origin?'Food nearby':'Campus food')+'</h2>'+(data.budgetLabel?'<span>'+escape(data.budgetLabel)+'</span>':'')+'</div>'+
    '<p class="mapMealsContext">'+(origin?'Open now · Straight-line distance to each building.':'Open now. Pick a starting point to sort by distance.')+'</p>'+
    '<div id="mapMeals">'+mealRows(data)+'</div></section>';
}

const featureStyles = {
  green: { color:'#b7d0aa', weight:0.6, fillColor:'#cbddbd', fillOpacity:1 },
  water: { color:'#89b7c5', weight:1, fillColor:'#9accd9', fillOpacity:1 },
  road: { color:'#fffdf6', opacity:1, weight:5.5 },
  rail: { color:'#929b98', opacity:.9, weight:1.6, dashArray:'5 4' },
  path: { color:'#fdf9e6', opacity:1, weight:1.8 },
  building: { color:'#aaa596', weight:0.85, fillColor:'#d5cdbb', fillOpacity:1 }
};

function drawLandscape() {
  const grouped = new Map(Object.keys(featureStyles).map(kind => [kind,[]]));
  for (const f of campusFeatures.features) grouped.get(f.properties.kind)?.push(f);
  const renderer=L.canvas({padding:0.3});
  for (const kind of ['green','water','road','path','rail','building']) {
    if (kind==='road') L.geoJSON(grouped.get(kind),{interactive:false,renderer,style:{color:'#c8c6b6',weight:7,opacity:1}}).addTo(map);
    L.geoJSON(grouped.get(kind),{interactive:false,renderer,style:featureStyles[kind]}).addTo(map);
  }
}

function showSelection(code, venueId='', focus=true) {
  const b=campusBuildings[code];
  if (!b) return;
  selectedCode=code; selectedVenueId=venueId;
  if (focus) map.setView(point(b),Math.max(map.getZoom(),17),{animate:false});
  drawPins(); drawSelection();
}

function drawSelection() {
  const panel=find('mapSelection');
  const b=campusBuildings[selectedCode];
  if (!b) {panel.innerHTML='';return;}
  const outlets=(byBuilding.get(b.code)||[]).slice().sort((a,b)=>Number(b.id===selectedVenueId)-Number(a.id===selectedVenueId));
  panel.innerHTML='<div class="selectedBuilding"><div><span class="buildingCode">'+escape(b.code)+'</span><h2>'+escape(b.name)+'</h2></div>'+
    '<button type="button" class="mapDismiss" aria-label="Close building details" id="mapDismiss">'+icon('close',17)+'</button></div>'+
    outlets.map(v=>'<button class="mapOutlet" type="button" data-map-venue="'+escape(v.id)+'"><span><strong>'+escape(v.name)+'</strong><small>'+escape(v.statusLabel)+'</small></span>'+icon('right',15)+'</button>').join('')+
    '<button type="button" class="textBtn mapStartHere" id="mapStartHere">'+mapIcon('locate',15)+'Start here</button>';
}

function drawPins() {
  if (!map || !labels) return;
  labels.clearLayers();
  const zoom=map.getZoom(), bounds=map.getBounds().pad(.15);
  const occupied=[];
  function collides(box) {
    return occupied.some(([x,y,w,h])=>Math.abs(x-box[0])*2<w+box[2]+4 && Math.abs(y-box[1])*2<h+box[3]+4);
  }
  const visible=buildings.filter(b=>bounds.contains(point(b))).sort((a,b)=>
    Number(b.code===selectedCode)-Number(a.code===selectedCode) ||
    Number(byBuilding.has(b.code))-Number(byBuilding.has(a.code)) || a.code.localeCompare(b.code));
  for (const b of visible) {
    const venues=byBuilding.get(b.code), selected=b.code===selectedCode;
    const p=map.latLngToContainerPoint(point(b));
    const w=Math.max(28,8+b.code.length*6);
    const shape=[p.x,p.y,w,venues?30:14];
    if (!selected && !venues && (zoom<15.5 || collides(shape))) continue;
    const compact=venues && !selected && collides(shape);
    if (!compact) occupied.push(shape);
    const klass=venues?' diningPin'+(venues.some(v=>v.open)?' openPin':''):' buildingPin';
    const glyph=venues?icon('menu',13):'';
    const label=compact?'':'<span>'+escape(b.code)+'</span>';
    const size=venues?[Math.max(w,25),compact?24:35]:[w,16];
    const marker=L.marker(point(b),{keyboard:true,title:b.code+' · '+b.name,alt:b.name,autoPanOnFocus:false,
      zIndexOffset:selected?1500:venues?500:0,
      icon:L.divIcon({className:'mapPin'+klass+(selected?' activePin':'')+(compact?' compactPin':''),html:glyph+label,iconSize:size,iconAnchor:[size[0]/2,size[1]/2]})});
    marker.on('click',()=>showSelection(b.code)).addTo(labels);
  }
}

function searchResults() {
  const results=find('mapSearchResults');
  const term=query.trim().toLowerCase();
  if (!term || !searchFocus) {results.hidden=true;results.innerHTML='';return;}
  const hits=buildings.map(b=>({name:b.name,code:b.code,venue:''}))
    .concat(model.venues.map(v=>({name:v.name,code:v.buildingCode,venue:v.id})))
    .filter(x=>campusBuildings[x.code] && (x.name+' '+x.code).toLowerCase().includes(term))
    .sort((a,b)=>Number(b.code.toLowerCase()===term)-Number(a.code.toLowerCase()===term)||
      Number(b.name.toLowerCase().startsWith(term))-Number(a.name.toLowerCase().startsWith(term))||a.name.localeCompare(b.name));
  results.hidden=false;
  results.innerHTML=hits.slice(0,10).map(h=>'<button type="button" data-map-result="'+escape(h.code)+'" data-outlet="'+escape(h.venue)+'">'+icon(h.venue?'menu':'pin',16)+
    '<span>'+escape(h.name)+'</span><small>'+escape(h.code)+'</small></button>').join('')||'<p>No matching buildings or outlets.</p>';
}

function drawOrigin(origin) {
  if (!origin || !L.latLngBounds(campusBounds).contains(point(origin))) return;
  const here=point(origin), gps=!origin.buildingCode;
  if(gps && Number.isFinite(origin.accuracy) && origin.accuracy>0) L.circle(here,{
    radius:origin.accuracy,interactive:false,weight:1,color:'#2879a7',fillColor:'#68acd1',fillOpacity:.16
  }).addTo(map);
  L.circleMarker(here,{radius:7,weight:3,color:'#fff',fillColor:gps?'#1676bb':'#323d56',fillOpacity:1,interactive:false,pane:'markerPane'}).addTo(map);
  L.circleMarker(here,{radius:3,weight:0,fillColor:'#fff',fillOpacity:1,interactive:false,pane:'markerPane'}).addTo(map);
}

export function mountCampusMap(data, handlers) {
  model=data; callbacks=handlers;
  const root=find('campusMapView'), search=find('campusMapSearch');
  if (!root) return;
  byBuilding=new Map();
  for (const venue of data.venues) {
    if (!campusBuildings[venue.buildingCode]) continue;
    if (!byBuilding.has(venue.buildingCode)) byBuilding.set(venue.buildingCode,[]);
    byBuilding.get(venue.buildingCode).push(venue);
  }
  const bound=L.latLngBounds(campusBounds);
  const originKey=data.origin?[data.origin.lat,data.origin.lng,data.origin.buildingCode].join('|'):'';
  const newOrigin=originKey && originKey!==lastOrigin && bound.contains(point(data.origin));
  const camera=newOrigin?{center:point(data.origin),zoom:17}:savedView||{center:campusCenter,zoom:startingZoom};
  lastOrigin=originKey;
  map=L.map(find('campusMapCanvas'),{...camera,maxBounds:bound,maxBoundsViscosity:1,minZoom:14.5,maxZoom:19,
    scrollWheelZoom:false,zoomSnap:.5,zoomDelta:.5,attributionControl:false,zoomAnimation:false,fadeAnimation:false,markerZoomAnimation:false});
  drawLandscape();
  labels=L.layerGroup().addTo(map);
  drawPins();drawOrigin(data.origin);drawSelection();
  map.on('moveend',drawPins);
  L.control.scale({position:'bottomleft',metric:true,imperial:false,maxWidth:75}).addTo(map);
  observer=new ResizeObserver(()=>map?.invalidateSize({pan:false}));
  observer.observe(find('campusMapCanvas'));
  find('mapExtent').onclick=()=>{
    const pts=[...byBuilding.keys()].map(code=>point(campusBuildings[code]));
    if(pts.length)map.fitBounds(pts,{padding:[18,24],maxZoom:17,animate:false});
    else map.setView(campusCenter,startingZoom);
  };
  find('mapOrigin').onchange=event=>{
    const code=event.target.value;
    selectedCode='';selectedVenueId='';
    if (code) callbacks.onOrigin(code);
    else {resetCamera=true; callbacks.onClearLocation?.();}
  };
  if (find('mapLocate')) find('mapLocate').onclick=()=>callbacks.onLocate();
  if(find('mapClear')) find('mapClear').onclick=()=>{resetCamera=true; callbacks.onClearLocation?.();};
  search.oninput=()=>{query=search.value;searchFocus=true;searchResults();};
  search.onfocus=()=>{searchFocus=true;searchResults();};
  root.onfocusout=event=>{
    if (!event.relatedTarget?.closest('.mapSearch')) {searchFocus=false;searchResults();}
  };
  search.onkeydown=event=>{
    if(event.key==='Escape'){query='';search.value='';searchResults();}
    if(event.key==='ArrowDown' || event.key==='Enter'){
      const first=find('mapSearchResults').querySelector('button');
      if(first){event.preventDefault();if(event.key==='Enter')first.click();else first.focus();}
    }
  };
  root.onclick=event=>{
    const button=event.target.closest('button');
    if (!button) return;
    if(button.dataset.mapResult){
      const code=button.dataset.mapResult, venue=button.dataset.outlet;
      query='';search.value='';searchFocus=false;searchResults();showSelection(code,venue);
      find('mapDismiss').focus({preventScroll:true});
    } else if(button.id==='mapDismiss'){
      selectedCode='';selectedVenueId='';drawSelection();drawPins();search.focus({preventScroll:true});
    } else if(button.id==='mapStartHere') {callbacks.onOrigin(selectedCode);}
    else if(button.dataset.mapVenue){callbacks.onVenue(button.dataset.mapVenue);}
    else if(button.hasAttribute('data-map-meal')) {callbacks.onMeal(Number(button.dataset.mapMeal));}
    else if(button.id==='mapMoreMeals'){
      expanded=!expanded;find('mapMeals').innerHTML=mealRows(model);
      find('mapMoreMeals')?.focus({preventScroll:true});
    }
  };
  if(searchFocus){search.focus({preventScroll:true});search.setSelectionRange(search.value.length,search.value.length);searchResults();}
}

export function unmountCampusMap(reset=false) {
  if (map) {
    savedView=resetCamera?null:{center:map.getCenter(),zoom:map.getZoom()};
    resetCamera=false;
    find('campusMapView').onfocusout=null;
    observer?.disconnect();map.off('moveend',drawPins);map.remove();
    map=null;labels=null;model=null;callbacks=null;
  }
  if (reset) {savedView=null;selectedCode='';selectedVenueId='';expanded=false;query='';searchFocus=false;lastOrigin='';}
}
