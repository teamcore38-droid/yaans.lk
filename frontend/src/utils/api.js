import { apiFailure, rateLimitFailure, announceRateLimit } from './retryAfter.js';

const API_BASE = import.meta.env?.VITE_API_URL || '/api';
const responses = new Map();
const pendingRequests = new Map();
const STORAGE_PREFIX = 'yaans_catalog_v1:';
const MAX_CACHE_ENTRIES = 40;
const cooldowns = new Map();
let cacheGeneration = 0;

export function clearRequestCooldowns() { cooldowns.clear(); }

function cooldownKey(endpoint, method, session, body) {
  const url = new URL(endpoint, 'http://api.local');
  let identity = '';
  if (/\/auth\/(?:admin\/|staff\/)?login$/.test(url.pathname) && typeof body === 'string') {
    try { const email=JSON.parse(body).email; if(typeof email==='string')identity=email.trim().toLowerCase().slice(0,254); } catch { /* Invalid bodies are validated by the server. */ }
  }
  const search = url.pathname === '/marketplace/products' && url.searchParams.get('q')?.trim() ? ':search' : '';
  return `${method}:${url.pathname}${search}:${session}:${identity}`;
}

export function browserSessionKey() {
  if(typeof document==='undefined')return '';
  const entries=document.cookie.split(';').map(value=>value.trim());
  for(const name of ['__Host-yaans_csrf','yaans_csrf']){
    const value=entries.find(entry=>entry.startsWith(`${name}=`));
    if(value){try{return decodeURIComponent(value.slice(name.length+1));}catch{return '';}}
  }
  return '';
}

function catalogKey(endpoint) {
  const url = new URL(endpoint, 'http://catalog.local');
  if (!/^\/marketplace\/(home|categories|districts|recommendations|products(?:\/[^/]+)?|sellers\/[^/]+)$/.test(url.pathname)) {
    return null;
  }
  url.searchParams.sort();
  return `${url.pathname}${url.search}`;
}

export function getCachedApiResponse(endpoint) {
  const key = catalogKey(endpoint);
  if (!key) return null;
  let entry = responses.get(key);
  // Keep the first screen warm across reloads, without storing account/order data.
  if (!entry && (key === '/marketplace/home' || key === '/marketplace/categories')) {
    try {
      entry = JSON.parse(sessionStorage.getItem(`${STORAGE_PREFIX}${key}`));
    } catch { /* Storage can be unavailable or full. */ }
  }
  if (!entry || entry.expiresAt <= Date.now()) {
    responses.delete(key);
    try { sessionStorage.removeItem(`${STORAGE_PREFIX}${key}`); } catch { /* Storage is optional. */ }
    return null;
  }
  if (!responses.has(key)) {
    responses.set(key, entry);
    if (responses.size > MAX_CACHE_ENTRIES) responses.delete(responses.keys().next().value);
  }
  return entry.data;
}

function cacheResponse(key, data) {
  const ttl = key === '/marketplace/categories' ? 60000 : 15000;
  const entry = { data, expiresAt: Date.now() + ttl };
  responses.delete(key);
  responses.set(key, entry);
  if (responses.size > MAX_CACHE_ENTRIES) responses.delete(responses.keys().next().value);
  if (key === '/marketplace/home' || key === '/marketplace/categories') {
    try {
      const serialized = JSON.stringify(entry);
      if (serialized.length < 128000) sessionStorage.setItem(`${STORAGE_PREFIX}${key}`, serialized);
      else sessionStorage.removeItem(`${STORAGE_PREFIX}${key}`);
    } catch { /* Caching must never prevent navigation. */ }
  }
}

export function invalidateCatalogCache() {
  cacheGeneration++;
  responses.clear();
  try {
    sessionStorage.removeItem(`${STORAGE_PREFIX}/marketplace/home`);
    sessionStorage.removeItem(`${STORAGE_PREFIX}/marketplace/categories`);
  } catch { /* Storage can be unavailable. */ }
}

export function formatLkr(amount) {
  const num = Number(amount) || 0;
  return `Rs. ${num.toLocaleString('en-LK')}`;
}

export async function apiRequest(endpoint, options = {}) {
  const method = (options.method || 'GET').toUpperCase();
  const publicKey = method === 'GET' && !options.headers ? catalogKey(endpoint) : null;
  const canCache = publicKey && options.cache !== 'no-store' && options.cache !== 'reload';
  if (canCache) {
    const cached = getCachedApiResponse(endpoint);
    if (cached) return cached;
  }
  // Public catalog responses are identical for guests and signed-in users.
  const session = browserSessionKey();
  const coolingKey = cooldownKey(endpoint, method, session, options.body);
  const deadline = cooldowns.get(coolingKey);
  if (deadline > Date.now()) {
    const error=rateLimitFailure(Math.ceil((deadline-Date.now())/1000));
    announceRateLimit(error);
    throw error;
  }
  if(deadline)cooldowns.delete(coolingKey);
  const headers = {
    ...(options.body && !(options.body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}),
    'X-Yaans-Client':'browser',
    ...(!['GET','HEAD','OPTIONS'].includes(method)&&session?{'X-CSRF-Token':session}:{}),
    ...(options.headers || {})
  };

  const generation = cacheGeneration;
  const requestKey = `${generation}:${publicKey || endpoint}:${publicKey?'':session}`;
  const canShare = method === 'GET' && !options.signal && !options.headers && options.cache !== 'no-store' && options.cache !== 'reload';
  if (canShare && pendingRequests.has(requestKey)) return pendingRequests.get(requestKey);

  const request = (async () => {
    const response = await fetch(`${API_BASE}${endpoint}`, { ...options, credentials:'same-origin', headers });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = apiFailure(response,data);
      if(error.status===429){
        cooldowns.set(coolingKey,error.retryAt);
        if(cooldowns.size>128)cooldowns.delete(cooldowns.keys().next().value);
      }
      throw error;
    }
    if (publicKey && options.cache !== 'no-store' && generation === cacheGeneration) {
      cacheResponse(publicKey, data);
      if (publicKey === '/marketplace/home' && data.categories) {
        cacheResponse('/marketplace/categories', {
          categories: data.categories,
          ...(data.businessSettings ? {
            businessSettings: data.businessSettings,
            businessVersion: data.businessVersion || 0,
            businessEffectiveAt: data.businessEffectiveAt || null,
            codEnabledGlobally: data.codEnabledGlobally,
            commissionRates: data.commissionRates
          } : {})
        });
      }
    }
    if (method !== 'GET' && method !== 'HEAD' && endpoint !== '/orders/quote' && endpoint !== '/auth/login') {
      invalidateCatalogCache();
    }
    return data;
  })();
  if (canShare) pendingRequests.set(requestKey, request);
  try {
    return await request;
  } finally {
    if (canShare && pendingRequests.get(requestKey) === request) pendingRequests.delete(requestKey);
  }
}
