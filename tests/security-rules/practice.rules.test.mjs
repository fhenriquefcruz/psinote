import fs from 'node:fs';
import { after, before, beforeEach, describe, test } from 'node:test';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where
} from 'firebase/firestore';

let testEnv;
const STAMP = '2026-12-01T00:00:00.000Z';

const owned = (owner, extra = {}) => ({
  psychologistId: owner,
  createdAt: STAMP,
  updatedAt: STAMP,
  createdBy: owner,
  updatedBy: owner,
  ...extra
});

const charge = (owner = 'alice', extra = {}) => owned(owner, {
  patientId: 'alice-patient',
  patientName: 'Synthetic patient',
  appointmentId: null,
  description: 'Atendimento',
  amountCents: 15000,
  serviceDate: '2026-12-01',
  dueDate: '2026-12-01',
  status: 'open',
  paidOn: null,
  paymentMethod: null,
  receiptStatus: 'pending',
  receiptNumber: '',
  receiptIssuedOn: null,
  cancelReason: '',
  ...extra
});

const consent = (owner = 'alice', extra = {}) => owned(owner, {
  patientId: 'alice-patient',
  patientName: 'Synthetic patient',
  templateId: 'informed_consent',
  templateVersion: 1,
  title: 'Consentimento',
  body: 'Synthetic consent text',
  bodyHash: 'a'.repeat(64),
  status: 'pending',
  acceptedAt: null,
  acceptedOn: null,
  acceptedByName: '',
  acceptedByRole: null,
  acceptanceMethod: null,
  closedAt: null,
  closeReason: '',
  ...extra
});

const as = (uid) => testEnv.authenticatedContext(uid).firestore();
const touch = { updatedAt: STAMP, updatedBy: 'alice' };
const pay = { ...touch, status: 'paid', paidOn: '2026-12-02', paymentMethod: 'pix' };
const accept = () => ({
  ...touch,
  status: 'accepted',
  acceptedAt: serverTimestamp(),
  acceptedOn: '2026-12-02',
  acceptedByName: 'Synthetic patient',
  acceptedByRole: 'patient',
  acceptanceMethod: 'on_screen'
});

before(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: 'demo-psinote-rules',
    firestore: { rules: fs.readFileSync('firestore.rules', 'utf8') }
  });
});

beforeEach(async () => {
  await testEnv.clearFirestore();
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    const user = (name, blocked = false) => ({
      name, email: name + '@example.test', role: 'user', blocked, createdAt: STAMP, updatedAt: STAMP
    });

    await Promise.all([
      setDoc(doc(db, 'users/alice'), user('alice')),
      setDoc(doc(db, 'users/bob'), user('bob')),
      setDoc(doc(db, 'users/blocked'), user('blocked', true)),
      setDoc(doc(db, 'patients/alice-patient'), owned('alice', { name: 'A', status: 'active' })),
      setDoc(doc(db, 'patients/alice-other'), owned('alice', { name: 'B', status: 'active' })),
      setDoc(doc(db, 'patients/bob-patient'), owned('bob', { name: 'C', status: 'active' })),
      setDoc(doc(db, 'appointments/done'), owned('alice', {
        patientId: 'alice-patient', status: 'done', date: '2026-12-01', time: '09:00'
      })),
      setDoc(doc(db, 'appointments/scheduled'), owned('alice', {
        patientId: 'alice-patient', status: 'scheduled', date: '2026-12-01', time: '10:00'
      })),
      setDoc(doc(db, 'charges/open'), charge()),
      setDoc(doc(db, 'charges/paid'), charge('alice', {
        status: 'paid', paidOn: '2026-12-02', paymentMethod: 'pix'
      })),
      setDoc(doc(db, 'charges/receipted'), charge('alice', {
        status: 'paid',
        paidOn: '2026-12-02',
        paymentMethod: 'pix',
        receiptStatus: 'issued',
        receiptIssuedOn: '2026-12-02'
      })),
      setDoc(doc(db, 'consents/pending'), consent()),
      setDoc(doc(db, 'consents/accepted'), consent('alice', {
        status: 'accepted',
        acceptedAt: STAMP,
        acceptedOn: '2026-12-02',
        acceptedByName: 'Synthetic patient',
        acceptedByRole: 'patient',
        acceptanceMethod: 'on_screen'
      }))
    ]);
  });
});

