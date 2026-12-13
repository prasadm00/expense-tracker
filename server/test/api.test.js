import './setup.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../src/app.js';
import { runMigrations } from '../src/migrations.js';
import { Invite } from '../src/models/Invite.js';
import { toPaise, fromPaise, sumPaise } from '../src/utils/money.js';
import { computeLoan } from '../src/utils/loans.js';
import { occurrence } from '../src/utils/dates.js';

let mongod; let app; let owner;
const H = { 'X-Requested-With': 'XMLHttpRequest' };
const PW = 'Passw0rd!x';
const agent = () => request.agent(app);

before(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  await runMigrations();
  app = createApp();
});
after(async () => { await mongoose.disconnect(); await mongod.stop(); });

async function newInvite(body = {}) {
  const r = await owner.post('/api/admin/invites').set(H).send(body);
  assert.equal(r.status, 201);
  return r.body;
}
async function signup(username) {
  const { code } = await newInvite();
  const a = agent();
  const r = await a.post('/api/auth/register').set(H).send({ username, password: PW, inviteCode: code });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return a;
}
const month = new Date().toISOString().slice(0, 7);
const post = (a, url, body) => a.post(url).set(H).send(body);

test('first account becomes owner; guards on unauthenticated and CSRF', async () => {
  assert.equal((await request(app).get('/api/auth/status')).body.needsSetup, true);
  owner = agent();
  const r = await owner.post('/api/auth/register').set(H).send({ username: 'owner', password: PW });
  assert.equal(r.status, 201);
  assert.equal(r.body.user.role, 'owner');
  assert.equal((await request(app).get('/api/auth/status')).body.needsSetup, false);
  assert.equal((await request(app).get('/api/transactions')).status, 401);
  assert.equal((await request(app).post('/api/auth/login').send({})).status, 403);
});

test('registration needs a valid invitation code and codes are single-use', async () => {
  const noCode = await request(app).post('/api/auth/register').set(H).send({ username: 'nocode', password: PW });
  assert.equal(noCode.status, 400);
  assert.match(noCode.body.error, /Invalid invitation code/);
  const bad = await request(app).post('/api/auth/register').set(H).send({ username: 'bad1', password: PW, inviteCode: 'INV-wrong' });
  assert.equal(bad.status, 400);
  const { code, item } = await newInvite({ label: 'for test' });
  assert.ok(code.startsWith('INV-') && code.length > 20);
  // stored hashed, never in clear text, and never returned by the list endpoint
  const stored = await Invite.findById(item.id).lean();
  assert.notEqual(stored.codeHash, code);
  assert.ok(!JSON.stringify(stored).includes(code));
  assert.ok(!JSON.stringify((await owner.get('/api/admin/invites')).body).includes(code));
  const ok = await request(app).post('/api/auth/register').set(H).send({ username: 'invited', password: PW, inviteCode: code });
  assert.equal(ok.status, 201);
  assert.equal(ok.body.user.role, 'user');
  const reuse = await request(app).post('/api/auth/register').set(H).send({ username: 'invited2', password: PW, inviteCode: code });
  assert.equal(reuse.status, 400);
  assert.match(reuse.body.error, /already been used/);
  // a duplicate username must not burn the code
  const second = await newInvite();
  const dup = await request(app).post('/api/auth/register').set(H).send({ username: 'invited', password: PW, inviteCode: second.code });
  assert.equal(dup.status, 409);
  const retry = await request(app).post('/api/auth/register').set(H).send({ username: 'invited3', password: PW, inviteCode: second.code });
  assert.equal(retry.status, 201);
});

