import {
  collection,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where
} from 'firebase/firestore';
import { db } from '../firebase/config';
import { addActivity } from './activityService';
import {
  PAYMENT_METHODS,
  appointmentChargeId,
  isDateKey
} from '../domain/charges';
import { MAX_AMOUNT_CENTS } from '../domain/money';

const COLLECTION = 'charges';

/** @returns {Promise<ChargeRecord[]>} */
const runQuery = async (...constraints) => {
  const snapshot = await getDocs(query(collection(db, COLLECTION), ...constraints));
  return snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
};

const byKey = (key, direction = 1) => (left, right) =>
  String(left[key] || '').localeCompare(String(right[key] || '')) * direction;

const logActivity = (psychologistId, action, chargeId, status) =>
  addActivity({
    psychologistId,
    user: psychologistId,
    action,
    target: 'charge',
    targetId: chargeId,
    details: { status }
  });

const buildCharge = (psychologistId, data) => {
  if (!psychologistId) throw new Error('Usuário não autenticado.');
  if (!data.patientId) throw new Error('Paciente não informado.');
  if (
    !Number.isInteger(data.amountCents)
    || data.amountCents <= 0
    || data.amountCents > MAX_AMOUNT_CENTS
  ) {
    throw new Error('Valor inválido.');
  }
  if (!isDateKey(data.serviceDate) || !isDateKey(data.dueDate)) {
    throw new Error('Data inválida.');
  }

  return {
    psychologistId,
    patientId: data.patientId,
    patientName: data.patientName || 'Paciente',
    appointmentId: data.appointmentId || null,
    description: (data.description || 'Atendimento').trim().slice(0, 200),
    amountCents: data.amountCents,
    serviceDate: data.serviceDate,
    dueDate: data.dueDate,
    status: 'open',
    paidOn: null,
    paymentMethod: null,
    receiptStatus: 'pending',
    receiptNumber: '',
    receiptIssuedOn: null,
    cancelReason: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    createdBy: psychologistId,
    updatedBy: psychologistId
  };
};

export const createCharge = async (psychologistId, data) => {
  const chargeRef = doc(collection(db, COLLECTION));
  await setDoc(chargeRef, buildCharge(psychologistId, { ...data, appointmentId: null }));
  await logActivity(psychologistId, 'charge.created', chargeRef.id, 'open');
  return chargeRef.id;
};

// Chamado quando o atendimento vira "Realizado". O ID previsível e as regras do
// banco impedem uma segunda cobrança para o mesmo atendimento.
export const createChargeForAppointment = async (psychologistId, appointment, amountCents) => {
  const chargeRef = doc(db, COLLECTION, appointmentChargeId(appointment.id));

  await setDoc(chargeRef, buildCharge(psychologistId, {
    patientId: appointment.patientId,
    patientName: appointment.patientName,
    appointmentId: appointment.id,
    description: 'Atendimento',
    amountCents,
    serviceDate: appointment.date,
    dueDate: appointment.date
  }));
  await logActivity(psychologistId, 'charge.created', chargeRef.id, 'open');
  return chargeRef.id;
};

export const getOpenCharges = async (psychologistId) =>
  (await runQuery(
    where('psychologistId', '==', psychologistId),
    where('status', '==', 'open')
  )).sort(byKey('dueDate'));

export const getPaidCharges = (psychologistId, start, end) =>
  runQuery(
    where('psychologistId', '==', psychologistId),
    where('status', '==', 'paid'),
    where('paidOn', '>=', start),
    where('paidOn', '<=', end),
    orderBy('paidOn', 'desc')
  );

export const getPendingReceipts = async (psychologistId) =>
  (await runQuery(
    where('psychologistId', '==', psychologistId),
    where('status', '==', 'paid'),
    where('receiptStatus', '==', 'pending')
  )).sort(byKey('paidOn'));

export const getCanceledCharges = async (psychologistId) =>
  (await runQuery(
    where('psychologistId', '==', psychologistId),
    where('status', '==', 'canceled')
  )).sort(byKey('serviceDate', -1));

