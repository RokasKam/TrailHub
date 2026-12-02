// The gateway's rate limit can't be dodged by inventing tokens or forwarded addresses, and a signed-in user is not
// held up by anonymous traffic from the same address. Uses up this address's anonymous allowance for a minute.
const BASE = process.env.BASE ?? 'http://localhost:8080';
const status = (headers) => fetch(`${BASE}/api/trails`, { headers }).then(async (r) => (await r.arrayBuffer(), r.status));
const check = (ok, what) => {
  console.log(`${ok ? '✓' : '✗'} ${what}`);
  if (!ok) process.exitCode = 1;
};

/** Sends `count` requests, 20 at a time, and counts the answers by status. */
async function burst(count, headers) {
  const counts = {};
  for (let i = 0; i < count; i += 20) {
    for (const s of await Promise.all(Array.from({ length: Math.min(20, count - i) }, (_, j) => status(headers(i + j))))) counts[s] = (counts[s] ?? 0) + 1;
  }
  return counts;
}

// 620 = more than two allowances, so a window that turns over halfway can't hide a missing limit.
const forged = await burst(620, (i) => ({ Authorization: `Bearer forged-${i}`, 'X-Forwarded-For': `203.0.113.${i % 250}` }));
check((forged[429] ?? 0) > 0, `forged tokens and addresses share one allowance (${JSON.stringify(forged)})`);

if (process.env.AUTH_MODE !== 'Auth0') {
  const user = await status({ Authorization: `Dev rate-${Date.now()}` });
  check(user === 200, `a signed-in user at the same address still gets through (${user})`);
}
