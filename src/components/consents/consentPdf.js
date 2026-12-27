import { jsPDF } from 'jspdf';
import { ACCEPTANCE_METHODS, CONSENT_STATUS } from '../../domain/consents';
import { formatDatePtBr, parseDateValue } from '../../utils/date';

const MARGIN = 20;
const WIDTH = 210 - MARGIN * 2;
const BOTTOM = 280;

/** @param {ConsentRecord} consent */
export const downloadConsentPdf = (consent) => {
  const pdf = new jsPDF('p', 'mm', 'a4');
  let y = MARGIN;

  const write = (text, size = 11) => {
    pdf.setFontSize(size);
    const lineHeight = size * 0.5;
    for (const line of pdf.splitTextToSize(text, WIDTH)) {
      if (y > BOTTOM) {
        pdf.addPage();
        y = MARGIN;
      }
      pdf.text(line, MARGIN, y);
      y += lineHeight;
    }
  };

  pdf.setFont('helvetica', 'normal');
  write(consent.body);
  y += 10;

  if (['accepted', 'revoked'].includes(consent.status)) {
    write(
      'Aceite: ' + consent.acceptedByName
        + (consent.acceptedByRole === 'guardian' ? ' (responsável legal)' : '')
        + ', em ' + formatDatePtBr(consent.acceptedOn)
        + '. Forma: ' + ACCEPTANCE_METHODS[consent.acceptanceMethod] + '.',
      10
    );
    write(
      'Registrado no sistema em '
        + (parseDateValue(consent.acceptedAt)?.toLocaleString('pt-BR') || '') + '.',
      10
    );
  } else {
    y += 12;
    write('Data: ____/____/________', 11);
    y += 12;
    write('______________________________________      ______________________________________', 9);
    write('Paciente ou responsável legal                                      Profissional', 9);
  }

  if (consent.closeReason) {
    write('Situação: ' + CONSENT_STATUS[consent.status].label + '. Motivo: ' + consent.closeReason, 10);
  }

  y += 4;
  write('Código do texto (SHA-256): ' + consent.bodyHash, 7);
  pdf.save('termo-' + consent.templateId.replace(/_/g, '-') + '.pdf');
};