test('expired and revoked codes are rejected; owner-only admin; disabling signs users out', async () => {
  const expired = await newInvite();
  await Invite.updateOne({ _id: expired.item.id }, { expiresAt: new Date(Date.now() - 1000) });
  const r1 = await request(app).post('/api/auth/register').set(H).send({ username: 'late', password: PW, inviteCode: expired.code });
  assert.match(r1.body.error, /expired/);
  const revoked = await newInvite();
  assert.equal((await owner.post(`/api/admin/invites/${revoked.item.id}/revoke`).set(H)).status, 200);
  const r2 = await request(app).post('/api/auth/register').set(H).send({ username: 'revd', password: PW, inviteCode: revoked.code });
  assert.match(r2.body.error, /revoked/);

  const u = await signup('victim');
  assert.equal((await u.get('/api/admin/users')).status, 403);
  assert.equal((await u.post('/api/admin/invites').set(H).send({})).status, 403);
  const list = await owner.get('/api/admin/users');
  const victim = list.body.items.find((x) => x.username === 'victim');
  assert.equal((await owner.post(`/api/admin/users/${victim.id}/disable`).set(H)).status, 200);
  assert.equal((await u.get('/api/auth/me')).status, 401);
  assert.equal((await request(app).post('/api/auth/login').set(H).send({ username: 'victim', password: PW })).status, 403);
  const ownerRow = list.body.items.find((x) => x.role === 'owner');
  assert.equal((await owner.post(`/api/admin/users/${ownerRow.id}/disable`).set(H)).status, 400);
  assert.equal((await owner.post(`/api/admin/users/${victim.id}/enable`).set(H)).status, 200);
  assert.equal((await request(app).post('/api/auth/login').set(H).send({ username: 'victim', password: PW })).status, 200);
});

test('register validation, login, lockout, NoSQL injection', async () => {
  const { code } = await newInvite();
  const bad = await request(app).post('/api/auth/register').set(H).send({ username: 'ab', password: 'short', inviteCode: code });
  assert.equal(bad.status, 400);
  await signup('alice');
  assert.equal((await request(app).post('/api/auth/login').set(H).send({ username: 'alice', password: PW })).status, 200);
  for (let i = 0; i < 5; i++) await request(app).post('/api/auth/login').set(H).send({ username: 'alice', password: 'wrong123' });
  assert.equal((await request(app).post('/api/auth/login').set(H).send({ username: 'alice', password: PW })).status, 429);
  const inj = await request(app).post('/api/auth/login').set(H).send({ username: { $ne: '' }, password: { $ne: '' } });
  assert.equal(inj.status, 400);
});

test('money helpers avoid floating-point drift', () => {
  assert.equal(0.1 + 0.2 === 0.3, false);
  assert.equal(fromPaise(sumPaise([0.1, 0.2])), 0.3);
  assert.equal(fromPaise(sumPaise([19.99, 19.99, 19.99])), 59.97);
  assert.equal(fromPaise(toPaise(1234567.89) + toPaise(0.11)), 1234568);
});

test('date helper clamps month ends for recurring schedules', () => {
  const start = new Date('2024-01-31T00:00:00Z');
  assert.equal(occurrence(start, 'monthly', 1).toISOString().slice(0, 10), '2024-02-29');
  assert.equal(occurrence(start, 'monthly', 2).toISOString().slice(0, 10), '2024-03-31');
  assert.equal(occurrence(start, 'weekly', 2).toISOString().slice(0, 10), '2024-02-14');
});

test('transactions CRUD, summary, filters, CSV export and per-user isolation', async () => {
  const a = await signup('bob');
  const c = await signup('carol');
  const mk = (type, amount, category, date = `${month}-05`) => post(a, '/api/transactions', { type, amount, category, date, note: '=cmd' });
  assert.equal((await mk('income', 5000, 'Salary')).status, 201);
  const exp = await mk('expense', 1200.555, 'Rent');
  assert.equal(exp.body.item.amount, 1200.56);
  assert.equal((await mk('expense', 10, 'Salary')).status, 400);
  const list = await a.get(`/api/transactions?month=${month}`);
  assert.equal(list.body.total, 2);
  assert.equal(list.body.totals.income, 5000);
  const range = await a.get(`/api/transactions?from=${month}-01&to=${month}-04`);
  assert.equal(range.body.total, 0);
  const range2 = await a.get(`/api/transactions?from=${month}-05&to=${month}-05&type=expense`);
  assert.equal(range2.body.total, 1);
  await a.put('/api/budgets').set(H).send({ category: 'Rent', limit: 1000, month });
  const sum = await a.get(`/api/dashboard?month=${month}`);
  assert.equal(sum.body.savings, 3799.44);
  assert.equal(sum.body.budgets[0].percent, 120);
  assert.equal(sum.body.budgetRemaining, -200.56);
  assert.equal((await c.get('/api/transactions')).body.total, 0);
  assert.equal((await c.delete(`/api/transactions/${exp.body.item.id}`).set(H)).status, 404);
  assert.equal((await c.put(`/api/transactions/${exp.body.item.id}`).set(H).send({ type: 'expense', amount: 1, category: 'Rent', date: `${month}-01` })).status, 404);
  assert.match((await a.get('/api/transactions/export')).text, /"'=cmd"/);
  assert.equal((await a.delete(`/api/transactions/${exp.body.item.id}`).set(H)).status, 200);
});

