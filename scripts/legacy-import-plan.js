// Чиста логіка перенесення контактів і задач зі старої бази в нинішню родину.
// Без доступу до бази: її покривають тести в scripts/legacy-import-plan.test.js.

const CONTACT_CATEGORIES = new Set(['DOCTOR', 'TUTOR', 'SCHOOL', 'FAMILY', 'OTHER']);
const TASK_STATUSES = new Set(['TODO', 'IN_PROGRESS', 'DONE']);

function normalizeText(value) {
  return String(value ?? '').trim().toLocaleLowerCase('uk').replace(/\s+/g, ' ');
}

function phoneDigits(value) {
  return String(value ?? '').replace(/\D/g, '');
}

function isoOrEmpty(value) {
  if (!value) return '';
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toISOString();
}

/** Однаковий контакт: та сама назва й той самий номер (лише цифри). */
function contactKey(contact) {
  return `${normalizeText(contact.name)}|${phoneDigits(contact.phone)}`;
}

/** Однакова задача: та сама назва й той самий термін. */
function taskKey(task) {
  return `${normalizeText(task.title)}|${isoOrEmpty(task.dueAt)}`;
}

/**
 * Будує, що саме буде записано в нинішню родину.
 * `userIdByOldId` переводить id авторів зі старої бази в id нинішніх акаунтів (за email);
 * автора без відповідника лишаємо порожнім, як робить і сама база після видалення акаунта.
 */
function buildImportPlan({ source, target, householdId, userIdByOldId }) {
  const mapUser = (oldId) => (oldId && userIdByOldId.get(oldId)) || null;
  const existingIds = new Set([...target.contacts, ...target.tasks].map((row) => row.id));
  const contactKeys = new Set(target.contacts.map(contactKey));
  const taskKeys = new Set(target.tasks.map(taskKey));

  const contacts = [];
  const skippedContacts = [];
  for (const row of source.contacts) {
    const key = contactKey(row);
    if (existingIds.has(row.id) || contactKeys.has(key)) {
      skippedContacts.push(row);
      continue;
    }
    contactKeys.add(key);
    contacts.push({
      id: row.id,
      householdId,
      name: String(row.name).trim(),
      category: CONTACT_CATEGORIES.has(row.category) ? row.category : 'OTHER',
      phone: row.phone ?? null,
      email: row.email ?? null,
      organization: row.organization ?? null,
      notes: row.notes ?? null,
      createdById: mapUser(row.createdById),
      updatedById: mapUser(row.updatedById),
      createdAt: row.createdAt ?? undefined,
      updatedAt: row.updatedAt ?? undefined,
    });
  }

  const tasks = [];
  const skippedTasks = [];
  for (const row of source.tasks) {
    const key = taskKey(row);
    if (existingIds.has(row.id) || taskKeys.has(key)) {
      skippedTasks.push(row);
      continue;
    }
    taskKeys.add(key);
    tasks.push({
      id: row.id,
      householdId,
      title: String(row.title).trim(),
      notes: row.notes ?? null,
      dueAt: row.dueAt ?? null,
      status: TASK_STATUSES.has(row.status) ? row.status : 'TODO',
      priority: Number.isInteger(row.priority) ? row.priority : 0,
      assigneeId: mapUser(row.assigneeId),
      createdById: mapUser(row.createdById),
      updatedById: mapUser(row.updatedById),
      createdAt: row.createdAt ?? undefined,
      updatedAt: row.updatedAt ?? undefined,
    });
  }

  return { contacts, tasks, skippedContacts, skippedTasks };
}

/** Переводить id акаунтів старої бази в id нинішніх за однаковим email. */
function mapUsersByEmail(sourceUsers, targetUsers) {
  const targetByEmail = new Map(targetUsers.map((user) => [normalizeText(user.email), user.id]));
  const result = new Map();
  for (const user of sourceUsers) {
    const id = targetByEmail.get(normalizeText(user.email));
    if (id) result.set(user.id, id);
  }
  return result;
}

/**
 * Списки покупок: список з такою самою назвою вже є — додаємо позиції в нього, інакше створюємо
 * список зі старим id. Основний список старої бази зливається з основним списком нової родини.
 * Позицію з тією самою назвою в тому самому списку не дублюємо.
 */
