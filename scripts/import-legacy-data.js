// Одноразово переносить контакти, задачі, покупки й вимірювання зі старої бази (Vercel)
// у нинішню родину (Render).
//
//   OLD_DATABASE_URL="…стара…" DATABASE_URL="…нова…" node scripts/import-legacy-data.js --email you@example.com
//   …той самий рядок з --apply, коли список вас влаштовує.
//
// Без --apply скрипт лише показує, що перенесе. Повторний запуск не дублює записи:
// однакові id, контакти з тією самою назвою й номером, задачі з тією самою назвою й терміном,
// покупки з тією самою назвою в тому самому списку й вимірювання на той самий момент пропускаються.

const { createRequire } = require('node:module');
const path = require('node:path');
const {
  buildImportPlan,
  buildMeasurementPlan,
  buildShoppingPlan,
  mapUsersByEmail,
} = require('./legacy-import-plan');

const requireFromApi = createRequire(path.join(__dirname, '../apps/api/package.json'));
const { PrismaClient } = requireFromApi('@prisma/client');

function readArgs(argv) {
  const args = { apply: argv.includes('--apply'), email: process.env.IMPORT_EMAIL ?? '', sourceEmail: '' };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--email') args.email = argv[i + 1] ?? '';
    if (argv[i] === '--source-email') args.sourceEmail = argv[i + 1] ?? '';
  }
  args.email = args.email.trim().toLowerCase();
  args.sourceEmail = (args.sourceEmail || args.email).trim().toLowerCase();
  return args;
}

const plural = new Intl.PluralRules('uk');
function count(value, forms) {
  const form = { one: forms[0], few: forms[1], many: forms[2], other: forms[2] }[plural.select(value)];
  return `${value} ${form}`;
}

function hostOf(url) {
  try {
    return new URL(url).host;
  } catch {
    return 'некоректний URL';
  }
}

function client(url) {
  return new PrismaClient({ datasources: { db: { url } } });
}

/** Родини акаунта з цим email; активна (та, яку показує застосунок) — першою. */
async function householdOf(db, email, { withActive = true } = {}) {
  // У старій схемі ще немає "activeHouseholdId": там беремо родини в порядку вступу.
  // У старій базі беремо родину, де найбільше даних: тестові й порожні родини йдуть останніми.
  const active = withActive ? '(h."id" = u."activeHouseholdId")' : 'false';
  const order = withActive
    ? 'm."createdAt" ASC'
    : '(SELECT count(*) FROM "Contact" c WHERE c."householdId" = h."id") + (SELECT count(*) FROM "SolomiyaTask" t WHERE t."householdId" = h."id") DESC, m."createdAt" ASC';
  const rows = await db.$queryRawUnsafe(
    `SELECT h."id", h."name", ${active} AS "active" FROM "Household" h
       JOIN "Membership" m ON m."householdId" = h."id"
       JOIN "User" u ON u."id" = m."userId"
      WHERE lower(u."email") = $1
      ORDER BY ${order}`,
    email,
  );
  return rows;
}

/** Застосунок показує активну родину акаунта, а без неї — найпершу. */
function activeHousehold(rows) {
  return rows.find((row) => row.active === true) ?? rows[0];
}

/**
 * Читає стару базу сирим SQL: її схема могла відставати на кілька міграцій,
 * тому беремо всі колонки, які там є, і відсутні вважаємо порожніми.
 */
async function readSource(db, householdId) {
  const contacts = await db.$queryRawUnsafe('SELECT * FROM "Contact" WHERE "householdId" = $1 ORDER BY "createdAt"', householdId);
  const tasks = await db.$queryRawUnsafe('SELECT * FROM "SolomiyaTask" WHERE "householdId" = $1 ORDER BY "createdAt"', householdId);
  const users = await db.$queryRawUnsafe('SELECT "id", "email" FROM "User"');
  const lists = await optionalRows(db, 'SELECT * FROM "ShoppingList" WHERE "householdId" = $1 ORDER BY "createdAt"', householdId);
  const items = await optionalRows(db,
    'SELECT i.* FROM "ShoppingItem" i JOIN "ShoppingList" l ON l."id" = i."listId" WHERE l."householdId" = $1 ORDER BY i."createdAt"',
    householdId);
  const [child] = await optionalRows(db, 'SELECT * FROM "ChildProfile" WHERE "householdId" = $1', householdId);
  const measurements = await optionalRows(db,
    'SELECT * FROM "ChildMeasurement" WHERE "householdId" = $1 ORDER BY "measuredAt"', householdId);
  return { contacts, tasks, users, lists, items, child: child ?? null, measurements };
}

