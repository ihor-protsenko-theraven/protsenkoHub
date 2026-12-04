const test = require('node:test');
const assert = require('node:assert/strict');
const { buildImportPlan, buildMeasurementPlan, buildShoppingPlan, mapUsersByEmail } = require('./legacy-import-plan');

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

test('merges shopping lists by name, keeps the default list single and skips items already there', () => {
  const plan = buildShoppingPlan({
    source: {
      lists: [
        { id: 'l-food', name: 'Продукти', isDefault: true },
        { id: 'l-week', name: 'Справи на тиждень', isDefault: false },
      ],
      items: [
        { id: 'i1', listId: 'l-food', name: 'Молоко', qty: 2, isChecked: true, createdById: 'old-dad' },
        { id: 'i2', listId: 'l-food', name: ' хліб ', qty: 0 },
        { id: 'i3', listId: 'l-week', name: 'Вайфай', isChecked: false },
      ],
    },
    target: {
      lists: [{ id: 'new-food', name: 'Їжа', isDefault: true }],
      items: [{ id: 'x', listId: 'new-food', name: 'Хліб' }],
    },
    householdId: 'family',
    userIdByOldId,
  });
  assert.deepEqual(plan.lists.map((list) => [list.name, list.isDefault]), [['Справи на тиждень', false]]);
  assert.equal(plan.mergedLists, 1);
  assert.deepEqual(plan.items.map((item) => [item.name, item.listId]), [['Молоко', 'new-food'], ['Вайфай', 'l-week']]);
  assert.equal(plan.items[0].createdById, 'new-dad');
  assert.equal(plan.items[0].qty, 2);
  assert.deepEqual(plan.skippedItems.map((item) => item.id), ['i2']);
});

test('creates the child profile only when the new household has none and skips equal measurement moments', () => {
  const measurements = [
    { id: 'm1', measuredAt: new Date('2026-10-31T00:00:00Z'), weightKg: '6.9', heightCm: 65.5, headCircumferenceCm: null },
    { id: 'm2', measuredAt: new Date('2026-11-07T00:00:00Z'), weightKg: 7.25 },
  ];
  const fresh = buildMeasurementPlan({
    source: { child: { id: 'old-child', name: 'Соломія', birthDate: '2026-06-01' }, measurements },
    target: { child: null, measurements: [] },
    householdId: 'family',
    userIdByOldId,
  });
  assert.equal(fresh.child.name, 'Соломія');
  assert.deepEqual(fresh.measurements.map((row) => [row.childId, row.weightKg]), [['old-child', 6.9], ['old-child', 7.25]]);

  const existing = buildMeasurementPlan({
    source: { child: { id: 'old-child', name: 'Соломія' }, measurements },
    target: { child: { id: 'new-child' }, measurements: [{ id: 'other', measuredAt: '2026-11-07T00:00:00.000Z' }] },
    householdId: 'family',
    userIdByOldId,
  });
  assert.equal(existing.child, null);
  assert.deepEqual(existing.measurements.map((row) => [row.id, row.childId]), [['m1', 'new-child']]);
  assert.deepEqual(existing.skippedMeasurements.map((row) => row.id), ['m2']);
});
