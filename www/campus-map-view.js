import './vendor/leaflet/leaflet.js';
import { campusBuildings, campusBounds } from './campus-data.js';
import { campusFeatures, campusPlaces, campusTrees } from './campus-basemap.js';
import { icon } from './icons.js';

const L = globalThis.L;
const buildings = Object.values(campusBuildings);
const escapes = {'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'};
const escape = value => String(value ?? '').replace(/[&<>"']/g, character => escapes[character]);
const point = building => [building.lat, building.lng];
const campusCenter = [43.47137, -80.54545];
const startingZoom = 16.5;
const featureGroups = campusFeatures.features.reduce((groups,f)=>{
  const key=f.properties.kind;
  if (!groups.has(key)) groups.set(key,[]);
  groups.get(key).push(f);
  return groups;
},new Map());
const kindLabels = {road:'Road', path:'Path', water:'Water', green:'Green space', pitch:'Sports field'};
const placeOrder = {road:1,water:2,pitch:3,green:4,path:5};
const placeIndex = campusPlaces.map((place,id)=>({...place,id})).sort((a,b)=>
  Number(b.name==='Ring Road')-Number(a.name==='Ring Road') || placeOrder[a.kind]-placeOrder[b.kind]);
const symbols = {
  locate: '<circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2" fill="currentColor"/><path d="M12 2v4m0 12v4M2 12h4m12 0h4"/>',
  extent: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="m7.5 15 3-6 2 4 2-3 2 5"/>',
  expand: '<path d="M4 9V4h5m6 0h5v5m0 6v5h-5M9 20H4v-5"/>',
  contract: '<path d="M9 4v5H4m11-5v5h5m0 6h-5v5M9 20v-5H4"/>'
};
const mapIcon = (name, size=18) => '<svg width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+symbols[name]+'</svg>';

let map, observer, model, callbacks, labels;
let selectedCode = '', selectedVenueId = '', query = '', expanded = false;
let selectedPlace = null, largeMap = false;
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
    '<div class="mapStage'+(largeMap?' mapLarge':'')+'"><div class="mapSearch"><label for="campusMapSearch" class="mapSr">Search campus buildings, food and places</label>'+icon('search',17)+
    '<input type="search" id="campusMapSearch" value="'+escape(query)+'" autocomplete="off" placeholder="Find food, buildings or paths" aria-controls="mapSearchResults"><div id="mapSearchResults" hidden></div></div>'+
    '<div class="campusCanvas"><div id="campusMapCanvas" role="region" aria-label="Interactive University of Waterloo campus dining map"></div>'+
    '<button id="mapExtent" class="mapExtent" type="button" aria-label="Show all campus dining buildings" title="Show all campus dining buildings">'+mapIcon('extent')+'</button>'+
    '<button id="mapExpand" class="mapExtent mapExpand" type="button" aria-label="'+(largeMap?'Shrink':'Enlarge')+' map" aria-pressed="'+largeMap+'" title="'+(largeMap?'Shrink':'Enlarge')+' map">'+mapIcon(largeMap?'contract':'expand')+'</button>'+
    '<div class="mapNorth" aria-hidden="true"><span>▲</span>N</div></div>'+
    '<div class="campusMapCredit"><span>'+icon('menu',12)+' Dining</span><small>© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a> · <a href="https://uwaterloo.ca/map/" target="_blank" rel="noopener">Official map</a></small></div>'+
    '<div id="mapSelection" aria-live="polite"></div></div>'+
    '<div class="mapOriginRow"><div class="mapOriginField"><label for="mapOrigin">Starting point</label><select id="mapOrigin"><option value="">'+(usingFix?'Your location':'Choose a building')+'</option>'+startOptions+'</select></div>'+locate+'</div>'+
    (data.locationMessage || usingFix?'<div class="mapStatusRow"><p class="mapStatus" role="status">'+escape(data.locationMessage)+'</p>'+(usingFix?'<button type="button" id="mapClear" class="textBtn">Clear location</button>':'')+'</div>':'')+
    '<div class="mapMealsHeader"><h2>'+(origin?'Food nearby':'Campus food')+'</h2>'+(data.budgetLabel?'<span>'+escape(data.budgetLabel)+'</span>':'')+'</div>'+
    '<p class="mapMealsContext">'+(origin?'Open now · Straight-line distance to each building.':'Open now. Pick a starting point to sort by distance.')+'</p>'+
    '<div id="mapMeals">'+mealRows(data)+'</div></section>';
}

function drawLandscape() {
  const renderer=L.canvas({padding:.25});
  const zoomLayers=[];
  let scale=1;
  function layer(kind,style,zoomAware=false) {
    const shape=L.geoJSON(featureGroups.get(kind),{renderer,style,interactive:false}).addTo(map);
    if(zoomAware) zoomLayers.push([shape,style]);
  }
  function surface(fillColor,color=fillColor,weight=.6) {
    return {fillColor,color,weight,fillOpacity:1,opacity:1};
  }
  function stroke(color,weight,extra={}) {
    return {color,weight:weight*scale,opacity:1,...extra};
  }
  const roadWidths={primary:7.2,secondary:6.5,tertiary:6,ring:6.5,residential:4.5,
    unclassified:4.3,busway:4,service:3,driveway:2.2,parking_aisle:1.3,'drive-through':1.6};
  const woods=new Set(['forest','wood','scrub','nature_reserve','wetland']);
  layer('green',f=>surface(woods.has(f.properties.class)?'#c0d4b9':f.properties.class==='garden'?'#cdddbe':'#dce6cf'));
  layer('pitch',f=>surface(f.properties.sport==='beachvolleyball'?'#eadbb1':'#b4cda5','#f4f6e7',1.1));
  layer('parking',surface('#dfe1df','#c4c8c6'));
  layer('paving',surface('#e9e2ce','#d6ceba'));
  layer('water',f=>f.geometry.type==='Polygon'?surface('#a9cfda','#86b4c4',1):stroke('#9ac5d2',2),true);
  L.geoJSON({type:'MultiPoint',coordinates:campusTrees},{interactive:false,renderer,
    pointToLayer:(_,ll)=>L.circle(ll,{radius:2.5,renderer,interactive:false,stroke:false,fillColor:'#95b788',fillOpacity:.56})
  }).addTo(map);
  layer('road',f=>stroke('#b5b8b6',(roadWidths[f.properties.class]||3)+1.1),true);
  layer('road',f=>stroke(f.properties.class==='ring'?'#ced0cf':'#f0f0ed',roadWidths[f.properties.class]||3),true);
  layer('path',f=>{
    const type=f.properties.class;
    if(type==='crossing') return stroke('#fffdf5',1.7,{dashArray:'2 2'});
    if(type==='steps') return stroke('#b69c64',1.9,{dashArray:'1 2'});
    return stroke(type==='cycleway'?'#c7ae70':'#dfcc95',type==='cycleway'?2.7:type==='sidewalk'?1.35:1.8);
  },true);
  layer('rail',()=>stroke('#86918e',2.6),true);
  layer('rail',()=>stroke('#f7f8f4',1.3,{dashArray:'5 4'}),true);
  layer('building',f=>{
    const code=f.properties.code;
    if(byBuilding.has(code)) return surface('#55524b','#42403c',1.1);
    return code?surface('#777a77','#626661',.9):surface('#d0cfca','#b7b8b1',.8);
  });
  function setScale(){
    const zoom=map.getZoom();
    scale=Math.max(.46,Math.min(3,2**((zoom-16.5)*.85)));
    for(const [shape,style] of zoomLayers) shape.setStyle(style);
  }
  setScale();
  map.on('zoomend',setScale);
}

function showSelection(code, venueId='', focus=true) {
  const b=campusBuildings[code];
  if (!b) return;
  selectedCode=code; selectedVenueId=venueId; selectedPlace=null;
  if (focus) map.setView(point(b),Math.max(map.getZoom(),17),{animate:false});
  drawPins(); drawSelection();
}

function drawSelection() {
  const panel=find('mapSelection');
  if (selectedPlace) {
    panel.innerHTML='<div class="selectedBuilding"><div><span class="buildingCode">'+escape(kindLabels[selectedPlace.kind])+'</span><h2>'+escape(selectedPlace.name)+'</h2></div>'+
      '<button type="button" class="mapDismiss" aria-label="Close place details" id="mapDismiss">'+icon('close',17)+'</button></div>';
    return;
  }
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
    if (!selected && !venues && (zoom<16 || collides(shape))) continue;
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
  const size=map.getSize(), center=L.point(size.x/2,size.y/2), drawn=new Set();
  for (const place of placeIndex) {
    const selected=selectedPlace?.id===place.id;
    if(drawn.has(place.name) && !selected) continue;
    if(!selected && zoom<({'road':15,water:15.5,pitch:16,green:17,path:17}[place.kind])) continue;
    const title=place.name.replace(' (Trans-Canada Trail)','');
    const options=place.positions.map(([lng,lat,angle])=>({ll:[lat,lng],angle,p:map.latLngToContainerPoint([lat,lng])}))
      .filter(({p})=>p.x>=8 && p.x<=size.x-8 && p.y>=8 && p.y<=size.y-8)
      .sort((a,b)=>a.p.distanceTo(center)-b.p.distanceTo(center));
    for(const {ll,angle,p} of options){
      const radians=angle*Math.PI/180, width=title.length*(place.kind==='road'?5.9:5.35)+7;
      const shape=[p.x,p.y,Math.abs(Math.cos(radians))*width+Math.abs(Math.sin(radians))*11,
        Math.abs(Math.sin(radians))*width+Math.abs(Math.cos(radians))*11];
      if(!selected && (p.x-shape[2]/2<2 || p.x+shape[2]/2>size.x-2 || p.y-shape[3]/2<2 ||
        p.y+shape[3]/2>size.y-2 || collides(shape))) continue;
      const word='<span style="transform:rotate('+angle+'deg)">'+escape(title)+'</span>';
      L.marker(ll,{interactive:false,keyboard:false,alt:'',zIndexOffset:selected?800:-600,icon:L.divIcon({
        className:'mapPlaceLabel label-'+place.kind+(selected?' placeFocus':''),html:word,iconSize:[width,14],iconAnchor:[width/2,7]
      })}).addTo(labels);
      drawn.add(place.name);occupied.push(shape);break;
    }
  }
}

const normalized = value=>String(value).normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
  .replace(/['’]/g,'').replace(/&/g,' and ').replace(/[^a-z0-9]+/g,' ').trim();
const buildingAliases={V1:'Village One',REV:'Ron Eydt Village',DPL:'Dana Porter Library DP',CMH:'Claudette Millar Hall',
  MC:'Math Computer Mathematics and Computer',SLC:'Student Life Center',DC:'Davis Centre Davis Center',MKV:'Mackenzie King Village'};

function searchResults() {
  const results=find('mapSearchResults');
  const term=normalized(query);
  if (!term || !searchFocus) {results.hidden=true;results.innerHTML='';return;}
  const terms=term.split(' ');
  const uniquePlaces=new Map();
  for(const place of placeIndex){
    const key=normalized(place.name);
    if(!uniquePlaces.has(key)) uniquePlaces.set(key,{name:place.name,place:place.id,detail:kindLabels[place.kind]});
  }
  const hits=buildings.map(b=>({name:b.name,code:b.code,aliases:buildingAliases[b.code]||'',detail:b.code}))
    .concat(model.venues.filter(v=>campusBuildings[v.buildingCode]).map(v=>({name:v.name,code:v.buildingCode,venue:v.id,detail:v.buildingCode})),[...uniquePlaces.values()])
    .map(hit=>({...hit,key:normalized([hit.name,hit.code,hit.detail,hit.aliases].filter(Boolean).join(' '))}))
    .filter(hit=>terms.every(word=>hit.key.includes(word)))
    .sort((a,b)=>Number(normalized(b.code||'')===term)-Number(normalized(a.code||'')===term)||
      Number(normalized(b.name).startsWith(term))-Number(normalized(a.name).startsWith(term))||Number(!!a.venue)-Number(!!b.venue)||a.name.localeCompare(b.name));
  results.hidden=false;
  results.innerHTML=hits.slice(0,10).map(h=>'<button type="button" '+(h.place!==undefined?'data-map-place="'+h.place+'"':'data-map-result="'+escape(h.code)+'" data-outlet="'+escape(h.venue)+'"')+'>'+icon(h.venue?'menu':'pin',16)+
    '<span>'+escape(h.name)+'</span><small>'+escape(h.detail)+'</small></button>').join('')||'<p>No matches. Try a building code, outlet or street.</p>';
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
  find('mapExpand').onclick=event=>{
    largeMap=!largeMap;
    const button=event.currentTarget, label=(largeMap?'Shrink':'Enlarge')+' map';
    button.closest('.mapStage').classList.toggle('mapLarge',largeMap);
    button.setAttribute('aria-pressed',String(largeMap));
    button.setAttribute('aria-label',label);button.title=label;
    button.innerHTML=mapIcon(largeMap?'contract':'expand');
    map.invalidateSize({pan:true,animate:false});
    drawPins();
  };
  find('mapOrigin').onchange=event=>{
    const code=event.target.value;
    selectedCode='';selectedVenueId='';selectedPlace=null;
    if (code) callbacks.onOrigin(code);
    else {resetCamera=true; callbacks.onClearLocation?.();}
  };
  if (find('mapLocate')) find('mapLocate').onclick=()=>callbacks.onLocate();
  if(find('mapClear')) find('mapClear').onclick=()=>{resetCamera=true; callbacks.onClearLocation?.();};
  search.oninput=()=>{query=search.value;searchFocus=true;searchResults();};
  search.onfocus=()=>{searchFocus=true;searchResults();};
  // WebKit blurs the input before click and gives buttons no focus target.
  // Keep the result mounted until its click handler selects the building.
  find('mapSearchResults').onmousedown=event=>{
    if (event.button===0 && event.target.closest('button')) event.preventDefault();
  };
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
  find('mapSearchResults').onkeydown=event=>{
    const options=[...find('mapSearchResults').querySelectorAll('button')], index=options.indexOf(event.target);
    if(index===-1) return;
    if(event.key==='Escape'){query='';search.value='';search.focus();searchResults();}
    if(event.key==='ArrowDown'||event.key==='ArrowUp'){
      event.preventDefault();
      (event.key==='ArrowDown'?options[Math.min(index+1,options.length-1)]:options[index-1]||search).focus();
    }
  };
  root.onclick=event=>{
    const button=event.target.closest('button');
    if (!button) return;
    if(button.hasAttribute('data-map-place')){
      selectedPlace=campusPlaces[Number(button.dataset.mapPlace)];
      selectedPlace={...selectedPlace,id:Number(button.dataset.mapPlace)};
      const center=map.getCenter();
      const candidates=selectedPlace.positions.map(([lng,lat])=>L.latLng(lat,lng));
      candidates.sort((a,b)=>center.distanceTo(a)-center.distanceTo(b));
      selectedCode='';selectedVenueId='';query='';search.value='';searchFocus=false;searchResults();
      map.setView(candidates[0],Math.max(map.getZoom(),17),{animate:false});
      drawSelection();drawPins();find('mapDismiss').focus({preventScroll:true});
    } else if(button.dataset.mapResult){
      const code=button.dataset.mapResult, venue=button.dataset.outlet;
      query='';search.value='';searchFocus=false;searchResults();showSelection(code,venue);
      find('mapDismiss').focus({preventScroll:true});
    } else if(button.id==='mapDismiss'){
      selectedCode='';selectedVenueId='';selectedPlace=null;drawSelection();drawPins();search.focus({preventScroll:true});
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
  if (reset) {savedView=null;selectedCode='';selectedVenueId='';selectedPlace=null;largeMap=false;expanded=false;query='';searchFocus=false;lastOrigin='';}
}
