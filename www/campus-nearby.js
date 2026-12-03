export function distanceMetres(from,to) {
  const radians=Math.PI/180;
  const deltaLat=(to.lat-from.lat)*radians, deltaLng=(to.lng-from.lng)*radians;
  const a=Math.sin(deltaLat/2)**2+
    Math.cos(from.lat*radians)*Math.cos(to.lat*radians)*Math.sin(deltaLng/2)**2;
  return 6371000*2*Math.asin(Math.sqrt(Math.min(1,a)));
}

export function hasMobileLocation(nav,env) {
  if (env.protocol==='chrome-extension:') return false;
  if (env.hostname==='dailyserving.local') return true;
  return nav.userAgentData?.mobile===true || /Android|iPhone|iPad|iPod|Mobile/i.test(nav.userAgent)
    || (nav.platform==='MacIntel' && nav.maxTouchPoints>1);
}

export function campusFix(position,bounds) {
  const {latitude:lat,longitude:lng,accuracy}=position || {};
  if (![lat,lng,accuracy].every(Number.isFinite) || accuracy<0 || Math.abs(lat)>90 || Math.abs(lng)>180) {
    return {origin:null,message:'Location unavailable. Choose a campus building.'};
  }
  const [[south,west],[north,east]]=bounds;
  if (lat<south || lat>north || lng<west || lng>east) {
    return {origin:null,message:'Your location is outside the mapped area. Choose a campus building.'};
  }
  // A city-scale estimate cannot reliably distinguish neighbouring campus buildings.
  if (accuracy>500) return {origin:null,message:'Location is too approximate. Choose a building or try again outdoors.'};
  return {origin:{lat,lng,accuracy,label:'Your location'},message:`Location accuracy about ${Math.max(1,Math.round(accuracy))} m.`};
}

export function nearbyMeals(venues,items,origin,cap,debit) {
  if (cap===null || cap<=0) return [];
  const open=new Map(venues.filter(v=>v.open).map(v=>[v.id,v]));
  const meals=[];
  for (const item of items) {
    const venue=open.get(item.venueId);
    if (!venue) continue;
    const cents=debit(item);
    if (cents!==null && cents>cap) continue;
    meals.push({item, venue, cents, distance:origin?distanceMetres(origin,venue):null});
  }
  return meals.sort((a,b)=>Number(a.cents===null)-Number(b.cents===null)
    || (a.distance??0)-(b.distance??0)
    || a.item.name.localeCompare(b.item.name)
    || a.venue.name.localeCompare(b.venue.name));
}
