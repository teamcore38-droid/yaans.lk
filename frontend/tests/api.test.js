import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { apiRequest, getCachedApiResponse, invalidateCatalogCache, clearRequestCooldowns } from '../src/utils/api.js';
import { imageUrl, imageSrcSet, isSafeImageUrl } from '../src/utils/images.js';

const originalFetch = globalThis.fetch;
const originalNow = Date.now;
const originalDocument = globalThis.document;
const storage = () => {
  const values = new Map();
  return { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value), removeItem: (key) => values.delete(key) };
};
const response = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });

test('429 cooldown prevents repeat network calls, preserves browsing and requires an explicit retry',async()=>{
  let now=1000000,calls=0;Date.now=()=>now;
  globalThis.fetch=async()=>{calls++;return calls===1?{...response({message:'Wait.'},429),headers:{get:()=> '120'}}:response({products:[]});};
  await assert.rejects(apiRequest('/marketplace/products?q=spice'),e=>e.retryAfter===120);
  now+=1000;
  await assert.rejects(apiRequest('/marketplace/products?q=changed'),e=>e.retryAfter===119);assert.equal(calls,1);
  assert.deepEqual(await apiRequest('/marketplace/products?category=food'),{products:[]});assert.equal(calls,2);
  now+=120000;assert.equal(calls,2,'No request is automatically replayed');
  await apiRequest('/marketplace/products?q=spice');assert.equal(calls,3);
});

test('checkout cooldown never automatically retries a write or changes its idempotency key',async()=>{
  let now=1000000;Date.now=()=>now;const calls=[];
  globalThis.fetch=async(_url,options)=>{calls.push(options);return calls.length===1?{...response({},429),headers:{get:()=> '5'}}:response({order:{_id:'one'}});};
  const options={method:'POST',body:'{}',headers:{'Idempotency-Key':'same-order-request'}};
  await assert.rejects(apiRequest('/orders/checkout',options),{status:429});
  await assert.rejects(apiRequest('/orders/checkout',options),{status:429});assert.equal(calls.length,1);
  now+=5001;assert.equal(calls.length,1);
  await apiRequest('/orders/checkout',options);assert.equal(calls.length,2);assert.equal(calls[1].headers['Idempotency-Key'],'same-order-request');
});

test('an account-specific login cooldown does not prevent a different account signing in',async()=>{
  let calls=0;globalThis.fetch=async()=>++calls===1?{...response({},429),headers:{get:()=> '60'}}:response({user:{}});
  const signIn=email=>apiRequest('/auth/login',{method:'POST',body:JSON.stringify({email,password:'private password'})});
  await assert.rejects(signIn('one@test.invalid'),{status:429});await signIn('two@test.invalid');assert.equal(calls,2);
});

beforeEach(() => {
  globalThis.localStorage = storage();
  globalThis.sessionStorage = storage();
  globalThis.document = {cookie:''};
  invalidateCatalogCache();
  clearRequestCooldowns();
});
afterEach(() => { globalThis.fetch = originalFetch; Date.now = originalNow; globalThis.document=originalDocument; });

test('shares concurrent public requests and canonicalizes query ordering', async () => {
  let calls = 0;
  globalThis.fetch = async (_url, options) => {
    calls++;
    assert.equal(options.headers.Authorization, undefined);
    assert.equal(options.headers['Content-Type'], undefined);
    await new Promise((resolve) => setTimeout(resolve, 10));
    return response({ products: [{ _id: 'one' }] });
  };
  localStorage.setItem('yaans_token', 'private-token');
  const results = await Promise.all([
    apiRequest('/marketplace/products?limit=12&page=1'),
    apiRequest('/marketplace/products?page=1&limit=12')
  ]);
  assert.deepEqual(results[0], results[1]);
  await apiRequest('/marketplace/products?page=1&limit=12');
  assert.equal(calls, 1);
});

test('expires catalog data and supports forced refresh', async () => {
  let now = 1000;
  Date.now = () => now;
  let calls = 0;
  globalThis.fetch = async () => response({ version: ++calls });
  assert.equal((await apiRequest('/marketplace/home')).version, 1);
  now += 15001;
  assert.equal(getCachedApiResponse('/marketplace/home'), null);
  assert.equal((await apiRequest('/marketplace/home')).version, 2);
  assert.equal((await apiRequest('/marketplace/home', { cache: 'reload' })).version, 3);
  assert.equal(getCachedApiResponse('/marketplace/home').version, 3);
});

test('home response also supplies categories without a second request', async () => {
  let calls = 0;
  globalThis.fetch = async () => { calls++; return response({ categories: [{ slug: 'home' }] }); };
  await apiRequest('/marketplace/home');
  assert.deepEqual(await apiRequest('/marketplace/categories'), { categories: [{ slug: 'home' }] });
  assert.equal(calls, 1);
});

test('home response preserves business settings in the categories cache', async () => {
  let calls = 0;
  const settings = { checkout: { locked: true, title: 'Locked', message: 'Paused' } };
  globalThis.fetch = async () => { calls++; return response({ categories: [{ slug: 'home' }], businessSettings: settings, businessVersion: 3, businessEffectiveAt: null, codEnabledGlobally: true, commissionRates: { standard: 8, homemade: 5 } }); };
  await apiRequest('/marketplace/home');
  const cached = await apiRequest('/marketplace/categories');
  assert.deepEqual(cached.businessSettings, settings);
  assert.equal(cached.businessVersion, 3);
  assert.equal(calls, 1);
});

