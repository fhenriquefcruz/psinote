import assert from 'node:assert/strict';
import fs from 'node:fs';
import { describe, test } from 'node:test';
import {
  consentDocument,
  patientSummary,
  practiceStatistics,
  psychologicalDocument
} from '../../src/domain/printableDocuments.js';
import { safeDocumentFileName } from '../../src/domain/documents.js';
import { validateConsentBody } from '../../src/domain/consents.js';
import { toPrintable, unprintableCharacters } from '../../src/domain/printableText.js';
import { renderPdf } from '../../src/pdf/pdfEngine.js';

const font = (name) => fs.readFileSync('src/assets/fonts/' + name + '.ttf').toString('base64');
const fonts = {
  serif: font('Newsreader-400Regular'),
  'serif-medium': font('Newsreader-500Medium'),
  sans: font('Inter-400Regular'),
  'sans-strong': font('Inter-600SemiBold')
};
const professional = {
  name: 'Profissional Sintética',
  crp: '14/01234',
  crpUf: 'MS',
  documentContact: 'Rua Sintética, 10'
};
const consent = {
  templateId: 'service_contract',
  templateVersion: 1,
  title: 'Contrato',
  body: 'Texto sintético.',
  bodyHash: 'a'.repeat(64),
  status: 'pending'
};
const report = (paragraphs) => psychologicalDocument({
  professional,
  template: { id: 'system.psychological-report', version: 1 },
  model: {
    title: 'Relatório psicológico',
    identification: [['Pessoa atendida', 'Pessoa Sintética']],
    sections: [{ heading: 'Análise', paragraphs }],
    closing: { place: 'Campo Grande', issueDate: '2026-12-28' }
  }
});

describe('printable text', () => {
  test('normalizes pasted text without changing its meaning', () => {
    assert.equal(toPrintable('ac\u0327a\u0303o\u200b \u25cf item\r\n'), 'ação • item');
    assert.deepEqual(unprintableCharacters('“Você” – 50% • €'), []);
  });

  test('refuses symbols the embedded fonts cannot print', () => {
    assert.throws(() => toPrintable('feito ✓'), /✓/);
    assert.match(validateConsentBody('Combinado 👍'), /👍/);
  });
});

test('file names drop accents without breaking words', () => {
  assert.equal(
    safeDocumentFileName('Declaração', 'Júlia Conceição', '2026-12-28'),
    'Declaracao_Julia-Conceicao_2026-12-28.pdf'
  );
});

describe('document standard', () => {
  test('every document shares the letterhead and none shows the product name', () => {
    const models = [
      report(['Texto.']),
      consentDocument({ consent, professional }),
      patientSummary({ patient: { name: 'Pessoa Sintética' }, sessions: [], professional }),
      practiceStatistics({ active: 1, archived: 2, deleted: 3, sessions: 4, professional })
    ];
    for (const model of models) {
      assert.deepEqual(model.letterhead, {
        name: 'Profissional Sintética',
        detail: 'Psicologia  |  CRP 14/01234 (MS)',
        contact: 'Rua Sintética, 10'
      });
      assert.doesNotMatch(JSON.stringify(model), /PsiNote/);
      assert.ok(renderPdf(model, fonts).getNumberOfPages() >= 1);
    }
  });

  test('statistics add up archived and deleted patients', () => {
    const { rows } = practiceStatistics({
      active: 1, archived: 2, deleted: 3, sessions: 4, professional
    }).blocks[0];
    assert.deepEqual(rows.map((row) => row[1]), [6, 1, 2, 3, 4]);
  });

  test('only documents meant for signature reserve initials on inner pages', () => {
    assert.equal(report(['Texto.']).signable, true);
    assert.equal(consentDocument({ consent, professional }).signable, true);
    assert.equal(consentDocument({
      professional,
      consent: { ...consent, status: 'accepted', acceptedByName: 'P', acceptanceMethod: 'on_screen' }
    }).signable, false);
  });

  test('content stays inside the page and the signature is never alone', () => {
    const paragraph = 'Parágrafo sintético para conferir a quebra de página com acentuação. '.repeat(5);

    for (let count = 1; count <= 30; count += 1) {
      const pdf = renderPdf(report(Array(count).fill(paragraph)), fonts);
      const pages = pdf.getNumberOfPages();
      const scale = 72 / 25.4;

      for (let page = 1; page <= pages; page += 1) {
        const content = /** @type {any} */ (pdf.internal).pages[page].join('\n');
        // Cada palavra é posicionada sozinha; aqui interessam as linhas distintas.
        const baselines = [...new Set(content.match(/([\d.]+) Td/g).map((match) =>
          (297 - Number.parseFloat(match) / scale).toFixed(1)))]
          .map(Number)
          .filter((y) => y < 274);
        assert.ok(Math.max(...baselines) <= 265.5, count + ' parágrafos, página ' + page);
        // Cabeçalho, três linhas de texto, local e data, nome e registro.
        if (page === pages) assert.ok(baselines.length >= 7, count + ' parágrafos');
      }
    }
  });

  test('justified lines never cross the right margin', () => {
    const pdf = renderPdf(report([
      'Texto com valores R$ 180,00 e palavras extraordinariamente compridas, '
        + 'preferencialmente institucionalizadas, para forçar espaços abertos. '.repeat(6)
        + 'https://exemplo.test/' + 'endereco'.repeat(20)
    ]), fonts);
    const scale = 72 / 25.4;
    const lefts = (/** @type {any} */ (pdf.internal)).pages[1].join('\n')
      .match(/([\d.]+) [\d.]+ Td/g)
      .map((match) => Number.parseFloat(match) / scale);
    assert.ok(Math.min(...lefts) >= 27.9);
    assert.ok(Math.max(...lefts) < 182);
  });

  test('a line never holds a single word in the middle of a paragraph', () => {
    const pdf = renderPdf(consentDocument({
      professional,
      consent: {
        ...consent,
        body: '5. Encerramento. Qualquer das partes pode encerrar o atendimento, '
          + 'preferencialmente com uma sessão de fechamento.'
      }
    }), fonts);
    const rows = {};
    for (const [, y] of (/** @type {any} */ (pdf.internal)).pages[1].join('\n').matchAll(/[\d.]+ ([\d.]+) Td/g)) {
      rows[y] = (rows[y] || 0) + 1;
    }
    // Marcador e palavras da primeira linha do item.
    assert.ok(Math.max(...Object.values(rows)) >= 9);
  });

  test('contract parties move to the identification grid without losing text', () => {
    const body = 'Profissional: Paula, CRP 1\nContratante: Ana\n\n1. Serviço. Texto.';
    const model = consentDocument({ consent: { ...consent, body }, professional });
    assert.deepEqual(model.facts, [['Profissional', 'Paula, CRP 1'], ['Contratante', 'Ana']]);
    assert.equal(model.blocks[0].text, '1. Serviço. Texto.');
    assert.equal(consentDocument({ consent, professional }).blocks[0].text, consent.body);
  });
});
