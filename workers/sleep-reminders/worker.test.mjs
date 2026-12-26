import test from 'node:test';
import assert from 'node:assert/strict';
import worker, { SleepReminderAlarm } from './worker.mjs';

function createMemoryKv(initial = null) {
  let stored = initial ? JSON.stringify(initial) : null;
  return {
    async get(_key, type) {
      if (stored === null) return null;
      return type === 'json' ? JSON.parse(stored) : stored;
    },
    async put(_key, value) {
      stored = value;
    },
    snapshot() {
      return stored ? JSON.parse(stored) : null;
    },
  };
}

test('missing KV stops cron before contacting the API', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch');
  await assert.rejects(
    worker.scheduled({}, {
      APP_ORIGIN: 'https://family.example',
      CRON_SECRET: 'test-secret',
    }),
    /REMINDER_SCHEDULE is required/,
  );
  assert.equal(fetch.mock.callCount(), 0);
});

test('scheduled worker skips API call when nextReminderAt is still in the future', async () => {
  const previous = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    return { ok: true, status: 200, async json() { return { sent: 0, nextReminderAt: null }; } };
  };
  const kv = createMemoryKv({
    nextReminderAt: new Date(Date.now() + 30 * 60_000).toISOString(),
    checkedAt: Date.now(),
    dirty: false,
  });
  try {
    await worker.scheduled({}, {
      APP_ORIGIN: 'https://family.example',
      CRON_SECRET: 'test-secret',
      REMINDER_SCHEDULE: kv,
    });
    assert.equal(calls, 0);
  } finally {
    globalThis.fetch = previous;
  }
});

test('scheduled worker wakes API when nextReminderAt is due and stores updated schedule', async () => {
  const previous = globalThis.fetch;
  let calls = 0;
  const next = new Date(Date.now() + 10 * 60_000).toISOString();
  globalThis.fetch = async () => {
    calls += 1;
    return { ok: true, status: 200, async json() { return { sent: 1, nextReminderAt: next }; } };
  };
  const kv = createMemoryKv({
    nextReminderAt: new Date(Date.now() + 15_000).toISOString(),
    checkedAt: Date.now() - 10 * 60_000,
    dirty: false,
  });
  try {
    await worker.scheduled({}, {
      APP_ORIGIN: 'https://family.example',
      CRON_SECRET: 'test-secret',
      REMINDER_SCHEDULE: kv,
    });
    assert.equal(calls, 1);
    assert.equal(kv.snapshot().nextReminderAt, next);
    assert.equal(kv.snapshot().dirty, false);
  } finally {
    globalThis.fetch = previous;
  }
});

test('a 24-hour API outage backs off to hourly probes', async (t) => {
  let now = 0;
  t.mock.method(Date, 'now', () => now);
  const fetch = t.mock.method(globalThis, 'fetch', async () => ({ ok: false, status: 503 }));
  const env = {
    APP_ORIGIN: 'https://family.example',
    CRON_SECRET: 'test-secret',
    REMINDER_SCHEDULE: createMemoryKv(),
  };
  for (let minute = 0; minute < 1_440; minute++) {
    now = minute * 60_000;
    await worker.scheduled({}, env).catch((error) => {
      assert.match(error.message, /503/);
    });
  }
  assert.equal(fetch.mock.callCount(), 28);
  assert.equal(fetch.mock.calls[0].arguments[1].headers.Authorization, 'Bearer test-secret');
  assert.ok(fetch.mock.calls[0].arguments[1].signal instanceof AbortSignal);
});

test('alarm dispatches at the next deadline and stops once there is no reminder', async (t) => {
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  let stored;
  let alarmAt;
  const storage = {
    async get() { return stored; },
    async put(_key, value) { stored = value; },
    async setAlarm(when) { alarmAt = when; },
    async deleteAlarm() { alarmAt = null; },
  };
  const due = now + 10 * 60_000;
  let nextReminderAt = new Date(due).toISOString();
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ nextReminderAt }));
  const env = { APP_ORIGIN: 'https://family.example', CRON_SECRET: 'test-secret', REMINDER_MODE: 'alarm' };
  const object = new SleepReminderAlarm({ storage, blockConcurrencyWhile: (run) => run() }, env);
  const initialize = () => object.fetch(new Request('https://reminder.internal/initialize', { method: 'POST' }));

  await initialize();
  now = alarmAt;
  await object.alarm();
  assert.equal(alarmAt, due - 60_000);
  now = alarmAt;
  await object.alarm();
  assert.equal(alarmAt, due);
  now = alarmAt;
  nextReminderAt = null;
  await object.alarm();
  await initialize();
  assert.equal(alarmAt, null);
  assert.equal(fetch.mock.callCount(), 3);
});

