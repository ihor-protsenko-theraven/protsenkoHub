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

module.exports = { buildImportPlan, mapUsersByEmail, contactKey, taskKey };
