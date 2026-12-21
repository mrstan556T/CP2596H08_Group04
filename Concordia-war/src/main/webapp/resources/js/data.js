// Editorial subjects are illustrations, never event listings or bookable inventory.
export const subjects = [
  [2, 'Music'],
  [51, 'Crafts'],
  [22, 'Exhibitions'],
  [48, 'Live music'],
  [30, 'Wellness'],
  [41, 'Networking'],
  [19, 'Technology'],
  [12, 'Coffee'],
  [46, 'Acoustic'],
];
export const tiers = ['Bronze', 'Silver', 'Gold', 'Diamond'];
// Form 07 `8. Defaults for draft controls.
export const tierDefaults = tiers.map((name, i) => ({
  name,
  visits: [1, 5, 10, 20][i],
  coins: [20, 50, 100, 200][i],
  bonus: [1, 2, 3, 5][i],
}));
export const pricing = ['All prices', 'Free', 'Paid'];
export let catalog = [];
export function setCatalog(rows) {
  if (!Array.isArray(rows)) throw new TypeError('Expected published events.');
  const ids = new Set();
  const next = rows.map((row) => {
    const id = String(row.id ?? '');
    if (!id || ids.has(id) || !row.title || !Number.isFinite(Date.parse(row.startDate))) {
      throw new TypeError('Each event requires a unique ID, title and valid date.');
    }
    ids.add(id);
    if (row.sourceUrl && !/^https?:\/\//i.test(row.sourceUrl)) throw new Error('Invalid event source.');
    return { ...row, id, venue: row.hideVenue ? '' : row.venue };
  });
  catalog = next;
  catalogError = false;
}

export let catalogError = false;
let loader,
  sequence = 0;
export let supportsRequests = false;
export function setCapabilities(extended) {
  supportsRequests = extended === true;
}
export async function loadCatalog(fetchPublic) {
  loader = fetchPublic;
  const current = ++sequence;
  try {
    const rows = await fetchPublic(() => current === sequence);
    if (current === sequence) setCatalog(rows);
  } catch {
    if (current !== sequence) return;
    catalog = [];
    catalogError = true;
  }
}
export const retryCatalog = () => loadCatalog(loader);
