const test = require('node:test');
const assert = require('node:assert/strict');
const { buildImportPlan, mapUsersByEmail } = require('./legacy-import-plan');

const userIdByOldId = mapUsersByEmail(
  [{ id: 'old-dad', email: 'Dad@Example.com' }, { id: 'old-gone', email: 'gone@example.com' }],
  [{ id: 'new-dad', email: 'dad@example.com' }],
);

test('maps authors by email and clears authors without a current account', () => {
  const plan = buildImportPlan({
    source: {
      contacts: [{ id: 'c1', name: 'Педіатр', category: 'DOCTOR', phone: '+380 67 000 00 00', createdById: 'old-dad', updatedById: 'old-gone' }],
      tasks: [{ id: 't1', title: 'Щеплення', status: 'TODO', priority: 2, dueAt: new Date('2026-11-01T09:00:00Z'), assigneeId: 'old-dad' }],
    },
    target: { contacts: [], tasks: [] },
    householdId: 'family',
    userIdByOldId,
  });
  assert.equal(plan.contacts[0].householdId, 'family');
  assert.equal(plan.contacts[0].createdById, 'new-dad');
  assert.equal(plan.contacts[0].updatedById, null);
  assert.equal(plan.tasks[0].assigneeId, 'new-dad');
  assert.equal(plan.tasks[0].priority, 2);
});

test('skips records that already exist by id, by name and phone, or by title and due date', () => {
  const plan = buildImportPlan({
    source: {
      contacts: [
        { id: 'c1', name: 'Педіатр', phone: '+380 67 000-00-00' },
        { id: 'c2', name: ' педіатр ', phone: '380670000000' },
        { id: 'c3', name: 'Бабуся', phone: null },
      ],
      tasks: [
        { id: 't1', title: 'Щеплення', dueAt: '2026-11-01T09:00:00.000Z' },
        { id: 't2', title: 'Щеплення', dueAt: '2026-12-01T09:00:00.000Z' },
      ],
    },
    target: {
      contacts: [{ id: 'c3', name: 'Інша назва', phone: null }],
      tasks: [{ id: 'x', title: 'щеплення', dueAt: new Date('2026-11-01T09:00:00Z') }],
    },
    householdId: 'family',
    userIdByOldId,
  });
  assert.deepEqual(plan.contacts.map((row) => row.id), ['c1']);
  assert.deepEqual(plan.skippedContacts.map((row) => row.id), ['c2', 'c3']);
  assert.deepEqual(plan.tasks.map((row) => row.id), ['t2']);
});

test('falls back to safe values for unknown enums', () => {
  const plan = buildImportPlan({
    source: { contacts: [{ id: 'c1', name: 'X', category: 'NANNY' }], tasks: [{ id: 't1', title: 'Y', status: 'ARCHIVED' }] },
    target: { contacts: [], tasks: [] },
    householdId: 'family',
    userIdByOldId,
  });
  assert.equal(plan.contacts[0].category, 'OTHER');
  assert.equal(plan.tasks[0].status, 'TODO');
  assert.equal(plan.tasks[0].priority, 0);
});
