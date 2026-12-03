const photos = [
  ['Engineering 6 interior', 'Allen Y', 'https://unsplash.com/photos/modern-interior-with-concrete-ceiling-and-hanging-lights-wA0_Mwm5MsU', 'Unsplash License', 'https://unsplash.com/license'],
  ['Conrad the Cookie at the Waterloo sign', 'Fliso', 'https://commons.wikimedia.org/wiki/File:Conrad_the_Cookie.jpg', 'CC BY-SA 4.0', 'https://creativecommons.org/licenses/by-sa/4.0/'],
  ['Waterloo’s gold-embossed seal', 'Sampsonchen', 'https://commons.wikimedia.org/wiki/File:University_of_Waterloo_coat_of_arms,_gold_on_black.jpg', 'CC BY-SA 3.0', 'https://creativecommons.org/licenses/by-sa/3.0/'],
  ['Village 1 rooftop', 'Daniel Hsia', 'https://commons.wikimedia.org/wiki/File:On_the_roof_of_Village_1_at_the_University_of_Waterloo,_June_2007.jpg', 'CC BY-SA 2.0', 'https://creativecommons.org/licenses/by-sa/2.0/'],
  ['Ron Eydt Village entrance', 'Ben Babcock', 'https://commons.wikimedia.org/wiki/File:Entrance_to_Ron_Eydt_Village_(4773822393).jpg', 'CC BY 2.0', 'https://creativecommons.org/licenses/by/2.0/']
];

export function credits() {
  const rows = photos.map(([title, author, source, license, terms]) =>
    `<li><a href="${source}" target="_blank" rel="noopener">${title}</a> by ${author} · <a href="${terms}" target="_blank" rel="noopener">${license}</a></li>`
  ).join('');
  return `<h3>Photo credits</h3><ul class="photo-credits">${rows}</ul><p>Campus photographs have been optimized for the app. Food images are AI-generated illustrations of menu items.</p>`;
}
