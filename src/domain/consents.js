import { hasGuardian, isMinor, registrationLabel } from './people.js';
import { formatCents } from './money.js';
import { unprintableCharacters } from './printableText.js';

export const CONSENT_STATUS = {
  pending: { label: 'Aguardando aceite', badge: 'badge-warning' },
  accepted: { label: 'Aceito', badge: 'badge-success' },
  canceled: { label: 'Cancelado', badge: 'badge-neutral' },
  revoked: { label: 'Revogado', badge: 'badge-danger' }
};

export const ACCEPTANCE_METHODS = {
  on_screen: 'Aceite nesta tela',
  signed_paper: 'Assinado em papel',
  external_signature: 'Assinatura eletrônica externa'
};

export const MAX_CONSENT_BODY = 20_000;

const professionalLine = (profile) =>
  (profile?.name || '[nome profissional]')
  + ', ' + (registrationLabel(profile) || 'CRP [número]');

const partyLine = (patient) =>
  hasGuardian(patient)
    ? patient.name + ', neste ato representado(a) por ' + patient.guardian.name
      + (patient.guardian.relationship ? ' (' + patient.guardian.relationship + ')' : '')
    : patient.name;

// Textos-base para revisão. Trechos entre colchetes precisam ser preenchidos
// antes de salvar.
export const CONSENT_TEMPLATES = [
  {
    id: 'service_contract',
    version: 1,
    title: 'Contrato de serviços psicológicos',
    build: ({ patient, profile, feeCents }) => `Profissional: ${professionalLine(profile)}
Contratante: ${partyLine(patient)}

1. Serviço. Atendimento psicológico com frequência [semanal/quinzenal] e sessões de 50 minutos.

2. Valor. ${feeCents ? formatCents(feeCents) : '[valor]'} por sessão, com pagamento [no dia da sessão/até o dia X de cada mês].

3. Faltas e remarcações. Avisos com menos de [24] horas de antecedência [serão/não serão] cobrados.

4. Sigilo. As informações do atendimento são sigilosas, nos limites do Código de Ética Profissional do Psicólogo e da legislação.

5. Encerramento. Qualquer das partes pode encerrar o atendimento, preferencialmente com uma sessão de fechamento.`
  },
  {
    id: 'informed_consent',
    version: 1,
    title: 'Consentimento para atendimento psicológico',
    build: ({ patient, profile }) => `Profissional: ${professionalLine(profile)}
Pessoa atendida: ${partyLine(patient)}

Declaro que fui informado(a) sobre:

1. Os objetivos e a forma de trabalho: [descrever a proposta de atendimento].

2. O caráter voluntário do atendimento e a possibilidade de interrompê-lo a qualquer momento.

3. O sigilo profissional e as situações em que ele pode ser quebrado, nos limites do Código de Ética.

4. O registro obrigatório do atendimento e o meu direito de acesso às informações, conforme as normas profissionais.

Tive espaço para tirar dúvidas e concordo com o atendimento.`
  },
  {
    id: 'remote_and_data',
    version: 1,
    title: 'Atendimento on-line e uso de dados',
    build: ({ patient, profile }) => `Profissional: ${professionalLine(profile)}
Pessoa atendida: ${partyLine(patient)}

1. Os atendimentos on-line ocorrem por [plataforma utilizada], em local reservado para ambas as partes.

2. As sessões não são gravadas, salvo autorização específica e por escrito.

3. Em caso de queda de conexão, o contato será retomado por [meio alternativo].

4. Dados de cadastro, agenda, pagamento e registro profissional são tratados para prestar o atendimento e cumprir obrigações legais, com acesso restrito ao(à) profissional.

5. Pedidos sobre os dados pessoais podem ser feitos por [canal de contato].`
  }
];

export const getConsentTemplate = (id) =>
  CONSENT_TEMPLATES.find((template) => template.id === id) || null;

export const pendingPlaceholders = (body) =>
  [...new Set(String(body || '').match(/\[[^\]\n]+\]/g) || [])];

export const validateConsentBody = (body) => {
  const text = String(body || '').trim();
  if (!text) return 'O texto do termo está vazio.';
  if (text.length > MAX_CONSENT_BODY) return 'O texto do termo é longo demais.';

  // O texto fica congelado: um símbolo sem fonte impediria o PDF para sempre.
  const symbols = unprintableCharacters(text);
  if (symbols.length) return 'Remova os símbolos que o PDF não imprime: ' + symbols.join(' ');

  const missing = pendingPlaceholders(text);
  return missing.length ? 'Preencha antes de salvar: ' + missing.join(', ') : null;
};

// Menor de idade: só o responsável legal cadastrado pode aceitar.
export const requiredSigner = (patient) => {
  if (isMinor(patient?.birthDate) || hasGuardian(patient)) {
    return hasGuardian(patient)
      ? { role: 'guardian', name: patient.guardian.name }
      : null;
  }
  return { role: 'patient', name: patient?.name || '' };
};