after(async () => {
  await testEnv?.cleanup();
});

describe('charges', () => {
  test('owner creates and lists charges; other, blocked and anonymous accounts cannot', async () => {
    await assertSucceeds(setDoc(doc(as('alice'), 'charges/new'), charge()));
    await assertSucceeds(getDocs(query(
      collection(as('alice'), 'charges'),
      where('psychologistId', '==', 'alice'),
      where('status', '==', 'open')
    )));

    await assertFails(getDoc(doc(as('bob'), 'charges/open')));
    await assertFails(updateDoc(doc(as('bob'), 'charges/open'), { ...pay, updatedBy: 'bob' }));
    await assertFails(getDoc(doc(testEnv.unauthenticatedContext().firestore(), 'charges/open')));
    await assertFails(setDoc(doc(as('blocked'), 'charges/x'), charge('blocked')));
  });

  test('a charge cannot point to another tenant or carry unexpected fields', async () => {
    await assertFails(setDoc(doc(as('bob'), 'charges/x'), charge('alice')));
    await assertFails(setDoc(doc(as('bob'), 'charges/x'), charge('bob')));
    await assertFails(setDoc(doc(as('alice'), 'charges/x'), charge('alice', { patientId: 'bob-patient' })));
    await assertFails(setDoc(doc(as('alice'), 'charges/x'), charge('alice', { evolution: 'clinical' })));
  });

  test('amounts must be positive integer cents and a charge starts open', async () => {
    for (const amountCents of [0, -1, 10.5, '100', 10000001]) {
      await assertFails(setDoc(doc(as('alice'), 'charges/x'), charge('alice', { amountCents })));
    }
    await assertFails(setDoc(doc(as('alice'), 'charges/x'), charge('alice', {
      status: 'paid', paidOn: '2026-12-02', paymentMethod: 'pix'
    })));
  });

  test('a completed appointment gets exactly one charge', async () => {
    const billed = charge('alice', { appointmentId: 'done' });
    await assertFails(setDoc(doc(as('alice'), 'charges/other-id'), billed));
    await assertFails(setDoc(doc(as('alice'), 'charges/appt_done'), charge()));
    await assertSucceeds(setDoc(doc(as('alice'), 'charges/appt_done'), billed));
    await assertFails(setDoc(
      doc(as('alice'), 'charges/appt_done'),
      { ...billed, createdAt: '2026-12-05T00:00:00.000Z' }
    ));

    await assertFails(setDoc(
      doc(as('alice'), 'charges/appt_scheduled'),
      charge('alice', { appointmentId: 'scheduled' })
    ));
    await assertFails(setDoc(
      doc(as('alice'), 'charges/appt_done2'),
      charge('alice', { appointmentId: 'done2' })
    ));
  });

  test('payment keeps the amount intact', async () => {
    await assertFails(updateDoc(doc(as('alice'), 'charges/open'), { ...pay, amountCents: 1 }));
    await assertFails(updateDoc(doc(as('alice'), 'charges/open'), { ...pay, paymentMethod: 'gold' }));
    await assertSucceeds(updateDoc(doc(as('alice'), 'charges/open'), pay));
    await assertFails(updateDoc(doc(as('alice'), 'charges/open'), { ...touch, amountCents: 1 }));
  });

  test('open charges can be edited or canceled with a reason, and reopened', async () => {
    const ref = doc(as('alice'), 'charges/open');
    await assertSucceeds(updateDoc(ref, { ...touch, amountCents: 20000, dueDate: '2026-12-10' }));
    await assertFails(updateDoc(ref, { ...touch, patientId: 'alice-other' }));
    await assertFails(updateDoc(ref, { ...touch, status: 'canceled', cancelReason: '' }));
    await assertSucceeds(updateDoc(ref, { ...touch, status: 'canceled', cancelReason: 'Isenção' }));
    await assertFails(updateDoc(ref, pay));
    await assertSucceeds(updateDoc(ref, { ...touch, status: 'open', cancelReason: '' }));
  });

  test('an issued receipt must be undone before the payment is', async () => {
    const undo = { ...touch, status: 'open', paidOn: null, paymentMethod: null, receiptStatus: 'pending' };
    const ref = doc(as('alice'), 'charges/receipted');

    await assertFails(updateDoc(ref, { ...undo, receiptIssuedOn: null }));
    await assertFails(updateDoc(ref, undo));
    await assertSucceeds(updateDoc(ref, {
      ...touch, receiptStatus: 'pending', receiptIssuedOn: null, receiptNumber: ''
    }));
    await assertSucceeds(updateDoc(ref, undo));
  });

  test('receipts exist only for paid charges and need an issue date', async () => {
    const receipt = {
      ...touch, receiptStatus: 'issued', receiptIssuedOn: '2026-12-03', receiptNumber: '1'
    };
    await assertFails(updateDoc(doc(as('alice'), 'charges/open'), receipt));
    await assertFails(updateDoc(doc(as('alice'), 'charges/paid'), { ...receipt, receiptIssuedOn: null }));
    await assertSucceeds(updateDoc(doc(as('alice'), 'charges/paid'), receipt));
  });

  test('charges cannot be deleted by the browser', async () => {
    await assertFails(deleteDoc(doc(as('alice'), 'charges/open')));
  });
});