test('never caches account/order responses or reads persisted bearer tokens', async () => {
  const tokens = [];
  globalThis.fetch = async (_url, options) => {
    tokens.push(options.headers.Authorization);
    return response({ user: options.headers.Authorization });
  };
  localStorage.setItem('yaans_token', 'one');
  await apiRequest('/auth/me');
  await apiRequest('/auth/me');
  localStorage.setItem('yaans_token', 'two');
  await apiRequest('/auth/me');
  await apiRequest('/orders/my-orders');
  assert.deepEqual(tokens, [undefined, undefined, undefined, undefined]);
  assert.equal(getCachedApiResponse('/auth/me'), null);
  assert.equal(getCachedApiResponse('/orders/my-orders'), null);
});

test('cookie session changes isolate in-flight account reads and mutations carry CSRF proof',async()=>{
  const pending=[];
  globalThis.fetch=(_url,options)=>new Promise(resolve=>pending.push({resolve,options}));
  document.cookie='yaans_csrf=first-session';const first=apiRequest('/auth/me');
  document.cookie='yaans_csrf=second-session';const second=apiRequest('/auth/me');
  assert.equal(pending.length,2);
  pending[0].resolve(response({user:'first'}));pending[1].resolve(response({user:'second'}));
  assert.equal((await first).user,'first');assert.equal((await second).user,'second');
  let sent;globalThis.fetch=async(_url,options)=>{sent=options;return response({saved:true});};
  await apiRequest('/auth/profile',{method:'PUT',body:'{}'});
  assert.equal(sent.credentials,'same-origin');assert.equal(sent.headers['X-CSRF-Token'],'second-session');assert.equal(sent.headers.Authorization,undefined);
});

test('successful edits invalidate catalog data, while cart quotes retain it', async () => {
  globalThis.fetch = async () => response({ products: [] });
  await apiRequest('/marketplace/products');
  await apiRequest('/orders/quote', { method: 'POST', body: '{}' });
  assert.ok(getCachedApiResponse('/marketplace/products'));
  await apiRequest('/seller/products/one', { method: 'PUT', body: '{}' });
  assert.equal(getCachedApiResponse('/marketplace/products'), null);
});

test('an older in-flight response cannot repopulate the cache after an edit', async () => {
  let finishRead;
  globalThis.fetch = (_url, options) => options.method === 'PUT'
    ? Promise.resolve(response({ updated: true }))
    : new Promise((resolve) => { finishRead = () => resolve(response({ outdated: true })); });
  const oldRead = apiRequest('/marketplace/products');
  await apiRequest('/seller/products/one', { method: 'PUT', body: '{}' });
  finishRead();
  await oldRead;
  assert.equal(getCachedApiResponse('/marketplace/products'), null);
});

test('failed requests are retried and preserve their HTTP status', async () => {
  let calls = 0;
  globalThis.fetch = async () => ++calls === 1 ? response({ message: 'Unavailable' }, 503) : response({ products: [] });
  await assert.rejects(apiRequest('/marketplace/products'), (error) => error.status === 503);
  assert.deepEqual(await apiRequest('/marketplace/products'), { products: [] });
  assert.equal(calls, 2);
});

test('no-store bypasses both cache reads and writes', async () => {
  let calls = 0;
  globalThis.fetch = async () => response({ version: ++calls });
  await apiRequest('/marketplace/products', { cache: 'no-store' });
  assert.equal(getCachedApiResponse('/marketplace/products'), null);
  await apiRequest('/marketplace/products', { cache: 'no-store' });
  assert.equal(calls, 2);
});

test('image sizing preserves other hosts, existing crops and signed URLs', () => {
  const source = 'https://res.cloudinary.com/example/image/upload/v123/products/item.jpg';
  assert.equal(imageUrl(source, 640), 'https://res.cloudinary.com/example/image/upload/f_auto,q_auto:good,c_limit,w_640/v123/products/item.jpg');
  assert.match(imageSrcSet(source), /960w$/);
  for (const unchanged of ['/local.jpg', 'https://images.unsplash.com/photo?w=600', source.replace('/v123/', '/c_crop/v123/'), source.replace('/v123/', '/s--signature--/v123/')]) {
    assert.equal(imageUrl(unchanged, 640), unchanged);
    assert.equal(imageSrcSet(unchanged), undefined);
  }
});

test('image URL validator allows only safe internal paths and credential-free HTTPS URLs', () => {
  for (const allowed of ['/brand/yaans-mark-dark.png', 'https://res.cloudinary.com/example/image/upload/v1/cat.webp', 'https://images.unsplash.com/photo-1?w=400']) {
    assert.equal(isSafeImageUrl(allowed), true);
  }
  for (const blocked of ['', '   ', null, undefined, 'javascript:alert(1)', 'data:image/svg+xml,<svg/>', 'http://example.com/a.jpg', '//evil.example/a.jpg', 'https://user:pass@evil.example/a.jpg', '/%2fevil.example/a.jpg']) {
    assert.equal(isSafeImageUrl(blocked), false);
  }
});
