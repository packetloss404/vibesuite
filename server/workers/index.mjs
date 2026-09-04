import * as luma from './luma.mjs';
import * as headless from './headless.mjs';
import * as devpost from './devpost.mjs';

export const workers = { luma, headless, devpost };

const publicAgents = {
  vibe_events: {
    name: 'vibe_events',
    label: 'Vibe Coding Events',
    members: ['luma', 'headless'],
  },
  hackathons: {
    name: 'hackathons',
    label: 'Hackathon Events',
    members: ['devpost'],
  },
};

const statusMap = {};
for (const name of Object.keys(workers)) {
  statusMap[name] = { name, state: 'idle', lastRun: null, lastResult: null, lastError: null, runs: 0 };
}

/** Wrap a worker's run() so its state, timing, and last error get tracked.
 *  States: 'busy' (running now), 'idle' (last tick OK), 'error' (last tick failed). */
function track(name, fn) {
  const s = statusMap[name];
  if (!s) return Promise.reject(new Error('unknown worker: ' + name));
  if (s.state === 'busy') return Promise.resolve({ skipped: true, reason: 'already running' });
  s.state = 'busy';
  const active = Promise.resolve()
    .then(fn)
    .then((result) => {
      s.lastRun = new Date().toISOString();
      s.lastResult = result;
      const errors = resultErrors(result);
      if (errors.length) throw new Error(errors.join('; '));
      s.lastError = null;
      s.runs++;
      s.state = 'idle';
      return result;
    }).catch((error) => {
      s.lastRun = new Date().toISOString();
      s.lastError = error.message;
      s.state = 'error';
      throw error;
    });
  s.active = active;
  active.finally(() => {
    if (s.active === active) s.active = null;
  }).catch(() => {});
  return active;
}

function resultErrors(result) {
  if (!result || typeof result !== 'object' || result.skipped) return [];
  if (result.error) return [String(result.error)];
  if (Number(result.failures) > 0) return [`${result.failures} source scan(s) failed`];
  return Object.entries(result).flatMap(([name, value]) => resultErrors(value).map((error) => `${name}: ${error}`));
}

export function status() {
  return Object.values(publicAgents).map((agent) => {
    const members = agent.members.map((name) => statusMap[name]).filter(Boolean);
    const state = members.some((row) => row.state === 'busy')
      ? 'busy'
      : members.some((row) => row.state === 'error')
        ? 'error'
        : 'idle';
    const lastRun = members.map((row) => row.lastRun).filter(Boolean).sort().slice(-1)[0] || null;
    const lastError = members.map((row) => row.lastError).filter(Boolean).slice(-1)[0] || null;
    const runs = members.reduce((sum, row) => sum + (row.runs || 0), 0);
    return {
      name: agent.name,
      label: agent.label,
      state,
      lastRun,
      lastError,
      runs,
      members: agent.members,
    };
  });
}

export function startAll() {
  for (const [name, w] of Object.entries(workers)) {
    try {
      w.start?.(() => track(name, () => w.run()));
    } catch (e) {
      console.error(`[workers] ${name} failed to start:`, e);
      statusMap[name].lastError = e.message;
      statusMap[name].state = 'error';
    }
  }
}

export async function stopAll() {
  await Promise.allSettled(Object.values(workers).map((worker) => worker.stop?.()));
  await Promise.allSettled(Object.values(statusMap).map((row) => row.active).filter(Boolean));
}

export async function runOne(name) {
  const agent = publicAgents[name];
  if (agent) {
    const results = {};
    const errors = [];
    for (const member of agent.members) {
      try { results[member] = await track(member, () => workers[member].run()); }
      catch (e) { errors.push(`${member}: ${e.message}`); }
    }
    if (errors.length) throw new Error(errors.join('; '));
    return results;
  }
  const w = workers[name];
  if (!w) throw new Error('no such worker: ' + name);
  return track(name, () => w.run());
}