/** Таблиці, якої ще не було у старій схемі, вважаємо порожньою. */
async function optionalRows(db, query, ...params) {
  try {
    return await db.$queryRawUnsafe(query, ...params);
  } catch (error) {
    if (String(error?.message ?? error).includes('42P01')) return [];
    throw error;
  }
}

async function main() {
  const args = readArgs(process.argv.slice(2));
  const sourceUrl = process.env.OLD_DATABASE_URL?.trim();
  const targetUrl = process.env.DATABASE_URL?.trim();
  if (!sourceUrl || !targetUrl) {
    throw new Error('Задайте OLD_DATABASE_URL (стара база Vercel) і DATABASE_URL (нинішня база Render).');
  }
  if (sourceUrl === targetUrl) throw new Error('OLD_DATABASE_URL і DATABASE_URL вказують на ту саму базу.');
  if (!args.email) throw new Error('Вкажіть email нинішнього акаунта: --email you@example.com');
  // Prisma-схема оголошує directUrl; для читання й запису даних він не потрібен, але має існувати.
  process.env.DIRECT_URL ||= targetUrl;

  const source = client(sourceUrl);
  const target = client(targetUrl);
  try {
    console.log(`Стара база: ${hostOf(sourceUrl)}`);
    console.log(`Нова база:  ${hostOf(targetUrl)}`);

    const sourceHouseholds = await householdOf(source, args.sourceEmail, { withActive: false });
    if (!sourceHouseholds.length) throw new Error(`У старій базі немає родини для ${args.sourceEmail}.`);
    if (sourceHouseholds.length > 1) {
      console.log(`У старій базі ${args.sourceEmail} має ${sourceHouseholds.length} родини, беремо ту, де найбільше записів: «${sourceHouseholds[0].name}».`);
    }
    const targetHouseholds = await householdOf(target, args.email);
    if (!targetHouseholds.length) throw new Error(`У новій базі немає родини для ${args.email}. Увійдіть у застосунок цим email.`);
    const from = sourceHouseholds[0];
    const to = activeHousehold(targetHouseholds);
    if (targetHouseholds.length > 1) {
      console.log(`У новій базі ${args.email} має ${targetHouseholds.length} родини:`);
      for (const row of targetHouseholds) console.log(`  ${row.id === to.id ? '→' : ' '} «${row.name}»${row.id === to.id ? ' (її показує застосунок)' : ''}`);
    }
    console.log(`Звідки: «${from.name}» → куди: «${to.name}»\n`);

    const old = await readSource(source, from.id);
    // Записи з попереднього запуску могли потрапити в іншу родину цього ж акаунта: їх переміщуємо.
    const otherIds = targetHouseholds.filter((row) => row.id !== to.id).map((row) => row.id);
    const misplaced = otherIds.length ? {
      contacts: await target.contact.findMany({ where: { id: { in: old.contacts.map((row) => row.id) }, householdId: { in: otherIds } }, select: { id: true, name: true } }),
      tasks: await target.solomiyaTask.findMany({ where: { id: { in: old.tasks.map((row) => row.id) }, householdId: { in: otherIds } }, select: { id: true, title: true } }),
    } : { contacts: [], tasks: [] };
    const misplacedIds = new Set([...misplaced.contacts, ...misplaced.tasks].map((row) => row.id));
    old.contacts = old.contacts.filter((row) => !misplacedIds.has(row.id));
    old.tasks = old.tasks.filter((row) => !misplacedIds.has(row.id));
    if (misplacedIds.size) {
      console.log(`Перемістимо з іншої вашої родини: ${misplaced.contacts.length} контакт(и), ${misplaced.tasks.length} задач(і).`);
      for (const row of misplaced.contacts) console.log(`  ↪ ${row.name}`);
      for (const row of misplaced.tasks) console.log(`  ↪ ${row.title}`);
    }
    const targetUsers = await target.user.findMany({ select: { id: true, email: true } });
    const plan = buildImportPlan({
      source: { contacts: old.contacts, tasks: old.tasks },
      target: {
        contacts: await target.contact.findMany({ where: { householdId: to.id }, select: { id: true, name: true, phone: true } }),
        tasks: await target.solomiyaTask.findMany({ where: { householdId: to.id }, select: { id: true, title: true, dueAt: true } }),
      },
      householdId: to.id,
      userIdByOldId: mapUsersByEmail(old.users, targetUsers),
    });

    console.log(`Контакти: перенесемо ${plan.contacts.length}, вже є ${plan.skippedContacts.length}.`);
    for (const contact of plan.contacts) console.log(`  + ${contact.name}${contact.phone ? ` (${contact.phone})` : ''}`);
    console.log(`Задачі: перенесемо ${plan.tasks.length}, вже є ${plan.skippedTasks.length}.`);
    for (const task of plan.tasks) console.log(`  + ${task.title} [${task.status}]`);

    const userIdByOldId = mapUsersByEmail(old.users, targetUsers);
    const targetLists = await target.shoppingList.findMany({ where: { householdId: to.id }, select: { id: true, name: true, isDefault: true } });
    const shopping = buildShoppingPlan({
      source: { lists: old.lists, items: old.items },
      target: {
        lists: targetLists,
        items: await target.shoppingItem.findMany({ where: { listId: { in: targetLists.map((list) => list.id) } }, select: { id: true, listId: true, name: true } }),
      },
      householdId: to.id,
      userIdByOldId,
    });
    const openItems = shopping.items.filter((item) => !item.isChecked).length;
    console.log(`Покупки: нових списків ${shopping.lists.length}, об'єднаємо з наявними ${shopping.mergedLists}; позицій перенесемо ${shopping.items.length} (некуплених ${openItems}), вже є ${shopping.skippedItems.length}.`);
    for (const list of shopping.lists) console.log(`  + список «${list.name}»`);

    const targetChild = await target.childProfile.findUnique({ where: { householdId: to.id }, select: { id: true } });
    const growth = buildMeasurementPlan({
      source: { child: old.child, measurements: old.measurements },
      target: {
        child: targetChild,
        measurements: targetChild
          ? await target.childMeasurement.findMany({ where: { childId: targetChild.id }, select: { id: true, measuredAt: true } })
          : [],
      },
      householdId: to.id,
      userIdByOldId,
    });
    if (growth.child) console.log(`Профіль дитини: створимо «${growth.child.name}» (у новій родині його ще немає).`);
    console.log(`Вимірювання: перенесемо ${growth.measurements.length}, вже є ${growth.skippedMeasurements.length}.`);
    for (const row of growth.measurements) {
      console.log(`  + ${new Date(row.measuredAt).toISOString().slice(0, 10)}: ${row.weightKg ?? '—'} кг, ${row.heightCm ?? '—'} см, голова ${row.headCircumferenceCm ?? '—'} см`);
    }

    const nothingNew = !plan.contacts.length && !plan.tasks.length && !shopping.lists.length &&
      !shopping.items.length && !growth.child && !growth.measurements.length;
    if (nothingNew && !misplacedIds.size) {
      console.log('\nПереносити нічого.');
      return;
    }
    if (!args.apply) {
      console.log('\nЦе перегляд. Щоб записати, запустіть ту саму команду з --apply.');
      return;
    }
    await target.$transaction([
      target.contact.updateMany({ where: { id: { in: misplaced.contacts.map((row) => row.id) } }, data: { householdId: to.id } }),
      target.solomiyaTask.updateMany({ where: { id: { in: misplaced.tasks.map((row) => row.id) } }, data: { householdId: to.id } }),
      target.contact.createMany({ data: plan.contacts, skipDuplicates: true }),
      target.solomiyaTask.createMany({ data: plan.tasks, skipDuplicates: true }),
      // Порядок важливий: спершу списки й профіль дитини, потім позиції й вимірювання, що на них посилаються.
      target.shoppingList.createMany({ data: shopping.lists, skipDuplicates: true }),
      target.shoppingItem.createMany({ data: shopping.items, skipDuplicates: true }),
      ...(growth.child ? [target.childProfile.create({ data: growth.child })] : []),
      target.childMeasurement.createMany({ data: growth.measurements, skipDuplicates: true }),
    ]);
    if (misplacedIds.size) console.log(`Переміщено в «${to.name}»: ${misplacedIds.size}.`);
    console.log(`\nГотово: записано ${count(plan.contacts.length, ['контакт', 'контакти', 'контактів'])}, ${count(plan.tasks.length, ['задачу', 'задачі', 'задач'])}, ` +
      `${count(shopping.items.length, ['покупку', 'покупки', 'покупок'])} у ${count(shopping.lists.length, ['новому списку', 'нових списках', 'нових списках'])}, ` +
      `${count(growth.measurements.length, ['вимірювання', 'вимірювання', 'вимірювань'])}.`);
  } finally {
    await Promise.all([source.$disconnect(), target.$disconnect()]);
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
