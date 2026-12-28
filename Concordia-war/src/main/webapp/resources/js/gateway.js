// Same-origin requests use the server-side session, never an actor from the URL.
export const connected = () => true;

async function encode(data) {
  if (!(data instanceof FormData)) return data;
  const result = {};
  for (const [key, value] of data) {
    if (typeof value === 'string') result[key] = value;
    else if (value.size) {
      if (value.size > 10 * 1024 * 1024) throw Error('Images must be under 10 MB.');
      result[key] = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(value);
      });
    }
  }
  return result;
}
export async function request(operation, data = {}, signal) {
  const response = await fetch('api/v1', {
    method: 'POST',
    credentials: 'same-origin',
    cache: 'no-store',
    signal,
    headers: { 'Content-Type': 'application/json', 'X-Concordia': '1' },
    body: JSON.stringify({ operation, data: await encode(data) }),
  });
  const value = await response.json();
  if (!response.ok) {
    if (response.status === 401) document.dispatchEvent(new Event('expiredsession'));
    const error = Error(value.error || 'Service unavailable.');
    error.reason = value.error;
    throw error;
  }
  if (
    [
      'reviews.submit',
      'reviews.decide',
      'events.submit',
      'events.resubmit',
      'moderation.decide',
      'registration.confirm',
      'tickets.cancel',
      'hosting.cancel',
    ].includes(operation)
  )
    document.dispatchEvent(new Event('catalogdirty'));
  return value;
}
export function eventPayload(form) {
  const fields = Object.fromEntries(new FormData(form));
  const paid = fields.pricingType === '1';
  const body = new FormData();
  const { title, description, categoryId, venue, startDate, endDate, maxCapacity } = fields;
  const rawTheme = (fields.themeColor || '').trim();
  const themeColor = /^#[0-9a-fA-F]{6}$/.test(rawTheme) ? rawTheme : '#111111';
  const rawBlocks = fields.contentBlocks || '[]';
  let contentBlocks = [];
  try {
    const parsed = JSON.parse(rawBlocks);
    if (Array.isArray(parsed)) contentBlocks = parsed;
  } catch {}
  const parsedLat = fields.venueLat !== '' && fields.venueLat != null ? Number(fields.venueLat) : null;
  const parsedLng = fields.venueLng !== '' && fields.venueLng != null ? Number(fields.venueLng) : null;
  const payload = {
    ...(fields.revisionId ? { revisionId: fields.revisionId, version: fields.revisionVersion } : {}),
    timeZone: 'Asia/Ho_Chi_Minh',
    currency: 'USD',
    themeColor,
    venueLat: Number.isFinite(parsedLat) ? parsedLat : null,
    venueLng: Number.isFinite(parsedLng) ? parsedLng : null,
    contentBlocks,
    terms: fields.terms?.trim() || '',
    ...Object.fromEntries(
      ['saleStart', 'saleEnd', 'checkinStart', 'checkinEnd']
        .filter((k) => fields[k])
        .map((k) => [k, fields[k] + ':00+07:00']),
    ),
    title: title.trim(),
    description: description.trim(),
    categoryId,
    venue: venue.trim(),
    startDate: startDate + ':00+07:00',
    endDate: endDate + ':00+07:00',
    waitlistEnabled: fields.waitlistEnabled === 'on',
    requiresApproval: fields.requiresApproval === 'on',
    hideVenue: form.elements.hideVenue.checked,
    maxCapacity: Number(maxCapacity),
    pricingType: paid ? 'PAID' : 'FREE',
    ticketPrice: paid ? Number(fields.ticketPrice) : 0,
    userVoucherId: paid && fields.userVoucherId && fields.userVoucherId !== '0' ? fields.userVoucherId : null,
    coverKey: fields.bannerFile?.size ? null : fields.coverKey,
    bannerUrl: fields.bannerFile?.size
      ? null
      : (fields.bannerUrl || (() => {
          const src = form.querySelector('.draft-art img')?.getAttribute('src') || '';
          return src.startsWith('https://') ? src : null;
        })()),
  };
  body.set('event', JSON.stringify(payload));
  if (fields.bannerFile?.size) body.set('bannerFile', fields.bannerFile);
  return body;
}

// Resolve simulated payment links inside the deployed application context.
export function resolveCheckoutPath(path) {
  if (typeof path !== 'string' || !path.trim()) throw Error();
  const root = new URL('./', document.baseURI);
  const url = new URL(path, root);
  if (url.origin !== root.origin || url.username || url.password) throw Error();
  if (url.pathname.startsWith('/checkout/')) {
    url.pathname = root.pathname + url.pathname.slice(1);
  }
  const prefix = root.pathname + 'checkout/';
  if (!url.pathname.startsWith(prefix) || url.pathname === prefix) throw Error();
  return url.href;
}
