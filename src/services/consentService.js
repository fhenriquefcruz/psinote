import {
  collection,
  doc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where
} from 'firebase/firestore';
import { db } from '../firebase/config';
import { addActivity } from './activityService';
import {
  ACCEPTANCE_METHODS,
  getConsentTemplate,
  validateConsentBody
} from '../domain/consents';
import { isDateKey } from '../domain/charges';
import { parseDateValue } from '../utils/date';

const COLLECTION = 'consents';

const sha256 = async (text) => {
  const digest = await globalThis.crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(text)
  );
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
};

const logActivity = (psychologistId, action, consentId, status) =>
  addActivity({
    psychologistId,
    user: psychologistId,
    action,
    target: 'consent',
    targetId: consentId,
    details: { status }
  });

/** @returns {Promise<ConsentRecord[]>} */
export const getConsentsByPatient = async (psychologistId, patientId) => {
  const snapshot = await getDocs(query(
    collection(db, COLLECTION),
    where('psychologistId', '==', psychologistId),
    where('patientId', '==', patientId)
  ));

  return snapshot.docs
    .map((item) => /** @type {ConsentRecord} */ ({ id: item.id, ...item.data() }))
    .sort((left, right) =>
      (parseDateValue(right.createdAt)?.getTime() || 0)
      - (parseDateValue(left.createdAt)?.getTime() || 0)
    );
};

// O texto fica congelado na criação. Para mudar, cancela-se o termo e cria-se
// outro; assim o aceite sempre aponta para o texto exato que foi lido.
export const createConsent = async (psychologistId, { patient, templateId, body }) => {
  const template = getConsentTemplate(templateId);
  if (!template) throw new Error('Modelo de termo inválido.');

  const text = String(body || '').trim();
  const problem = validateConsentBody(text);
  if (problem) throw new Error(problem);

  const consentRef = doc(collection(db, COLLECTION));
  await setDoc(consentRef, {
    psychologistId,
    patientId: patient.id,
    patientName: patient.name,
    templateId: template.id,
    templateVersion: template.version,
    title: template.title,
    body: text,
    bodyHash: await sha256(text),
    status: 'pending',
    acceptedAt: null,
    acceptedOn: null,
    acceptedByName: '',
    acceptedByRole: null,
    acceptanceMethod: null,
    closedAt: null,
    closeReason: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    createdBy: psychologistId,
    updatedBy: psychologistId
  });
  await logActivity(psychologistId, 'consent.created', consentRef.id, 'pending');
  return consentRef.id;
};

export const acceptConsent = async (
  consentId,
  psychologistId,
  { name, role, method, acceptedOn }
) => {
  if (!name?.trim()) throw new Error('Informe quem aceitou.');
  if (!ACCEPTANCE_METHODS[method]) throw new Error('Informe a forma do aceite.');
  if (!isDateKey(acceptedOn)) throw new Error('Informe a data do aceite.');

  await updateDoc(doc(db, COLLECTION, consentId), {
    status: 'accepted',
    acceptedAt: serverTimestamp(),
    acceptedOn,
    acceptedByName: name.trim().slice(0, 160),
    acceptedByRole: role,
    acceptanceMethod: method,
    updatedAt: serverTimestamp(),
    updatedBy: psychologistId
  });
  await logActivity(psychologistId, 'consent.accepted', consentId, 'accepted');
};

// Pendente vira "cancelado"; aceito vira "revogado". O registro permanece.
export const closeConsent = async (consent, psychologistId, reason) => {
  if (!reason?.trim()) throw new Error('Informe o motivo.');
  const status = consent.status === 'accepted' ? 'revoked' : 'canceled';

  await updateDoc(doc(db, COLLECTION, consent.id), {
    status,
    closedAt: serverTimestamp(),
    closeReason: reason.trim().slice(0, 300),
    updatedAt: serverTimestamp(),
    updatedBy: psychologistId
  });
  await logActivity(psychologistId, 'consent.' + status, consent.id, status);
};
