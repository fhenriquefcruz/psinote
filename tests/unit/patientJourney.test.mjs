import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  CONSENT_TEMPLATES,
  pendingPlaceholders,
  requiredSigner,
  validateConsentBody
} from '../../src/domain/consents.js';
import { ageOn, contactFor, isMinor } from '../../src/domain/people.js';
import {
  normalizeBrazilPhone,
  paymentMessage,
  reminderMessage,
  whatsAppUrl
} from '../../src/domain/whatsapp.js';
import { isInternalPath, restoreDeepLink } from '../../src/utils/deepLink.js';
import { todayKey } from '../../src/utils/date.js';

const adult = { name: 'Ana Souza', whatsapp: '(65) 99999-0000', birthDate: '1990-05-10' };
const child = {
  name: 'Bia Lima',
  birthDate: '2016-05-10',
  guardian: { name: 'Carla Lima', phone: '65 98888-0000', relationship: 'mãe' }
};

describe('people', () => {
  const reference = new Date(2026, 4, 9, 12);

  test('age changes on the birthday, not before', () => {
    assert.equal(ageOn('2008-05-10', reference), 17);
    assert.equal(ageOn('2008-05-09', reference), 18);
    assert.equal(isMinor('2008-05-10', reference), true);
    assert.equal(isMinor('', reference), false);
  });

  test('guardian receives contact when present', () => {
    assert.equal(contactFor(child).name, 'Carla Lima');
    assert.equal(contactFor(adult).isGuardian, false);
  });
});

describe('whatsapp', () => {
  test('normalizes Brazilian numbers and rejects incomplete ones', () => {
    assert.equal(normalizeBrazilPhone('(65) 99999-0000'), '5565999990000');
    assert.equal(normalizeBrazilPhone('+55 65 99999-0000'), '5565999990000');
    assert.equal(normalizeBrazilPhone('065 3333-0000'), '556533330000');
    assert.equal(normalizeBrazilPhone('(55) 99999-0000'), '5555999990000');
    assert.equal(normalizeBrazilPhone('99999-0000'), null);
    assert.equal(whatsAppUrl('123', 'oi'), null);
  });

  test('messages reach the guardian and never reveal the kind of care', () => {
    const appointment = { date: '2026-12-28', time: '09:00', modality: 'online' };
    const reminder = reminderMessage({
      appointment, patient: child, professionalName: 'Dra. Paula'
    });
    const payment = paymentMessage({
      charge: { serviceDate: '2026-12-28', amountCents: 15000 },
      patient: child,
      professionalName: 'Dra. Paula',
      pixKey: 'paula@example.test'
    });

    assert.match(reminder, /^Olá, Carla! Confirmando o horário de Bia em segunda-feira/);
    assert.match(reminder, /às 09:00 \(on-line\)/);
    assert.match(payment, /28\/12: R\$ 150,00\.\nChave Pix: paula@example\.test/);
    for (const text of [reminder, payment]) {
      assert.doesNotMatch(text, /psic|terap|consulta|sess|paciente|clínic/i);
    }
  });
});

describe('consents', () => {
  test('every template needs review before it can be saved', () => {
    for (const template of CONSENT_TEMPLATES) {
      const body = template.build({ patient: adult, profile: { name: 'Paula' }, feeCents: 0 });
      assert.ok(pendingPlaceholders(body).length > 0, template.id);
      assert.match(validateConsentBody(body), /^Preencha antes de salvar/);
      assert.equal(validateConsentBody(body.replace(/\[[^\]\n]+\]/g, 'ok')), null);
    }
  });

  test('a minor without a registered guardian cannot accept', () => {
    assert.equal(requiredSigner({ name: 'Bia', birthDate: child.birthDate }), null);
    assert.deepEqual(requiredSigner(child), { role: 'guardian', name: 'Carla Lima' });
    assert.deepEqual(requiredSigner(adult), { role: 'patient', name: 'Ana Souza' });
  });
});

describe('deep link restore', () => {
  const storageWith = (value) => {
    const data = { 'psinote:deep-link': value };
    return {
      getItem: (key) => data[key] ?? null,
      removeItem: (key) => { delete data[key]; }
    };
  };

  test('restores internal paths once and ignores external ones', () => {
    const calls = [];
    const history = { replaceState: (_state, _title, path) => calls.push(path) };
    const storage = storageWith('/psinote/agenda?x=1');

    assert.equal(restoreDeepLink('/psinote/', { storage, history }), true);
    assert.equal(restoreDeepLink('/psinote/', { storage, history }), false);
    assert.equal(
      restoreDeepLink('/psinote/', { storage: storageWith('https://evil.test/'), history }),
      false
    );
    assert.deepEqual(calls, ['/psinote/agenda?x=1']);
    assert.equal(isInternalPath('//evil.test', '/'), false);
  });
});

describe('local date', () => {
  test('today follows the device timezone at night', (context) => {
    context.mock.timers.enable({ apis: ['Date'], now: new Date(2026, 11, 27, 23, 30) });
    assert.equal(todayKey(), '2026-12-27');
  });
});
