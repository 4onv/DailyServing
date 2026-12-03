import test from 'node:test';
import assert from 'node:assert/strict';
import { matchesFoodPreferences } from '../www/planner.js';

test('vegan picks require a vegan label, including when vegetarian is also selected',()=>{
  const items=[
    {name:'Soup',tags:['vegan']},
    {name:'Cheese sandwich',tags:['vegetarian']},
    {name:'Veggie bowl',tags:['vegetable-forward','made without dairy']},
    {name:'Unlabelled dish'}
  ];
  const names=prefs=>items.filter(item=>matchesFoodPreferences(item,prefs)).map(item=>item.name);
  assert.deepEqual(names({vegan:true}),['Soup']);
  assert.deepEqual(names({vegan:true,vegetarian:true}),['Soup']);
  assert.deepEqual(names({vegetarian:true}),['Soup','Cheese sandwich']);
  assert.equal(names({}).length,items.length);
});

test('the mild preference still applies alongside vegan picks',()=>{
  assert.equal(matchesFoodPreferences({tags:['vegan'],spice:'mild'},{vegan:true,mild:true}),true);
  assert.equal(matchesFoodPreferences({tags:['vegan'],spice:'spicy'},{vegan:true,mild:true}),false);
  assert.equal(matchesFoodPreferences({tags:['vegan']},{vegan:true,mild:true}),false);
});