test('custom categories: create, use, rename, protected delete with reassignment', async () => {
  const a = await signup('cat_user');
  const other = await signup('cat_other');
  assert.equal((await post(a, '/api/categories', { type: 'expense', name: 'rent' })).status, 409); // clashes with built-in (case-insensitive)
  const created = await post(a, '/api/categories', { type: 'expense', name: 'Pets' });
  assert.equal(created.status, 201);
  assert.equal((await post(a, '/api/transactions', { type: 'expense', amount: 50, category: 'Pets', date: `${month}-02` })).status, 201);
  assert.equal((await post(other, '/api/transactions', { type: 'expense', amount: 50, category: 'Pets', date: `${month}-02` })).status, 400); // other user's category
  assert.equal((await other.put(`/api/categories/${created.body.item.id}`).set(H).send({ name: 'Hack' })).status, 404);
  const renamed = await a.put(`/api/categories/${created.body.item.id}`).set(H).send({ name: 'Pet care' });
  assert.equal(renamed.status, 200);
  assert.equal((await a.get(`/api/transactions?category=${encodeURIComponent('Pet care')}`)).body.total, 1);
  const blocked = await a.delete(`/api/categories/${created.body.item.id}`).set(H);
  assert.equal(blocked.status, 409);
  const moved = await a.delete(`/api/categories/${created.body.item.id}?reassignTo=Other`).set(H);
  assert.equal(moved.status, 200);
  assert.equal((await a.get('/api/transactions?category=Other')).body.total, 1);
});

test('recurring transactions are created once, even when generation runs repeatedly', async () => {
  const a = await signup('rec_user');
  const start = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() - 2, 1)).toISOString().slice(0, 10);
  const r = await post(a, '/api/recurring', { type: 'expense', amount: 999, category: 'Subscriptions', frequency: 'monthly', startDate: start, note: 'Plan' });
  assert.equal(r.status, 201);
  await Promise.all([a.get('/api/transactions'), a.get('/api/transactions'), a.get('/api/dashboard')]);
  await a.get('/api/transactions');
  const all = await a.get('/api/transactions?limit=100');
  assert.equal(all.body.total, 3); // start month + 2 following months, no duplicates
  assert.ok(all.body.items.every((t) => t.recurring));
  assert.equal((await a.delete(`/api/recurring/${r.body.item.id}`).set(H)).status, 200);
  assert.equal((await a.get('/api/transactions')).body.total, 3); // history is kept
});

