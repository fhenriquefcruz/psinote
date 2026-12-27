import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  appointmentChargeId,
  chargeSituation,
  chargesToCsv,
  financeSummary,
  monthRange,
  resolveFeeCents,
  shiftMonth,
  unbilledAppointments,
  validateChargeForm
} from '../../src/domain/charges.js';
import { centsToInput, formatCents, parseMoneyToCents } from '../../src/domain/money.js';
import { formatCpf, isValidCpf } from '../../src/domain/cpf.js';

describe('money', () => {
  test('parses Brazilian input into integer cents', () => {
    assert.equal(parseMoneyToCents('150'), 15000);
    assert.equal(parseMoneyToCents('150,5'), 15050);
    assert.equal(parseMoneyToCents('R$ 1.250,00'), 125000);
    assert.equal(parseMoneyToCents('1250.00'), 125000);
    assert.equal(parseMoneyToCents('1.250'), 125000);
    assert.equal(parseMoneyToCents('19,99'), 1999);
    assert.equal(parseMoneyToCents('0'), 0);
  });

  test('rejects ambiguous, negative and oversized values', () => {
    for (const value of ['', 'abc', '-10', '1,2,3', '12,345', '100000,01']) {
      assert.equal(parseMoneyToCents(value), null, value);
    }
  });

  test('formats cents and round-trips through the input', () => {
    assert.equal(formatCents(125050), 'R$ 1.250,50');
    assert.equal(parseMoneyToCents(centsToInput(125050)), 125050);
    assert.equal(centsToInput(null), '');
  });
});

describe('cpf', () => {
  test('validates check digits and formats while typing', () => {
    assert.equal(isValidCpf('529.982.247-25'), true);
    assert.equal(isValidCpf('529.982.247-24'), false);
    assert.equal(isValidCpf('111.111.111-11'), false);
    assert.equal(formatCpf('5299'), '529.9');
    assert.equal(formatCpf('52998224725999'), '529.982.247-25');
  });
});

describe('charges', () => {
  const today = '2026-12-27';

  test('an explicit zero fee wins over the professional default', () => {
    assert.equal(resolveFeeCents({ feeCents: 0 }, { defaultFeeCents: 15000 }), 0);
    assert.equal(resolveFeeCents({ feeCents: null }, { defaultFeeCents: 15000 }), 15000);
    assert.equal(resolveFeeCents({ feeCents: 9000 }, { defaultFeeCents: 15000 }), 9000);
    assert.equal(resolveFeeCents(undefined, null), 0);
  });

  test('a charge is overdue only after its due date', () => {
    assert.equal(chargeSituation({ status: 'open', dueDate: today }, today), 'open');
    assert.equal(chargeSituation({ status: 'open', dueDate: '2026-12-26' }, today), 'overdue');
    assert.equal(chargeSituation({ status: 'paid', dueDate: '2026-01-01' }, today), 'paid');
  });

  test('summary separates received, open and overdue amounts', () => {
    const summary = financeSummary({
      open: [
        { status: 'open', dueDate: '2026-12-01', amountCents: 100 },
        { status: 'open', dueDate: '2026-12-31', amountCents: 200 }
      ],
      paidInMonth: [{ amountCents: 1999 }, { amountCents: 1 }],
      pendingReceipts: [{}]
    }, today);

    assert.equal(summary.openCents, 300);
    assert.equal(summary.overdueCents, 100);
    assert.equal(summary.overdueCount, 1);
    assert.equal(summary.receivedCents, 2000);
    assert.equal(summary.receiptsCount, 1);
  });

  test('only completed appointments without a charge are listed as unbilled', () => {
    const appointments = [
      { id: 'a', status: 'done' },
      { id: 'b', status: 'done' },
      { id: 'c', status: 'missed' }
    ];
    assert.deepEqual(
      unbilledAppointments(appointments, [{ appointmentId: 'a' }, { appointmentId: null }]),
      [{ id: 'b', status: 'done' }]
    );
    assert.equal(appointmentChargeId('a'), 'appt_a');
  });

  test('form requires patient, positive amount and dates', () => {
    const result = validateChargeForm({ patientId: '', amount: '0', serviceDate: '', dueDate: 'x' });
    assert.deepEqual(Object.keys(result.errors).sort(), [
      'amount', 'dueDate', 'patientId', 'serviceDate'
    ]);
  });

  test('month helpers handle leap years and year boundaries', () => {
    assert.deepEqual(monthRange('2028-02'), { start: '2028-02-01', end: '2028-02-29' });
    assert.equal(shiftMonth('2026-12', 1), '2027-01');
    assert.equal(shiftMonth('2027-01', -1), '2026-12');
  });

  test('CSV neutralizes spreadsheet formulas and escapes quotes', () => {
    const csv = chargesToCsv([{
      paidOn: today,
      serviceDate: '2026-12-20',
      patientName: '=HYPERLINK("x")',
      description: 'Sessão; avulsa',
      amountCents: 15050,
      paymentMethod: 'pix',
      receiptStatus: 'issued',
      receiptNumber: '42'
    }], 'Receita Saúde');

    assert.ok(csv.startsWith('\ufeff'));
    assert.ok(csv.includes('"\'=HYPERLINK(""x"")"'));
    assert.ok(csv.includes('"27/12/2026";"20/12/2026"'));
    assert.ok(csv.includes('"150,50";"Pix";"Emitido";"42"'));
  });
});