describe('consents', () => {
  test('owner creates pending consents only for own patients', async () => {
    await assertSucceeds(setDoc(doc(as('alice'), 'consents/new'), consent()));
    await assertFails(setDoc(doc(as('alice'), 'consents/x'), consent('alice', { patientId: 'bob-patient' })));
    await assertFails(setDoc(doc(as('alice'), 'consents/x'), consent('alice', { status: 'accepted' })));
    await assertFails(getDoc(doc(as('bob'), 'consents/pending')));
  });

  test('acceptance uses server time and never changes the text', async () => {
    const ref = doc(as('alice'), 'consents/pending');
    await assertFails(updateDoc(ref, { ...accept(), body: 'Changed' }));
    await assertFails(updateDoc(ref, { ...accept(), acceptedAt: new Date('2020-01-01') }));
    await assertFails(updateDoc(ref, { ...accept(), acceptedByName: '' }));
    await assertFails(updateDoc(ref, { ...touch, body: 'Changed' }));
    await assertSucceeds(updateDoc(ref, accept()));
  });

  test('accepted consent can only be revoked, keeping who accepted it', async () => {
    const ref = doc(as('alice'), 'consents/accepted');
    const revoke = {
      ...touch, status: 'revoked', closedAt: serverTimestamp(), closeReason: 'Pedido do paciente'
    };
    await assertFails(updateDoc(ref, accept()));
    await assertFails(updateDoc(ref, { ...revoke, closeReason: '' }));
    await assertFails(updateDoc(ref, { ...revoke, acceptedByName: 'Other' }));
    await assertFails(deleteDoc(ref));
    await assertSucceeds(updateDoc(ref, revoke));
    await assertFails(updateDoc(ref, { ...touch, status: 'accepted' }));
  });
});

describe('billing preferences and reminders', () => {
  test('profile accepts valid billing preferences and still protects the role', async () => {
    const ref = doc(as('alice'), 'users/alice');
    await assertSucceeds(updateDoc(ref, { taxRegime: 'pj', defaultFeeCents: 15000, pixKey: 'a@example.test' }));
    await assertSucceeds(updateDoc(ref, { name: 'Alice' }));
    await assertSucceeds(updateDoc(ref, { documentContact: 'Rua Sintética, 10' }));
    await assertFails(updateDoc(ref, { documentContact: 'x'.repeat(161) }));
    await assertFails(updateDoc(ref, { taxRegime: 'none' }));
    await assertFails(updateDoc(ref, { defaultFeeCents: -1 }));
    await assertFails(updateDoc(ref, { defaultFeeCents: 15000, role: 'admin' }));
  });

  test('a reminder can be marked only while the appointment is open', async () => {
    await assertSucceeds(updateDoc(doc(as('alice'), 'appointments/scheduled'), {
      ...touch, reminderOpenedAt: serverTimestamp()
    }));
    await assertFails(updateDoc(doc(as('alice'), 'appointments/done'), {
      ...touch, reminderOpenedAt: serverTimestamp()
    }));
  });
});