test('a linked API is rechecked every six hours instead of hourly', async (t) => {
  let now = 0;
  t.mock.method(Date, 'now', () => now);
  const fetch = t.mock.method(globalThis, 'fetch', async () => ({
    ok: true,
    status: 200,
    async json() { return { sent: 0, nextReminderAt: null, schedulerLinked: true }; },
  }));
  const env = {
    APP_ORIGIN: 'https://family.example',
    CRON_SECRET: 'test-secret',
    REMINDER_SCHEDULE: createMemoryKv(),
  };
  for (let minute = 0; minute < 1_440; minute++) {
    now = minute * 60_000;
    await worker.scheduled({}, env);
  }
  assert.equal(fetch.mock.callCount(), 4);
  assert.equal(env.REMINDER_SCHEDULE.snapshot().linked, true);
});

test('an unlinked API keeps the hourly safety recheck', async (t) => {
  let now = 0;
  t.mock.method(Date, 'now', () => now);
  const fetch = t.mock.method(globalThis, 'fetch', async () => ({
    ok: true,
    status: 200,
    async json() { return { sent: 0, nextReminderAt: null }; },
  }));
  const env = {
    APP_ORIGIN: 'https://family.example',
    CRON_SECRET: 'test-secret',
    REMINDER_SCHEDULE: createMemoryKv(),
  };
  for (let minute = 0; minute < 1_440; minute++) {
    now = minute * 60_000;
    await worker.scheduled({}, env);
  }
  assert.equal(fetch.mock.callCount(), 24);
});

test('keep-awake pings /health once per interval without touching the reminder schedule', async (t) => {
  const store = new Map([['sleep-reminder-schedule', JSON.stringify({
    nextReminderAt: new Date(Date.now() + 30 * 60_000).toISOString(),
    checkedAt: Date.now(),
    dirty: false,
  })]]);
  const kv = {
    async get(key, type) {
      const value = store.get(key) ?? null;
      return value !== null && type === 'json' ? JSON.parse(value) : value;
    },
    async put(key, value) { store.set(key, value); },
  };
  const urls = [];
  t.mock.method(globalThis, 'fetch', async (url) => {
    urls.push(String(url));
    return { ok: true, status: 200, async json() { return { ok: true }; } };
  });
  const env = {
    APP_ORIGIN: 'https://family.example',
    CRON_SECRET: 'test-secret',
    REMINDER_SCHEDULE: kv,
    KEEP_AWAKE_MINUTES: '10',
  };
  const schedule = store.get('sleep-reminder-schedule');

  await worker.scheduled({}, env);
  await worker.scheduled({}, env);
  assert.deepEqual(urls, ['https://family.example/api/v1/health']);
  assert.equal(store.get('sleep-reminder-schedule'), schedule);

  store.set('keep-awake', JSON.stringify({ pingedAt: Date.now() - 10 * 60_000 }));
  await worker.scheduled({}, env);
  assert.equal(urls.length, 2);
});

test('a failed keep-awake ping does not stop reminder dispatch', async (t) => {
  const store = new Map();
  const kv = {
    async get(key, type) {
      const value = store.get(key) ?? null;
      return value !== null && type === 'json' ? JSON.parse(value) : value;
    },
    async put(key, value) { store.set(key, value); },
  };
  t.mock.method(console, 'error', () => {});
  t.mock.method(globalThis, 'fetch', async (url) => String(url).endsWith('/health')
    ? { ok: false, status: 503 }
    : { ok: true, status: 200, async json() { return { nextReminderAt: null }; } });

  await worker.scheduled({}, {
    APP_ORIGIN: 'https://family.example',
    CRON_SECRET: 'test-secret',
    REMINDER_SCHEDULE: kv,
    KEEP_AWAKE_MINUTES: '10',
  });
  assert.equal(JSON.parse(store.get('sleep-reminder-schedule')).dirty, false);
});
