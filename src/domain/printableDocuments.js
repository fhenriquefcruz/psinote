import { ACCEPTANCE_METHODS, CONSENT_STATUS } from './consents.js';
import { hasGuardian, registrationLabel } from './people.js';
import { formatDatePtBr, longDatePtBr, parseDateValue, todayKey } from '../utils/date.js';

export const letterheadFor = (professional) => ({
  name: professional?.name || 'Profissional não informado',
  detail: ['Psicologia', registrationLabel(professional)].filter(Boolean).join('  |  '),
  contact: professional?.documentContact || ''
});

const professionalSignature = (professional) => ({
  name: professional?.name || 'Profissional não informado',
  detail: registrationLabel(professional) || 'Registro profissional não informado'
});

const sectionBlocks = (sections) =>
  sections.flatMap(({ heading, paragraphs }) => [
    ...(heading ? [{ type: 'heading', text: heading }] : []),
    ...paragraphs.filter(Boolean).map((text) => ({ type: 'text', text }))
  ]);

/** @returns {PrintableDocument} */
export const psychologicalDocument = ({ model, template, professional }) => ({
  title: model.title,
  reference: template ? template.id + ' v' + template.version : '',
  letterhead: letterheadFor(professional),
  facts: model.identification,
  blocks: sectionBlocks(model.sections),
  closing: {
    placeAndDate: model.closing.place + ', ' + longDatePtBr(model.closing.issueDate) + '.',
    signatures: [professionalSignature(professional)]
  },
  signable: true
});

// As partes abrem o termo como "Rótulo: valor". No PDF elas vão para o quadro de
// identificação; o texto é o mesmo, só muda o lugar na página.
const splitParties = (body) => {
  const lines = String(body || '').split('\n');
  const facts = [];
  while (lines.length) {
    const party = lines[0].match(/^(Profissional|Contratante|Pessoa atendida): (.+)$/);
    if (!party && lines[0].trim()) break;
    if (party) facts.push([party[1], party[2]]);
    lines.shift();
  }
  return lines.length ? { facts, text: lines.join('\n') } : { facts: [], text: body };
};

/** @returns {PrintableDocument} */
export const consentDocument = ({ consent, professional }) => {
  const accepted = ['accepted', 'revoked'].includes(consent.status);
  const { facts, text } = splitParties(consent.body);
  const terms = { type: 'text', text, clauses: true };
  const base = {
    title: consent.title,
    reference: consent.templateId + ' v' + consent.templateVersion,
    letterhead: letterheadFor(professional),
    facts
  };

  if (!accepted) {
    return {
      ...base,
      kicker: consent.status === 'canceled' ? 'Cancelado, sem validade' : '',
      blocks: [terms],
      closing: {
        placeAndDate: 'Local e data: ______________________________________',
        signatures: [
          { name: 'Paciente ou responsável legal', detail: 'Nome completo e assinatura' },
          professionalSignature(professional)
        ]
      },
      signable: true
    };
  }

  const recordedAt = parseDateValue(consent.acceptedAt);
  return {
    ...base,
    kicker: consent.status === 'revoked' ? 'Revogado' : '',
    blocks: [
      terms,
      { type: 'heading', text: 'Registro do aceite' },
      {
        type: 'facts',
        facts: [
          [
            'Aceito por',
            consent.acceptedByName
              + (consent.acceptedByRole === 'guardian' ? ' (responsável legal)' : '')
          ],
          ['Data', longDatePtBr(consent.acceptedOn)],
          ['Forma', ACCEPTANCE_METHODS[consent.acceptanceMethod]],
          ['Registrado em', recordedAt?.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })],
          ['Situação', CONSENT_STATUS[consent.status].label],
          ['Motivo', consent.closeReason],
          ['Código do texto', consent.bodyHash, 'code']
        ]
      }
    ],
    signable: false
  };
};

const ANAMNESIS = [
  ['chiefComplaint', 'Demanda principal'],
  ['familyHistory', 'Contexto familiar'],
  ['medicalHistory', 'Histórico de saúde relatado'],
  ['medications', 'Medicações relatadas'],
  ['therapeuticGoals', 'Objetivos de acompanhamento'],
  ['initialObservations', 'Observações iniciais']
];

const SESSION_STATUS = { finalized: 'Finalizada', draft: 'Rascunho', scheduled: 'Agendada' };

const internalFooter = () => 'Uso interno e sigiloso. Gerado em ' + formatDatePtBr(todayKey()) + '.';

/** @returns {PrintableDocument} */
export const patientSummary = ({ patient, sessions, professional }) => {
  const anamnesis = ANAMNESIS
    .map(([field, heading]) => ({ heading, paragraphs: [patient.anamnesis?.[field]?.trim()] }))
    .filter(({ paragraphs }) => paragraphs[0]);
  const listed = sessions.filter((session) => session.status !== 'archived');

  return {
    title: 'Resumo do paciente',
    kicker: 'Uso interno, sigiloso',
    letterhead: letterheadFor(professional),
    facts: [
      ['Nome', patient.name],
      ['Nascimento', patient.birthDate && formatDatePtBr(patient.birthDate)],
      ['WhatsApp', patient.whatsapp],
      ['E-mail', patient.email],
      ['Profissão', patient.profession],
      [
        'Responsável legal',
        hasGuardian(patient)
          ? [patient.guardian.name, patient.guardian.phone].filter(Boolean).join(', ')
          : ''
      ]
    ],
    blocks: [
      ...sectionBlocks(anamnesis),
      { type: 'heading', text: 'Sessões' },
      listed.length
        ? {
            type: 'table',
            columns: [
              { label: 'Data', width: 28 },
              { label: 'Tema principal' },
              { label: 'Situação', width: 30 }
            ],
            rows: listed.map((session) => [
              formatDatePtBr(session.date),
              session.mainTheme,
              SESSION_STATUS[session.status] || 'Rascunho'
            ])
          }
        : { type: 'text', text: 'Nenhuma sessão registrada.' }
    ],
    footer: internalFooter()
  };
};

/** @returns {PrintableDocument} */
export const practiceStatistics = ({ active, archived, deleted, sessions, professional }) => ({
  title: 'Relatório estatístico',
  kicker: 'Uso interno',
  letterhead: letterheadFor(professional),
  facts: [['Posição em', longDatePtBr(todayKey())]],
  blocks: [
    {
      type: 'table',
      columns: [{ label: 'Indicador' }, { label: 'Quantidade', width: 32, align: 'right' }],
      rows: [
        ['Pacientes cadastrados', active + archived + deleted],
        ['Pacientes ativos', active],
        ['Pacientes arquivados', archived],
        ['Pacientes na lixeira', deleted],
        ['Sessões registradas (ativos e arquivados)', sessions]
      ]
    }
  ],
  footer: internalFooter()
});
