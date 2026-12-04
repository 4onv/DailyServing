import test from 'node:test';
import assert from 'node:assert/strict';
import { campusFix, distanceMetres, hasMobileLocation, nearbyMeals } from '../www/campus-nearby.js';

import { campusBuildings, campusBounds, venueBuildingCodes } from '../www/campus-data.js';
import { campusFeatures, campusPlaces, campusTrees } from '../www/campus-basemap.js';
import { waterloo } from '../www/waterloo.js';

const bounds=[[43.463,-80.558],[43.481,-80.535]];
const point={latitude:43.470,longitude:-80.540,accuracy:12};
const near={id:'near',name:'Near',open:true,lat:43.4701,lng:-80.54};
const far={id:'far',name:'Far',open:true,lat:43.476,lng:-80.55};

test('a useful campus fix keeps its uncertainty, unusable fixes keep no coordinates',()=>{
  const fix=campusFix(point,bounds);
  assert.equal(fix.origin.lat,point.latitude);
  assert.equal(fix.origin.accuracy,12);
  assert.match(fix.message,/12 m/);
  for(const p of [null,{...point,latitude:40},{...point,accuracy:8000},{...point,longitude:NaN},{...point,accuracy:-1}]){
    assert.equal(campusFix(p,bounds).origin,null);
  }
});

test('every bundled Waterloo outlet resolves to an in-bounds building',()=>{
  for (const v of waterloo.venues) {
    const building=campusBuildings[venueBuildingCodes[v.id]];
    assert.ok(building,v.name);
    const fix=campusFix({latitude:building.lat,longitude:building.lng,accuracy:1},campusBounds);
    assert.ok(fix.origin,building.name);
  }
  assert.ok(campusBuildings.MKV);
});

test('map highlights each dining footprint and puts searchable landmarks inside the extract',()=>{
  const footprints=new Set(campusFeatures.features.filter(f=>f.properties.kind==='building').map(f=>f.properties.code));
  for(const code of Object.values(venueBuildingCodes)) assert.ok(footprints.has(code),code);
  for(const name of ['Ring Road','Two Row Path','Laurel Creek']){
    assert.ok(campusPlaces.some(place=>place.name===name && place.positions.length),name);
  }
  const [[south,west],[north,east]]=campusBounds;
  const inside=([lng,lat])=>lng>=west && lng<=east && lat>=south && lat<=north;
  for(const place of campusPlaces){
    assert.ok(place.positions.every(p=>inside(p) && Number.isFinite(p[2]) && Math.abs(p[2])<=90),place.name);
  }
  assert.ok(campusTrees.length>0 && campusTrees.every(inside));
});

test('location control follows device, never sidebar width',()=>{
  const web={protocol:'https:',hostname:'localhost'};
  assert.equal(hasMobileLocation({userAgent:'Chrome desktop'},web),false);
  assert.equal(hasMobileLocation({userAgent:'Mozilla Android Mobile'},web),true);
  assert.equal(hasMobileLocation({userAgent:'Safari',platform:'MacIntel',maxTouchPoints:5},web),true);
  assert.equal(hasMobileLocation({userAgent:'Mobile'},{...web,protocol:'chrome-extension:'}),false);
  assert.equal(hasMobileLocation({userAgent:'WKWebView'},{hostname:'dailyserving.local',protocol:'dailyserving:'}),true);
});

test('distance is straight-line metres and switches ordering at a different building',()=>{
  assert.ok(Math.abs(distanceMetres({lat:0,lng:0},{lat:0,lng:1})-111195)<1);
  assert.equal(distanceMetres(near,near),0);
  const venues=[near,far,{...near,id:'closed',open:false}];
  const items=[{venueId:'near',name:'Bagel',cents:350},{venueId:'near',name:'Special',cents:null},
    {venueId:'far',name:'Bowl',cents:400},{venueId:'near',name:'Too much',cents:600},
    {venueId:'closed',name:'Closed shop',cents:200},{venueId:'downtown',name:'Not on campus',cents:100}];
  const results=(origin,cap)=>nearbyMeals(venues,items,origin,cap,i=>i.cents);
  assert.deepEqual(results(near,500).map(m=>m.item.name),['Bagel','Bowl','Special']);
  assert.deepEqual(results(far,500).map(m=>m.item.name),['Bowl','Bagel','Special']);
  assert.ok(results(null,500).every(m=>m.distance===null));
  assert.deepEqual(results(near,0),[]);
  assert.deepEqual(results(near,null),[]);
});