test('CSV import: preview validates, flags duplicates, commit saves only valid rows', async () => {
  const a = await signup('csv_user');
  await post(a, '/api/transactions', { type: 'expense', amount: 100, category: 'Groceries', date: '2024-05-10', note: 'milk' });
  const csv = [
    'Date,Type,Category,Amount,Payment Method,Note',
    '2024-05-10,expense,Groceries,100,upi,milk', // duplicate
    '11/05/2024,expense,Fuel,"1,250.50",card,"petrol, full tank"', // Indian date, quoted comma
    '2024-05-12,expense,NoSuchCategory,10,upi,x', // invalid category
    '2024-13-45,income,Salary,10,upi,x', // invalid date
    "2024-05-14,income,Salary,5000,bank_transfer,'=SUM(A1)",
  ].join('\n');
  const prev = await post(a, '/api/transactions/import/preview', { csv });
  assert.equal(prev.status, 200);
  assert.deepEqual(prev.body.summary, { total: 5, valid: 3, invalid: 2, duplicates: 1 });
  assert.equal((await a.get('/api/transactions')).body.total, 1); // preview saved nothing
  const done = await post(a, '/api/transactions/import/commit', { csv });
  assert.equal(done.body.imported, 2);
  assert.equal(done.body.skippedDuplicates, 1);
  assert.equal(done.body.skippedInvalid, 2);
  const all = await a.get('/api/transactions?limit=50');
  assert.equal(all.body.total, 3);
  assert.ok(all.body.items.some((t) => t.amount === 1250.5 && t.note === 'petrol, full tank'));
  assert.ok(all.body.items.some((t) => t.note === '=SUM(A1)'));
  assert.equal((await post(a, '/api/transactions/import/preview', { csv: 'Foo,Bar\n1,2' })).status, 400);
});

test('budgets: month-specific limits keep history, carry-over and overall budget', async () => {
  const a = await signup('bud_user');
  const tx = (m, amount) => post(a, '/api/transactions', { type: 'expense', amount, category: 'Groceries', date: `${m}-10` });
  await tx('2024-01', 300); await tx('2024-02', 250); await tx('2024-03', 100);
  await a.put('/api/budgets').set(H).send({ category: 'Groceries', limit: 500, month: '2024-01', carryOver: true });
  const jan = (await a.get('/api/budgets?month=2024-01')).body.items[0];
  assert.deepEqual([jan.available, jan.spent, jan.remaining, jan.percent], [500, 300, 200, 60]);
  const feb = (await a.get('/api/budgets?month=2024-02')).body.items[0];
  assert.deepEqual([feb.carried, feb.available, feb.remaining], [200, 700, 450]); // 200 unused in Jan carried over
  // raising the limit from March must not change January or February
  await a.put('/api/budgets').set(H).send({ category: 'Groceries', limit: 1000, month: '2024-03', carryOver: false });
  assert.equal((await a.get('/api/budgets?month=2024-01')).body.items[0].limit, 500);
  assert.equal((await a.get('/api/budgets?month=2024-02')).body.items[0].available, 700);
  const mar = (await a.get('/api/budgets?month=2024-03')).body.items[0];
  assert.deepEqual([mar.limit, mar.carried, mar.remaining], [1000, 0, 900]);
  // overall budget counts all expenses
  await a.put('/api/budgets').set(H).send({ category: '*', limit: 400, month: '2024-03' });
  const overall = (await a.get('/api/budgets?month=2024-03')).body.items.find((b) => b.category === '*');
  assert.equal(overall.spent, 100);
  // removing the budget from April leaves March intact
  const april = (await a.get('/api/budgets?month=2024-04')).body.items.find((b) => b.category === 'Groceries');
  assert.equal((await a.delete(`/api/budgets/${april.id}?month=2024-04`).set(H)).status, 200);
  assert.equal((await a.get('/api/budgets?month=2024-04')).body.items.find((b) => b.category === 'Groceries'), undefined);
  assert.equal((await a.get('/api/budgets?month=2024-03')).body.items.find((b) => b.category === 'Groceries').limit, 1000);
});

test('migration keeps legacy budgets (no month) working', async () => {
  const a = await signup('legacy_user');
  const me = (await a.get('/api/auth/me')).body.user;
  await mongoose.connection.collection('budgets').insertOne({ user: new mongoose.Types.ObjectId(me.id), category: 'Rent', limit: 800 });
  await runMigrations();
  const items = (await a.get('/api/budgets?month=2023-06')).body.items;
  assert.equal(items[0].limit, 800);
});

