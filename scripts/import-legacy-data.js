// Одноразово переносить контакти й задачі зі старої бази (Vercel) у нинішню родину (Render).
//
//   OLD_DATABASE_URL="…стара…" DATABASE_URL="…нова…" node scripts/import-legacy-data.js --email you@example.com
//   …той самий рядок з --apply, коли список вас влаштовує.
//
// Без --apply скрипт лише показує, що перенесе. Повторний запуск не дублює записи:
// однакові id, контакти з тією самою назвою й номером і задачі з тією самою назвою й терміном пропускаються.

const { createRequire } = require('node:module');
const path = require('node:path');
const { buildImportPlan, mapUsersByEmail } = require('./legacy-import-plan');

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

/** Родина, до якої належить акаунт із цим email. */
async function householdOf(db, email) {
  const rows = await db.$queryRawUnsafe(
    `SELECT h."id", h."name" FROM "Household" h
       JOIN "Membership" m ON m."householdId" = h."id"
       JOIN "User" u ON u."id" = m."userId"
      WHERE lower(u."email") = $1
      ORDER BY m."createdAt" ASC`,
    email,
  );
  return rows;
}

/**
 * Читає стару базу сирим SQL: її схема могла відставати на кілька міграцій,
 * тому беремо всі колонки, які там є, і відсутні вважаємо порожніми.
 */
async function readSource(db, householdId) {
  const contacts = await db.$queryRawUnsafe('SELECT * FROM "Contact" WHERE "householdId" = $1 ORDER BY "createdAt"', householdId);
  const tasks = await db.$queryRawUnsafe('SELECT * FROM "SolomiyaTask" WHERE "householdId" = $1 ORDER BY "createdAt"', householdId);
  const users = await db.$queryRawUnsafe('SELECT "id", "email" FROM "User"');
  return { contacts, tasks, users };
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

    const sourceHouseholds = await householdOf(source, args.sourceEmail);
    if (!sourceHouseholds.length) throw new Error(`У старій базі немає родини для ${args.sourceEmail}.`);
    if (sourceHouseholds.length > 1) {
      console.log(`У старій базі ${args.sourceEmail} має ${sourceHouseholds.length} родини, беремо першу: ${sourceHouseholds[0].name}.`);
    }
    const targetHouseholds = await householdOf(target, args.email);
    if (!targetHouseholds.length) throw new Error(`У новій базі немає родини для ${args.email}. Увійдіть у застосунок цим email.`);
    const from = sourceHouseholds[0];
    const to = targetHouseholds[0];
    console.log(`Звідки: «${from.name}» → куди: «${to.name}»\n`);

    const old = await readSource(source, from.id);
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

    if (!plan.contacts.length && !plan.tasks.length) {
      console.log('\nПереносити нічого.');
      return;
    }
    if (!args.apply) {
      console.log('\nЦе перегляд. Щоб записати, запустіть ту саму команду з --apply.');
      return;
    }
    await target.$transaction([
      target.contact.createMany({ data: plan.contacts, skipDuplicates: true }),
      target.solomiyaTask.createMany({ data: plan.tasks, skipDuplicates: true }),
    ]);
    console.log(`\nГотово: записано ${count(plan.contacts.length, ['контакт', 'контакти', 'контактів'])} і ${count(plan.tasks.length, ['задачу', 'задачі', 'задач'])}.`);
  } finally {
    await Promise.all([source.$disconnect(), target.$disconnect()]);
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
