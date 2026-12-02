// Events survive a RabbitMQ outage: a hike saved while the broker is down still reaches the Profile service once it's
// back, and retrying the upload doesn't count it twice. Stops and starts the compose "rabbitmq" service.
// Run from backend/ against a stack in Development auth mode.
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

const BASE = process.env.BASE ?? 'http://localhost:8080';
const user = `outbox-${Date.now()}`;
const headers = { Authorization: `Dev ${user}`, 'Content-Type': 'application/json' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const compose = (...args) => execFileSync('docker', ['compose', ...args], { stdio: ['ignore', 'ignore', 'inherit'] });

const call = async (method, path, body) => {
  const res = await fetch(BASE + path, { method, headers, body: body && JSON.stringify(body), signal: AbortSignal.timeout(20_000) });
  return { status: res.status, data: await res.json().catch(() => null) };
};
const check = (ok, what) => {
  console.log(`${ok ? '✓' : '✗'} ${what}`);
  if (!ok) process.exitCode = 1;
};
const hike = () => ({
  name: 'Outbox hike',
  trailId: null,
  notes: null,
  segments: [[0, 1, 2, 3].map((i) => ({ latitude: 54.68 + i * 0.001, longitude: 25.28, elevation: 100, timestampUtc: new Date(Date.now() - 600_000 + i * 60_000).toISOString() }))],
});
const completed = async () => (await call('GET', '/api/profiles/me')).data?.totals?.completedHikes;

/** Polls until `fn` returns `expected`, and returns what it last saw. */
async function eventually(fn, expected, ms) {
  const until = Date.now() + ms;
  for (;;) {
    const value = await fn().catch((e) => e.name);
    if (value === expected || Date.now() > until) return value;
    await sleep(500);
  }
}

// The services must be up first, or a 502 would look like the outage.
for (const path of ['/api/profiles/me', '/api/activities']) {
  const status = await eventually(async () => (await call('GET', path)).status, 200, 60_000);
  if (status !== 200) throw new Error(`${path} isn't ready (${status})`);
}

const before = await completed();
check(before === 0, `a new profile has no hikes (${before})`);

const id = randomUUID();
compose('stop', 'rabbitmq');
try {
  const started = Date.now();
  const first = await call('PUT', `/api/activities/${id}`, hike()).catch((e) => ({ status: e.name }));
  check(first.status < 300, `a hike is saved while RabbitMQ is down (${first.status}, ${Date.now() - started} ms)`);
} finally {
  compose('up', '-d', '--wait', 'rabbitmq');
}

const retry = await call('PUT', `/api/activities/${id}`, hike()).catch((e) => ({ status: e.name }));
check(retry.status < 300, `uploading it again succeeds (${retry.status})`);
const after = await eventually(completed, 1, 90_000);
check(after === 1, `the profile counts the hike once RabbitMQ is back (${after})`);

await call('PUT', `/api/activities/${id}`, hike());
await sleep(5_000);
const final = await completed();
check(final === 1, `uploading it again doesn't count it twice (${final})`);

const deleted = await call('DELETE', `/api/activities/${id}`);
check(deleted.status < 300, `the hike can be deleted (${deleted.status})`);
const removed = await eventually(completed, 0, 20_000);
check(removed === 0, `the profile drops the deleted hike (${removed})`);