test('lent money: balances, partial repayments, status, overpayment guard, net worth', async () => {
  const a = await signup('lender');
  const b = await signup('stranger');
  const past = '2020-01-01';
  const loan = await post(a, '/api/loans', { person: 'Ravi', principal: 10000, dateLent: past, expectedDate: '2020-06-01', interestAmount: 500, reason: 'Rent help' });
  assert.equal(loan.status, 201);
  const id = loan.body.item.id;
  assert.equal(loan.body.item.outstanding, 10500);
  assert.equal(loan.body.item.status, 'overdue');
  const rep = await post(a, `/api/loans/${id}/repayments`, { amount: 2500.25, date: '2020-02-01', note: 'part 1' });
  assert.equal(rep.body.item.outstanding, 7999.75);
  assert.equal((await post(a, `/api/loans/${id}/repayments`, { amount: 9000, date: '2020-03-01' })).status, 400);
  assert.equal((await post(a, `/api/loans/${id}/repayments`, { amount: 1, date: '2019-01-01' })).status, 400);
  // lent money is an asset, not an expense
  const sum = await a.get(`/api/dashboard?month=${month}`);
  assert.equal(sum.body.expense, 0);
  assert.equal(sum.body.netWorth.assets.lent, 7999.75);
  assert.equal(sum.body.netWorth.netWorth, 7999.75);
  assert.equal(sum.body.lent.overdue, 1);
  // a future loan with a partial repayment is "partially repaid" and not overdue
  const future = await post(a, '/api/loans', { person: 'Meena', principal: 1000, dateLent: past, expectedDate: '2099-01-01', interestRate: 12 });
  assert.ok(future.body.item.interestAmount > 0); // simple interest computed to expected date
  await post(a, `/api/loans/${future.body.item.id}/repayments`, { amount: 100, date: '2020-02-01' });
  const fl = (await a.get('/api/loans?status=partially_repaid')).body.items;
  assert.equal(fl.length, 1);
  // isolation
  assert.equal((await b.get('/api/loans')).body.items.length, 0);
  assert.equal((await post(b, `/api/loans/${id}/repayments`, { amount: 1, date: '2021-01-01' })).status, 404);
  assert.equal((await b.delete(`/api/loans/${id}`).set(H)).status, 404);
  // mark repaid, then archive removes it from net worth totals and default list
  const done = await post(a, `/api/loans/${id}/mark-repaid`, {});
  assert.equal(done.body.item.outstanding, 0);
  assert.equal(done.body.item.status, 'repaid');
  assert.equal(done.body.item.repaid, 10500);
  await post(a, `/api/loans/${future.body.item.id}/archive`, { archived: true });
  assert.equal((await a.get('/api/loans')).body.items.length, 1);
  assert.equal((await a.get('/api/networth')).body.assets.lent, 0);
});

test('loan balance derives from original amount and repayments in integer paise', () => {
  const loan = { principal: 0.1, interestAmount: 0.2, dateLent: new Date('2024-01-01'), repayments: [{ amount: 0.1, date: new Date('2024-02-01') }] };
  assert.equal(computeLoan(loan, '2024-03-01').outstanding, 0.2);
});

