import { writeFile, rename } from 'node:fs/promises';
import snapshot from '../www/waterloo-snapshot.js';
import { plain } from '../www/waterloo-feed.js';

const prefix = 'https://uwaterloo.ca/food-services/daily-menu/';
const links = [
  ...new Set(
    Object.values(snapshot.dishes)
      .map((row) => row.source)
      .filter((url) => url.startsWith(prefix)),
  ),
].sort();

function recipe(html) {
  const article = html.match(
    /<article\b[^>]*>([\s\S]*?<h3>Ingredients:<\/h3>[\s\S]*?)<\/article>/i,
  )?.[1];
  if (!article) return null;
  const ingredients = plain(article.split('<h3>Ingredients:</h3>').at(-1));
  const allergens = article.match(/<h3>Contains:<\/h3>\s*<ul>([\s\S]*?)<\/ul>/)?.[1] || '';
  const contains = [...allergens.matchAll(/<li>([^<]+)<\/li>/g)].map((m) => plain(m[1]));
  if (!ingredients && !contains.length) return null;
  if (ingredients.length > 5000 || ingredients.includes('Ingredients:'))
    throw Error('Unexpected markup');
  return { ingredients, contains };
}

const results = {};
const queue = [...links];
async function worker() {
  while (queue.length) {
    const url = queue.shift();
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(15000) });
      if (!r.ok) throw Error(String(r.status));
      const record = recipe(await r.text());
      if (record) results[url.slice(prefix.length)] = record;
    } catch (error) {
      console.warn(url, error.message);
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
}
await Promise.all([worker(), worker(), worker()]);
const ordered = Object.fromEntries(
  Object.keys(results)
    .sort()
    .map((k) => [k, results[k]]),
);
console.log(Object.keys(ordered).length, 'recipes from', links.length, 'listings');
if (Object.keys(ordered).length < links.length * 0.55)
  throw Error('Keeping previous recipes. Check source.');
const target = new URL('../www/recipe-data.js', import.meta.url);
const temp = new URL('../www/recipe-data.tmp', import.meta.url);
await writeFile(
  temp,
  '// UW Food Services ingredient and Contains fields. See scripts/refresh-recipes.mjs.\nexport default ' +
    JSON.stringify(ordered, null, 2) +
    ';\n',
);
await rename(temp, target);
