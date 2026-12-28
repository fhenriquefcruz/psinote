import { parseDateValue } from '../utils/date.js';

export const ageOn = (birthDate, reference = new Date()) => {
  const birth = parseDateValue(birthDate);
  if (!birth) return null;

  const beforeBirthday =
    reference.getMonth() < birth.getMonth()
    || (
      reference.getMonth() === birth.getMonth()
      && reference.getDate() < birth.getDate()
    );
  return reference.getFullYear() - birth.getFullYear() - (beforeBirthday ? 1 : 0);
};

export const isMinor = (birthDate, reference = new Date()) => {
  const age = ageOn(birthDate, reference);
  return age !== null && age >= 0 && age < 18;
};

export const hasGuardian = (patient) => Boolean(patient?.guardian?.name?.trim());

// Formato único do registro em telas, termos e documentos.
export const registrationNumber = (professional) =>
  professional?.crp
    ? professional.crp + (professional.crpUf ? ' (' + professional.crpUf + ')' : '')
    : '';

export const registrationLabel = (professional) =>
  professional?.crp ? 'CRP ' + registrationNumber(professional) : '';

export const firstName = (name) => String(name || '').trim().split(/\s+/)[0] || '';

// Quem recebe as mensagens e paga: o responsável legal, quando há um.
export const contactFor = (patient) =>
  hasGuardian(patient)
    ? {
        name: patient.guardian.name,
        phone: patient.guardian.phone || '',
        cpf: patient.guardian.cpf || '',
        isGuardian: true
      }
    : {
        name: patient?.name || '',
        phone: patient?.whatsapp || patient?.phone || '',
        cpf: patient?.cpf || '',
        isGuardian: false
      };
