import { icon } from './icons.js';

const escape = value => value.replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));

function words(value) {
  return value.normalize('NFKD').toLowerCase().replace(/\p{M}+/gu, '')
    .replace(/['’]/g, '').match(/\d{4}-\d{2}-\d{2}|[\p{L}\p{N}]+/gu) || [];
}

export function foodSearch(query) {
  const terms = words(query.trim());
  return (...fields) => {
    if (!terms.length) return true;
    const searchable = words(fields.filter(Boolean).join(' '));
    return terms.every(term => searchable.some(word => /^\d+$/.test(term) ? Number(word) === Number(term) : word.startsWith(term)));
  };
}

export function searchField(id, clearId, label, placeholder, value, resultsId) {
  return `<div class="foodSearch" role="search" aria-label="${label}">
    ${icon('search',19)}<input id="${id}" type="search" aria-label="${label}" aria-controls="${resultsId}" placeholder="${placeholder}" value="${escape(value)}" autocomplete="off" enterkeyhint="search">
    <button id="${clearId}" type="button" aria-label="Clear ${label.toLowerCase()}" ${value ? '' : 'hidden'}>${icon('close',17)}</button>
  </div>`;
}
