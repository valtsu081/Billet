// Checks the money logic of web/billet.html: node test/core-test.js
const { readFileSync } = require('fs'), { deepStrictEqual: is } = require('assert');
const page = readFileSync(__dirname + '/../web/billet.html', 'utf8');
const core = page.match(/<script id="core">([\s\S]*?)<\/script>/)[1];
const amounts = ['parseAmount', 'parseCsvAmount'].map(n => page.match(new RegExp(`^function ${n}\\([\\s\\S]*?^}`, 'm'))[0]).join('\n');
const B = new Function(`${core}\n${amounts}
  return { S, touched, C, edit, putTx, allTx, recs, occDate, postDue, doneAfterEdit, balances, loanState, estInterest, budgetState, defaultConfig, parseAmount, parseCsvAmount, today: d => { NOW_OVERRIDE = d; } };`)();

function start(rec, loans = []) {
  B.touched.clear();
  B.S.docs = { config: Object.assign(B.defaultConfig(), { accounts: [{ id: 'a', opening: 100000 }, { id: 'b', opening: 0 }] }), recurring: { items: rec ? [rec] : [] }, loans: { items: loans } };
}
const rent = more => ({ id: 'r', name: 'Rent', type: 'expense', amount: 50000, accountId: 'a', freq: 'month', every: 1, start: '2026-01-01', done: 0, auto: true, ...more });
const dates = () => B.allTx().map(t => t.date).sort();
function change(more) {
  const items = B.edit('recurring').items, rc = { ...items[0], ...more };
  rc.done = B.doneAfterEdit(items[0], rc);
  items[0] = rc;
}

// Month ends do not drift.
is([0, 1, 2].map(k => B.occDate(rent({ start: '2026-01-31' }), k)), ['2026-01-31', '2026-02-28', '2026-03-31']);

// Payments are posted once, and all of them after the start date moves.
start(rent()); B.today('2026-06-20');
is([B.postDue(() => true), B.postDue(() => true)], [6, 0]);
change({ start: '2026-07-15' }); B.today('2026-09-20');
is(B.postDue(() => true), 3);
is(dates().slice(6), ['2026-07-15', '2026-08-15', '2026-09-15']);

// The same after weekly becomes monthly, and nothing is posted twice.
start(rent({ freq: 'week' })); B.today('2026-06-26'); B.postDue(() => true);
is(dates().length, 26);
change({ freq: 'month' }); B.today('2026-08-02'); B.postDue(() => true);
is(dates().slice(26), ['2026-07-01', '2026-08-01']);

// Balances: income, expense, transfer, and nothing from the future.
start(); B.today('2026-03-10');
const tx = (id, type, amount, date, more) => B.putTx({ id, type, amount, date, accountId: 'a', ...more });
tx('1', 'income', 5000, '2026-03-01'); tx('2', 'expense', 1250, '2026-03-02'); tx('3', 'transfer', 20000, '2026-03-03', { toAccountId: 'b' }); tx('4', 'expense', 999, '2026-03-11');
is(B.balances(), { a: 83750, b: 20000 });
is(B.budgetState({ amount: 2000 }, '2026-03').spent, 2249);

// Loan: 12 % a year on 1000 euros is 10 euros a month, and only the rest pays the loan back.
const loan = { id: 'l', principal: 100000, rate: 12 };
start(rent({ amount: 11000, loanId: 'l' }), [loan]); B.today('2026-02-01'); B.postDue(() => true);
is([B.loanState(loan).interest, B.loanState(loan).outstanding], [1000 + 900, 100000 - 10000 - 10100]);

// Amounts typed by hand and from a bank's file.
is(['12,50', '1.234,50', '1 234,5'].map(s => B.parseAmount(s)), [1250, 123450, 123450]);
is(['-12,34', '1.234,50', '1,234.50', '1 234', '1.234.567', '(5.00)'].map(B.parseCsvAmount), [-1234, 123450, 123450, 123400, 123456700, -500]);
is(['1.234', '-1,234'].map(B.parseCsvAmount), [NaN, NaN]); // could be thousands or decimals
console.log('Billet core ok');
