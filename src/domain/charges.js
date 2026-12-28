import { parseMoneyToCents } from './money.js';

export const CHARGE_STATUS = {
  open: { label: 'A receber', badge: 'badge-warning' },
  overdue: { label: 'Em atraso', badge: 'badge-danger' },
  paid: { label: 'Recebido', badge: 'badge-success' },
  canceled: { label: 'Cancelada', badge: 'badge-neutral' }
};

export const PAYMENT_METHODS = {
  pix: 'Pix',
  cash: 'Dinheiro',
  credit_card: 'Cartão de crédito',
  debit_card: 'Cartão de débito',
  bank_transfer: 'Transferência',
  other: 'Outro'
};

export const RECEIPT_STATUSES = ['pending', 'issued', 'not_applicable'];

export const TAX_REGIMES = {
  pf: { label: 'Pessoa física (CPF)', document: 'Receita Saúde' },
  pj: { label: 'Pessoa jurídica (CNPJ)', document: 'NFS-e' }
};

export const receiptDocumentName = (taxRegime) =>
  TAX_REGIMES[taxRegime]?.document || 'Recibo';

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;
export const isDateKey = (value) => DATE_KEY.test(String(value || ''));

// ID previsível: o mesmo atendimento nunca gera duas cobranças.
export const appointmentChargeId = (appointmentId) => 'appt_' + appointmentId;

export const resolveFeeCents = (patient, profile) => {
  if (Number.isInteger(patient?.feeCents)) return patient.feeCents;
  return Number.isInteger(profile?.defaultFeeCents) ? profile.defaultFeeCents : 0;
};

export const chargeSituation = (charge, today) =>
  charge.status === 'open' && charge.dueDate < today ? 'overdue' : charge.status;

export const sumCents = (charges) =>
  charges.reduce((total, charge) => total + (Number(charge.amountCents) || 0), 0);

export const financeSummary = ({ open, paidInMonth, pendingReceipts }, today) => {
  const overdue = open.filter((charge) => chargeSituation(charge, today) === 'overdue');

  return {
    receivedCents: sumCents(paidInMonth),
    receivedCount: paidInMonth.length,
    openCents: sumCents(open),
    openCount: open.length,
    overdueCents: sumCents(overdue),
    overdueCount: overdue.length,
    receiptsCount: pendingReceipts.length
  };
};

export const unbilledAppointments = (appointments, charges) => {
  const billed = new Set(charges.map((charge) => charge.appointmentId).filter(Boolean));
  return appointments.filter(
    (appointment) => appointment.status === 'done' && !billed.has(appointment.id)
  );
};

export const validateChargeForm = (form) => {
  const errors = {};
  const amountCents = parseMoneyToCents(form.amount);

  if (!form.patientId) errors.patientId = 'Selecione o paciente.';
  if (!amountCents) errors.amount = 'Informe um valor maior que zero.';
  if (!isDateKey(form.serviceDate)) errors.serviceDate = 'Informe a data do atendimento.';
  if (!isDateKey(form.dueDate)) errors.dueDate = 'Informe o vencimento.';

  return { valid: Object.keys(errors).length === 0, errors, amountCents };
};

export const monthRange = (monthKey) => {
  const [year, month] = monthKey.split('-').map(Number);
  const lastDay = new Date(year, month, 0).getDate();
  return {
    start: monthKey + '-01',
    end: monthKey + '-' + String(lastDay).padStart(2, '0')
  };
};

export const shiftMonth = (monthKey, amount) => {
  const [year, month] = monthKey.split('-').map(Number);
  const date = new Date(year, month - 1 + amount, 1, 12);
  return date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0');
};

// Planilhas executam células iniciadas por estes caracteres como fórmula.
const csvCell = (value) => {
  const text = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(text) ? "'" + text : text;
  return '"' + safe.replace(/"/g, '""') + '"';
};

const brDate = (key) => (isDateKey(key) ? key.split('-').reverse().join('/') : '');

export const chargesToCsv = (charges, documentName = 'Recibo') => {
  const header = [
    'Pago em',
    'Atendimento',
    'Paciente',
    'Descrição',
    'Valor',
    'Forma',
    documentName,
    'Número'
  ];
  const receiptLabel = { issued: 'Emitido', pending: 'Pendente', not_applicable: 'Não se aplica' };

  const rows = charges.map((charge) => [
    brDate(charge.paidOn),
    brDate(charge.serviceDate),
    charge.patientName,
    charge.description,
    (charge.amountCents / 100).toFixed(2).replace('.', ','),
    PAYMENT_METHODS[charge.paymentMethod] || '',
    receiptLabel[charge.receiptStatus] || '',
    charge.receiptNumber
  ]);

  // BOM: o Excel abre os acentos corretamente.
  return '\ufeff' + [header, ...rows].map((row) => row.map(csvCell).join(';')).join('\r\n');
};
