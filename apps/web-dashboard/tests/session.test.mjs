import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { createServer } from 'vite';

const MINUTE = 60;
const DAY = 24 * 60 * MINUTE;

let vite;
let session;
let requests;

/** A token that ends in the given number of seconds. */
function token(seconds) {
  const payload = { exp: Math.floor(Date.now() / 1000) + seconds };
  return `header.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.signature`;
}

function signIn(user) {
  localStorage.clear();
  for (const [key, value] of Object.entries({ isLoggedIn: 'true', ...user })) {
    localStorage.setItem(key, value);
  }
}

before(async () => {
  const items = new Map();
  globalThis.localStorage = {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => items.set(key, String(value)),
    removeItem: (key) => items.delete(key),
    clear: () => items.clear(),
  };
  globalThis.window = new EventTarget();
  globalThis.fetch = async (url) => {
    requests.push(new URL(url).pathname);
    return Response.json({ access_token: token(60 * MINUTE), refresh_token: token(7 * DAY) });
  };
  vite = await createServer({
    configFile: false,
    logLevel: 'error',
    optimizeDeps: { noDiscovery: true },
    server: { middlewareMode: true, watch: null, ws: false },
  });
  session = await vite.ssrLoadModule('/src/utils/session.ts');
});

after(() => vite.close());

beforeEach(() => {
  requests = [];
});

test('an admin who keeps the page open stays signed in', async () => {
  signIn({ token: token(60 * MINUTE), refreshToken: token(7 * DAY) });
  assert.equal(await session.ensureValidSession(), true);
  assert.deepEqual(requests, []);

  localStorage.setItem('token', token(-MINUTE));
  assert.equal(await session.ensureValidSession(), true);
  assert.deepEqual(requests, ['/api/v1/auth/refresh']);
  assert.equal(session.isJwtExpired(localStorage.getItem('token')), false);
});

test('a customer who keeps the page open stays signed in', async () => {
  signIn({ token: token(7 * DAY) });
  await session.ensureValidSession();
  assert.deepEqual(requests, []);

  localStorage.setItem('token', token(5 * DAY));
  await session.ensureValidSession();
  assert.deepEqual(requests, ['/api/v1/users/session/refresh']);
});

test('checks at the same time share one request', async () => {
  signIn({ token: token(MINUTE), refreshToken: token(7 * DAY) });

  await Promise.all([session.ensureValidSession(), session.ensureValidSession()]);
  assert.deepEqual(requests, ['/api/v1/auth/refresh']);
});