export const getChargesByServiceDate = (psychologistId, start, end) =>
  runQuery(
    where('psychologistId', '==', psychologistId),
    where('serviceDate', '>=', start),
    where('serviceDate', '<=', end),
    orderBy('serviceDate', 'desc')
  );

export const getChargesByPatient = async (psychologistId, patientId) =>
  (await runQuery(
    where('psychologistId', '==', psychologistId),
    where('patientId', '==', patientId)
  )).sort(byKey('serviceDate', -1));

const changeCharge = async (chargeId, psychologistId, action, expected, changes) => {
  const chargeRef = doc(db, COLLECTION, chargeId);
  const snapshot = await getDoc(chargeRef);
  const current = snapshot.exists() ? snapshot.data() : null;

  if (!current || current.psychologistId !== psychologistId) {
    throw new Error('Cobrança não encontrada.');
  }
  if (!expected(current)) {
    throw new Error('A situação desta cobrança mudou. Atualize a tela.');
  }

  await updateDoc(chargeRef, {
    ...changes,
    updatedAt: serverTimestamp(),
    updatedBy: psychologistId
  });
  await logActivity(psychologistId, action, chargeId, changes.status || current.status);
};

const isOpen = (charge) => charge.status === 'open';

export const updateOpenCharge = (chargeId, psychologistId, { amountCents, dueDate, description }) =>
  changeCharge(chargeId, psychologistId, 'charge.updated', isOpen, {
    amountCents,
    dueDate,
    description: (description || 'Atendimento').trim().slice(0, 200)
  });

export const registerPayment = async (chargeId, psychologistId, { paidOn, paymentMethod }) => {
  if (!isDateKey(paidOn)) throw new Error('Informe a data do pagamento.');
  if (!PAYMENT_METHODS[paymentMethod]) throw new Error('Informe a forma de pagamento.');

  await changeCharge(chargeId, psychologistId, 'charge.paid', isOpen, {
    status: 'paid',
    paidOn,
    paymentMethod
  });
};

export const undoPayment = (chargeId, psychologistId) =>
  changeCharge(
    chargeId,
    psychologistId,
    'charge.payment_undone',
    (charge) => charge.status === 'paid' && charge.receiptStatus !== 'issued',
    { status: 'open', paidOn: null, paymentMethod: null, receiptStatus: 'pending' }
  );

export const cancelCharge = async (chargeId, psychologistId, cancelReason) => {
  if (!cancelReason?.trim()) throw new Error('Informe o motivo.');
  await changeCharge(chargeId, psychologistId, 'charge.canceled', isOpen, {
    status: 'canceled',
    cancelReason: cancelReason.trim().slice(0, 300)
  });
};

export const reopenCharge = (chargeId, psychologistId) =>
  changeCharge(
    chargeId,
    psychologistId,
    'charge.reopened',
    (charge) => charge.status === 'canceled',
    { status: 'open', cancelReason: '' }
  );

const isPaid = (charge) => charge.status === 'paid';

export const registerReceipt = async (chargeId, psychologistId, { issuedOn, number }) => {
  if (!isDateKey(issuedOn)) throw new Error('Informe a data de emissão.');
  await changeCharge(chargeId, psychologistId, 'charge.receipt_registered', isPaid, {
    receiptStatus: 'issued',
    receiptIssuedOn: issuedOn,
    receiptNumber: (number || '').trim().slice(0, 80)
  });
};

export const setReceiptNotApplicable = (chargeId, psychologistId) =>
  changeCharge(chargeId, psychologistId, 'charge.receipt_dismissed', isPaid, {
    receiptStatus: 'not_applicable',
    receiptIssuedOn: null,
    receiptNumber: ''
  });

export const undoReceipt = (chargeId, psychologistId) =>
  changeCharge(chargeId, psychologistId, 'charge.receipt_undone', isPaid, {
    receiptStatus: 'pending',
    receiptIssuedOn: null,
    receiptNumber: ''
  });
