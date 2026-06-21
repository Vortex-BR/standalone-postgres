import assert from 'node:assert/strict';

const baseUrl = process.env.SMOKE_BASE_URL || 'http://127.0.0.1:3100';
const email = process.env.SMOKE_ADMIN_EMAIL || 'admin@example.com';
const password = process.env.SMOKE_ADMIN_PASSWORD || 'secret123';
const automationToken = process.env.SMOKE_AUTOMATION_TOKEN || 'test-automation-token';
let cookie = '';

async function browser(path, options = {}) {
  const response = await fetch(`${baseUrl}/api/v1${path}`, {
    ...options,
    headers: {
      origin: baseUrl,
      cookie,
      ...(options.body instanceof FormData ? {} : { 'content-type': 'application/json' }),
      ...options.headers,
    },
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(`${options.method || 'GET'} ${path}: ${response.status} ${JSON.stringify(payload)}`);
  return payload.data;
}

async function automation(path, body) {
  const response = await fetch(`${baseUrl}/api/v1/dispatch${path}`, {
    method: body ? 'POST' : 'GET',
    headers: {
      authorization: `Bearer ${automationToken}`,
      ...(body ? { 'content-type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(`${path}: ${response.status} ${JSON.stringify(payload)}`);
  return payload.data;
}

const health = await fetch(`${baseUrl}/health`).then((response) => response.json());
assert.equal(health.ok, true);
assert.equal(health.database, 'connected');

const loginResponse = await fetch(`${baseUrl}/api/v1/auth/login`, {
  method: 'POST',
  headers: { origin: baseUrl, 'content-type': 'application/json' },
  body: JSON.stringify({ email, password }),
});
assert.equal(loginResponse.ok, true);
cookie = loginResponse.headers.get('set-cookie').split(';')[0];
assert.ok(cookie.startsWith('sid='));

const me = await browser('/auth/me');
assert.equal(me.user.email, email);

await browser('/settings/global', {
  method: 'POST',
  body: JSON.stringify({
    evolutionBaseUrl: 'http://127.0.0.1:3198',
    n8nWebhookBaseUrl: 'http://127.0.0.1:3199',
    automationToken,
    defaultMinSec: 0,
    defaultMaxSec: 1,
    defaultMaxAttempts: 3,
  }),
});
await browser('/settings/user-config', {
  method: 'POST',
  body: JSON.stringify({
    workflowId: 'smoke',
    webhookPath: 'hook',
    resolvedWebhookUrl: null,
    evolutionInstance: 'smoke-instance',
  }),
});

const campaign = await browser('/campaigns', {
  method: 'POST',
  body: JSON.stringify({
    name: `Smoke ${Date.now()}`,
    description: 'Teste ponta a ponta',
    minSec: 0,
    maxSec: 1,
    safeModeEnabled: true,
  }),
});
await browser(`/campaigns/${campaign.id}/messages`, {
  method: 'POST',
  body: JSON.stringify({
    name: 'Principal',
    text: 'Olá {name} de {city}',
    weight: 1,
    active: true,
  }),
});

const importForm = new FormData();
importForm.append(
  'file',
  new Blob(['Nome,Telefone,Cidade\nContato CSV,11987654320,São Paulo'], { type: 'text/csv' }),
  'contatos.csv',
);
const importPreview = await browser(`/campaigns/${campaign.id}/contacts/import-preview`, {
  method: 'POST',
  body: importForm,
});
assert.equal(importPreview.validCount, 1);
const importResult = await browser(`/campaigns/${campaign.id}/contacts/import-confirm`, {
  method: 'POST',
  body: JSON.stringify({ batchId: importPreview.id, duplicateStrategy: 'skip' }),
});
assert.equal(importResult.imported, 1);

for (let index = 1; index < 3; index++) {
  await browser(`/campaigns/${campaign.id}/contacts`, {
    method: 'POST',
    body: JSON.stringify({
      name: `Contato ${index}`,
      phone: `1198765432${index}`,
      customFields: { city: 'São Paulo' },
    }),
  });
}

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Z8n8AAAAASUVORK5CYII=', 'base64');
const mediaForm = new FormData();
mediaForm.append('file', new Blob([png], { type: 'image/png' }), 'pixel.png');
await browser(`/campaigns/${campaign.id}/media`, { method: 'POST', body: mediaForm });

const ready = await browser(`/campaigns/${campaign.id}`);
assert.equal(ready.status, 'ready');
assert.equal(ready.totalContacts, 3);

await browser(`/campaigns/${campaign.id}/start`, {
  method: 'POST',
  body: JSON.stringify({ confirmed: true }),
});

const config = await automation(`/config?campaignId=${campaign.id}`);
assert.equal(config.evolutionInstance, 'smoke-instance');
assert.equal('evolutionApiKey' in config, false);

const [first, second] = await Promise.all([
  automation('/next', { campaignId: campaign.id, workerId: 'worker-a' }),
  automation('/next', { campaignId: campaign.id, workerId: 'worker-b' }),
]);
assert.equal(first.hasNext, true);
assert.equal(second.hasNext, true);
assert.notEqual(first.contact.id, second.contact.id);

await automation('/result', {
  campaignId: campaign.id,
  contactId: first.contact.id,
  messageVariationId: first.message.id,
  attemptId: first.attemptId,
  status: 'sent',
  evolutionResponse: { ok: true },
});
const idempotent = await automation('/result', {
  campaignId: campaign.id,
  contactId: first.contact.id,
  messageVariationId: first.message.id,
  attemptId: first.attemptId,
  status: 'sent',
  evolutionResponse: { ok: true },
});
assert.equal(idempotent.idempotent, true);
await automation('/result', {
  campaignId: campaign.id,
  contactId: second.contact.id,
  messageVariationId: second.message.id,
  attemptId: second.attemptId,
  status: 'failed',
  error: 'falha simulada',
});

await browser(`/campaigns/${campaign.id}/pause`, { method: 'POST', body: '{}' });
const paused = await automation('/next', { campaignId: campaign.id, workerId: 'worker-c' });
assert.equal(paused.reason, 'campaign_paused');
await browser(`/campaigns/${campaign.id}/resume`, { method: 'POST', body: '{}' });

const remainingIds = [];
for (const workerId of ['worker-c', 'worker-d']) {
  const item = await automation('/next', { campaignId: campaign.id, workerId });
  assert.equal(item.hasNext, true);
  remainingIds.push(item.contact.id);
  await automation('/result', {
    campaignId: campaign.id,
    contactId: item.contact.id,
    messageVariationId: item.message.id,
    attemptId: item.attemptId,
    status: 'sent',
    evolutionResponse: { ok: true },
  });
}
assert.ok(remainingIds.includes(second.contact.id));
assert.equal(new Set([first.contact.id, ...remainingIds]).size, 3);

const completed = await automation('/next', { campaignId: campaign.id, workerId: 'worker-e' });
assert.equal(completed.reason, 'campaign_completed');
const stats = await browser(`/campaigns/${campaign.id}/stats`);
assert.equal(stats.status, 'completed');
assert.equal(stats.totalSent, 3);

console.log(JSON.stringify({
  ok: true,
  campaignId: campaign.id,
  concurrentContacts: [first.contact.id, second.contact.id],
  totalSent: stats.totalSent,
}));
