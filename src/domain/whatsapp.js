import { contactFor, firstName } from './people.js';
import { formatCents } from './money.js';
import { parseDateValue } from '../utils/date.js';

// Devolve o número no formato internacional ou null quando não dá para confiar.
export const normalizeBrazilPhone = (value) => {
  let digits = String(value || '').replace(/\D/g, '').replace(/^0+/, '');
  if (digits.length >= 12 && digits.startsWith('55')) digits = digits.slice(2);
  return /^[1-9]\d(9\d{8}|[2-5]\d{7})$/.test(digits) ? '55' + digits : null;
};

export const whatsAppUrl = (phone, text) => {
  const number = normalizeBrazilPhone(phone);
  return number
    ? 'https://wa.me/' + number + '?text=' + encodeURIComponent(text)
    : null;
};

const longDate = (value) =>
  parseDateValue(value)?.toLocaleDateString('pt-BR', {
    weekday: 'long',
    day: '2-digit',
    month: '2-digit'
  }) || '';

const signature = (professionalName) =>
  professionalName?.trim() ? '\n\n' + professionalName.trim() : '';

// As mensagens não citam terapia, psicologia nem motivo do atendimento: outra
// pessoa pode ler a notificação no aparelho.
export const reminderMessage = ({ appointment, patient, professionalName }) => {
  const contact = contactFor(patient);
  const about = contact.isGuardian ? ' de ' + firstName(patient.name) : '';

  return (
    'Olá, ' + firstName(contact.name) + '! '
    + 'Confirmando o horário' + about + ' em ' + longDate(appointment.date)
    + ', às ' + appointment.time
    + (appointment.modality === 'online' ? ' (on-line)' : '')
    + '. Pode responder SIM para confirmar ou me avisar se precisar remarcar?'
    + signature(professionalName)
  );
};

export const paymentMessage = ({ charge, patient, professionalName, pixKey }) => {
  const contact = contactFor(patient);

  return (
    'Olá, ' + firstName(contact.name) + '! '
    + 'Segue o valor referente a ' + charge.serviceDate.split('-').reverse().slice(0, 2).join('/')
    + ': ' + formatCents(charge.amountCents) + '.'
    + (pixKey?.trim() ? '\nChave Pix: ' + pixKey.trim() : '')
    + signature(professionalName)
  );
};