test('investment platforms: dynamic names, guarded removal, reassign and archive', async () => {
  const a = await signup('investor');
  const b = await signup('investor2');
  const p1 = (await post(a, '/api/platforms', { name: 'My Broker' })).body.item;
  assert.equal((await post(a, '/api/platforms', { name: 'my broker' })).status, 409);
  const p2 = (await post(a, '/api/platforms', { name: 'Other App' })).body.item;
  const foreign = (await post(b, '/api/platforms', { name: 'Theirs' })).body.item;
  const inv = { name: 'Nifty ETF', type: 'etf', investedAmount: 1000, fees: 10.5, currentValue: 1250, buyDate: '2024-01-10', quantity: 12.5, purchasePrice: 80 };
  assert.equal((await post(a, '/api/investments', { ...inv, platform: foreign.id })).status, 400); // another user's platform
  const created = await post(a, '/api/investments', { ...inv, platform: p1.id });
  assert.equal(created.status, 201);
  assert.equal(created.body.item.gain, 239.5); // 1250 - (1000 + 10.50)
  assert.equal(created.body.item.platformName, 'My Broker');
  const list = (await a.get('/api/investments')).body;
  assert.equal(list.totals.invested, 1010.5);
  assert.equal(list.totals.gain, 239.5);
  assert.equal(list.totals.gainPercent, 23.7);
  assert.match(list.disclaimer, /not live market prices/);
  // manual valuation update keeps a history
  const upd = await post(a, `/api/investments/${created.body.item.id}/value`, { currentValue: 1300 });
  assert.equal(upd.body.item.lastChange.amount, 50);
  // removal is blocked while investments use the platform
  const blocked = await a.delete(`/api/platforms/${p1.id}`).set(H);
  assert.equal(blocked.status, 409);
  assert.match(blocked.body.error, /1 investment/);
  // archive keeps history and refuses new investments
  assert.equal((await a.put(`/api/platforms/${p1.id}`).set(H).send({ archived: true })).status, 200);
  assert.equal((await post(a, '/api/investments', { ...inv, platform: p1.id })).status, 400);
  assert.equal((await a.get('/api/investments')).body.items[0].platformName, 'My Broker');
  // reassign then remove
  assert.equal((await a.delete(`/api/platforms/${p1.id}?reassignTo=${foreign.id}`).set(H)).status, 400);
  const moved = await a.delete(`/api/platforms/${p1.id}?reassignTo=${p2.id}`).set(H);
  assert.equal(moved.status, 200);
  assert.equal((await a.get('/api/investments')).body.items[0].platformName, 'Other App');
  // other users cannot touch these
  assert.equal((await b.delete(`/api/investments/${created.body.item.id}`).set(H)).status, 404);
  assert.equal((await b.put(`/api/platforms/${p2.id}`).set(H).send({ name: 'x' })).status, 404);
});

test('net worth includes assets, investments and money lent, minus liabilities', async () => {
  const a = await signup('nw_user');
  await post(a, '/api/networth/items', { kind: 'asset', category: 'cash', name: 'Wallet', value: 5000 });
  await post(a, '/api/networth/items', { kind: 'asset', category: 'gold', name: 'Gold', value: 20000.1 });
  await post(a, '/api/networth/items', { kind: 'liability', category: 'credit_card', name: 'Card', value: 3000.2 });
  assert.equal((await post(a, '/api/networth/items', { kind: 'asset', category: 'credit_card', name: 'bad', value: 1 })).status, 400);
  await post(a, '/api/investments', { name: 'FD', type: 'fixed_deposit', investedAmount: 10000, currentValue: 10500, buyDate: '2024-01-01' });
  await post(a, '/api/loans', { person: 'X', principal: 2000, dateLent: '2024-01-01' });
  const nw = (await a.get('/api/networth')).body;
  assert.equal(nw.assets.total, 37500.1);
  assert.equal(nw.liabilities.total, 3000.2);
  assert.equal(nw.netWorth, 34499.9);
  assert.ok(nw.excluded.length > 0);
});

test('yearly report totals months and categories', async () => {
  const a = await signup('rep_user');
  await post(a, '/api/transactions', { type: 'income', amount: 1000, category: 'Salary', date: '2023-01-15' });
  await post(a, '/api/transactions', { type: 'expense', amount: 0.1, category: 'Fuel', date: '2023-01-16' });
  await post(a, '/api/transactions', { type: 'expense', amount: 0.2, category: 'Fuel', date: '2023-02-16' });
  const r = (await a.get('/api/reports?year=2023')).body;
  assert.equal(r.months[0].savings, 999.9);
  assert.equal(r.totals.expense, 0.3);
  assert.equal(r.expenseByCategory[0].total, 0.3);
});

test('dashboard compares with the previous month', async () => {
  const a = await signup('cmp_user');
  await post(a, '/api/transactions', { type: 'expense', amount: 100, category: 'Fuel', date: '2024-04-10' });
  await post(a, '/api/transactions', { type: 'expense', amount: 150, category: 'Fuel', date: '2024-05-10' });
  const d = (await a.get('/api/dashboard?month=2024-05')).body;
  assert.equal(d.previous.expense, 100);
  assert.equal(d.previous.expenseChange, 50);
});