function buildShoppingPlan({ source, target, householdId, userIdByOldId }) {
  const mapUser = (oldId) => (oldId && userIdByOldId.get(oldId)) || null;
  const listByName = new Map(target.lists.map((list) => [normalizeText(list.name), list.id]));
  const defaultList = target.lists.find((list) => list.isDefault);
  const lists = [];
  const listIdByOldId = new Map();
  for (const list of source.lists) {
    const existing = listByName.get(normalizeText(list.name)) ?? (list.isDefault && defaultList ? defaultList.id : null);
    if (existing) {
      listIdByOldId.set(list.id, existing);
      continue;
    }
    const isDefault = !!list.isDefault && !defaultList && !lists.some((item) => item.isDefault);
    lists.push({
      id: list.id,
      householdId,
      name: String(list.name).trim() || 'Продукти',
      isDefault,
      createdAt: list.createdAt ?? undefined,
      updatedAt: list.updatedAt ?? undefined,
    });
    listByName.set(normalizeText(list.name), list.id);
    listIdByOldId.set(list.id, list.id);
  }

  const existingIds = new Set(target.items.map((item) => item.id));
  const itemKeys = new Set(target.items.map((item) => `${item.listId}|${normalizeText(item.name)}`));
  const items = [];
  const skippedItems = [];
  for (const item of source.items) {
    const listId = listIdByOldId.get(item.listId);
    const key = `${listId}|${normalizeText(item.name)}`;
    if (!listId || existingIds.has(item.id) || itemKeys.has(key)) {
      skippedItems.push(item);
      continue;
    }
    itemKeys.add(key);
    items.push({
      id: item.id,
      listId,
      name: String(item.name).trim(),
      qty: Number.isFinite(Number(item.qty)) && Number(item.qty) > 0 ? Number(item.qty) : 1,
      unit: item.unit ?? null,
      category: item.category ?? null,
      isChecked: !!item.isChecked,
      sortOrder: Number.isInteger(item.sortOrder) ? item.sortOrder : 0,
      createdById: mapUser(item.createdById),
      updatedById: mapUser(item.updatedById),
      createdAt: item.createdAt ?? undefined,
      updatedAt: item.updatedAt ?? undefined,
    });
  }
  return { lists, items, skippedItems, mergedLists: source.lists.length - lists.length };
}

/**
 * Вимірювання належать профілю дитини нової родини. Профілю немає — створюємо його зі старого.
 * Вимір на той самий момент уже записаний — пропускаємо.
 */
function buildMeasurementPlan({ source, target, householdId, userIdByOldId }) {
  const mapUser = (oldId) => (oldId && userIdByOldId.get(oldId)) || null;
  let child = null;
  let childId = target.child?.id ?? null;
  if (!childId && source.child && source.measurements.length) {
    child = {
      id: source.child.id,
      householdId,
      name: String(source.child.name).trim(),
      birthDate: source.child.birthDate ?? null,
      createdAt: source.child.createdAt ?? undefined,
      updatedAt: source.child.updatedAt ?? undefined,
    };
    childId = child.id;
  }
  const existingIds = new Set(target.measurements.map((row) => row.id));
  const moments = new Set(target.measurements.map((row) => isoOrEmpty(row.measuredAt)));
  const measurements = [];
  const skippedMeasurements = [];
  for (const row of source.measurements) {
    const moment = isoOrEmpty(row.measuredAt);
    if (!childId || existingIds.has(row.id) || moments.has(moment)) {
      skippedMeasurements.push(row);
      continue;
    }
    moments.add(moment);
    const number = (value) => (value === null || value === undefined ? null : Number(value));
    measurements.push({
      id: row.id,
      householdId,
      childId,
      measuredAt: row.measuredAt,
      weightKg: number(row.weightKg),
      heightCm: number(row.heightCm),
      headCircumferenceCm: number(row.headCircumferenceCm),
      notes: row.notes ?? null,
      createdById: mapUser(row.createdById),
      updatedById: mapUser(row.updatedById),
      createdAt: row.createdAt ?? undefined,
      updatedAt: row.updatedAt ?? undefined,
    });
  }
  return { child, measurements, skippedMeasurements };
}

module.exports = {
  buildImportPlan,
  buildShoppingPlan,
  buildMeasurementPlan,
  mapUsersByEmail,
  contactKey,
  taskKey,
};
