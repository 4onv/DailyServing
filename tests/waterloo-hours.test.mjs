import test from 'node:test';
import assert from 'node:assert/strict';
import {campusClock} from '../www/planner.js';
import {venueService, isItemOffered} from '../www/waterloo.js';

const day = '2026-12-17';
const clock = (hour,minute=0) => ({date:day,minute:hour*60+minute});
const cafe = {week:Array(7).fill('8:00 am - 5:00 pm'),exceptions:[],checked:'2026-12-03'};

test('Waterloo midnight and daylight saving time use the campus zone', () => {
  const before = campusClock(new Date('2026-12-04T04:59:00Z'));
  assert.deepEqual(before,{date:'2026-12-03',minute:1439,time:'11:59 pm ET'});
  assert.equal(campusClock(new Date('2026-12-04T05:00:00Z')).date,'2026-12-04');
  assert.equal(campusClock(new Date('2027-07-02T04:00:00Z')).minute,0);
});

test('exam closures, reduced hours and half-open service intervals', () => {
  const examCafe = {...cafe,exceptions:[['2026-12-09','2026-12-18','8:00 am - 3:00 pm'],['2026-12-19','2027-01-10','Closed']]};
  assert.equal(venueService(examCafe,day,clock(7,59)).state,'later');
  assert.equal(venueService(examCafe,day,clock(8)).state,'open');
  assert.equal(venueService(examCafe,day,clock(14,59)).state,'open');
  assert.equal(venueService(examCafe,day,clock(15)).state,'ended');
  assert.equal(venueService(examCafe,'2026-12-19',clock(12)).state,'closed');
  assert.equal(venueService(examCafe,'2027-01-01',clock(12)).state,'closed');
});

test('a future date uses published hours without claiming open now', () => {
  const laterDay = venueService(cafe,'2026-12-18',clock(20));
  assert.equal(laterDay.state,'scheduled');
  assert.equal(laterDay.label,'8:00 am – 5:00 pm');
  assert.equal(venueService(cafe,'2027-02-01',clock(12)).state,'unknown');
});

test('ambiguous exam placeholders never mean 24-hour service', () => {
  const foodCourt = {...cafe,exceptions:[['2026-12-07','2026-12-20','12:00 am - 12:00 am']]};
  assert.equal(venueService(foodCourt,day,clock(12)).state,'unknown');
  const ambiguousRange = {...cafe,exceptions:[['2026-12-24','2027-12-03','Closed']]};
  assert.equal(venueService(ambiguousRange,'2026-12-24',clock(12)).state,'unknown');
});

test('a daily service break closes and reopens at the published minute', () => {
  const outlet = {...cafe,dailyBreak:'12:00pm - 3:00pm'};
  assert.equal(venueService(outlet,day,clock(11,59)).label,'Open until 12:00 pm');
  assert.equal(venueService(outlet,day,clock(12)).label,'Opens at 3:00 pm');
  assert.equal(venueService(outlet,day,clock(15)).label,'Open until 5:00 pm');
});

test('an item from another day or a venue with unconfirmed hours never appears', () => {
  const item = {venueId:'unlisted',date:day};
  assert.equal(isItemOffered(item,day,clock(12)),false);
  assert.equal(isItemOffered({...item,venueId:'mudies'},'2026-12-18',clock(12)),false);
});