test('personal data export and account deletion remove everything', async () => {
  const a = await signup('leaver');
  await post(a, '/api/transactions', { type: 'income', amount: 10, category: 'Salary', date: '2024-01-01' });
  await post(a, '/api/platforms', { name: 'P' });
  const exp = await a.get('/api/auth/export');
  assert.equal(exp.status, 200);
  assert.equal(exp.body.transactions.length, 1);
  assert.equal(exp.body.platforms.length, 1);
  assert.ok(!JSON.stringify(exp.body).includes('passwordHash'));
  assert.equal((await a.delete('/api/auth/account').set(H).send({ password: 'wrong-pass1' })).status, 400);
  assert.equal((await a.delete('/api/auth/account').set(H).send({ password: PW })).status, 200);
  assert.equal(await mongoose.connection.collection('transactions').countDocuments({ user: new mongoose.Types.ObjectId(exp.body.user.id) }), 0);
  assert.equal((await owner.delete('/api/auth/account').set(H).send({ password: PW })).status, 409); // owner can't leave others stranded
});

test('password change invalidates other sessions', async () => {
  const a = await signup('erin');
  const other = agent();
  await other.post('/api/auth/login').set(H).send({ username: 'erin', password: PW });
  assert.equal((await a.put('/api/auth/password').set(H).send({ currentPassword: PW, newPassword: 'N3wPassword1' })).status, 200);
  assert.equal((await other.get('/api/auth/me')).status, 401);
  assert.equal((await a.get('/api/auth/me')).status, 200);
});

test('migration copes with a legacy user that has no username', async () => {
  const users = mongoose.connection.collection('users');
  const before = await users.countDocuments({ role: 'owner' });
  await users.insertOne({ passwordHash: 'x', createdAt: new Date(0) });
  await assert.doesNotReject(runMigrations());
  assert.equal(await users.countDocuments({ role: 'owner' }), before);
  await users.deleteOne({ username: { $exists: false } });
});

test('statistics: totals, averages, categories, comparison and commitments', async () => {
  const a = await signup('stats_user');
  const tx = (type, amount, category, date, paymentMethod = 'upi') => post(a, '/api/transactions', { type, amount, category, date, paymentMethod });
  await tx('income', 50000, 'Salary', '2024-05-01');
  await tx('income', 50000, 'Salary', '2024-06-01');
  await tx('expense', 10000.1, 'Rent', '2024-05-02', 'bank_transfer');
  await tx('expense', 2000.2, 'Groceries', '2024-05-03');
  await tx('expense', 4000, 'Groceries', '2024-06-03'); // 2024-06-03 is a Monday
  await tx('expense', 20000, 'Rent', '2024-03-02'); // previous period
  const r = await a.get('/api/stats?month=2024-06&months=3');
  assert.equal(r.status, 200);
  const s = r.body;
  assert.equal(s.totals.income, 100000);
  assert.equal(s.totals.expense, 16000.3);
  assert.equal(s.totals.savings, 83999.7);
  assert.equal(s.totals.savingsRate, 84);
  assert.equal(s.monthly.length, 3);
  assert.equal(s.expenseCategories[0].category, 'Rent');
  assert.equal(s.expenseCategories[0].share, 62.5);
  assert.equal(s.highlights.highestSpendMonth.month, '2024-05');
  assert.equal(s.highlights.highestSpendDay.date, '2024-05-02');
  assert.equal(s.topExpenses[0].amount, 10000.1);
  assert.equal(s.byWeekday.find((d) => d.day === 'Mon').total, 4000);
  assert.equal(s.byMethod[0].method, 'bank_transfer');
  assert.equal(s.expenseCategories.find((c) => c.category === 'Rent').previous, 20000);
  assert.ok(s.insights.length > 0);
  await post(a, '/api/recurring', { type: 'expense', amount: 1200, category: 'Insurance', frequency: 'yearly', startDate: '2099-01-01' });
  assert.equal((await a.get('/api/stats?months=3')).body.commitments.monthlyExpense, 100);
  assert.equal((await a.get('/api/stats?months=5')).status, 400);
  assert.equal((await request(app).get('/api/stats')).status, 401);
  const other = await signup('stats_other');
  assert.equal((await other.get('/api/stats?month=2024-06&months=3')).body.totals.income, 0); // isolation
});
