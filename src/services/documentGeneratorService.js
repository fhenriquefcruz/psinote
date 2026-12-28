import {
  consentDocument,
  patientSummary,
  practiceStatistics,
  psychologicalDocument
} from '../domain/printableDocuments';
import { loadDocumentFonts } from '../pdf/fonts';

// O motor de PDF só é baixado quando um documento é gerado.
const render = async (model) => {
  const [{ renderPdf }, fonts] = await Promise.all([
    import('../pdf/pdfEngine'),
    loadDocumentFonts()
  ]);
  return renderPdf(model, fonts);
};

export const generateDocumentPDF = async ({ model, template, professional }) => {
  if (!model?.title) throw new Error('Modelo renderizado inválido.');
  const pdf = await render(psychologicalDocument({ model, template, professional }));
  return pdf.output('blob');
};

export const downloadConsentPdf = async (consent, professional) =>
  (await render(consentDocument({ consent, professional })))
    .save('termo-' + consent.templateId.replace(/_/g, '-') + '.pdf');

export const downloadPatientSummary = async (data, fileName) =>
  (await render(patientSummary(data))).save(fileName);

export const downloadPracticeStatistics = async (data, fileName) =>
  (await render(practiceStatistics(data))).save(fileName);
