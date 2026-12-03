function locationError(code) {
  const descriptions = {1: 'Location permission was denied.', 2: 'Location is unavailable.', 3: 'Location timed out.'};
  return Object.assign(new Error(descriptions[code] || descriptions[2]), {code: descriptions[code] ? code : 2});
}

// Called on demand from the map. Only the three fields used for nearby dining leave this function.
export async function requestDeviceLocation() {
  if (document.hidden) throw locationError(2);
  let fix;
  if (location.protocol === 'dailyserving:' && location.host === 'dailyserving.local') {
    try {
      fix = await window.webkit.messageHandlers.campusLocation.postMessage('locate');
    } catch {
      throw locationError(2);
    }
    if (fix?.code) throw locationError(fix.code);
  } else {
    if (!navigator.geolocation) throw locationError(2);
    fix = await new Promise((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(result => resolve(result.coords), error => reject(locationError(error.code)),
        {enableHighAccuracy: true, timeout: 15000, maximumAge: 0});
    });
  }
  const {latitude, longitude, accuracy} = fix ?? {};
  if (document.hidden || !Number.isFinite(latitude) || Math.abs(latitude) > 90 ||
      !Number.isFinite(longitude) || Math.abs(longitude) > 180 || !Number.isFinite(accuracy) || accuracy < 0) {
    throw locationError(2);
  }
  return {latitude, longitude, accuracy};
}
