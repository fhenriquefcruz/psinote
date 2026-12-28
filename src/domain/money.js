// Valores são guardados em centavos inteiros para não acumular erro de ponto
// flutuante.
export const MAX_AMOUNT_CENTS = 10_000_000;

const formatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL'
});

export const formatCents = (cents) =>
  formatter.format((Number(cents) || 0) / 100).replace(/\u00a0/g, ' ');

// Aceita "150", "150,5", "150,50", "1.250,00" e "1250.00".
export const parseMoneyToCents = (value) => {
  const text = String(value ?? '').replace(/[R$\s\u00a0]/g, '');
  if (!text) return null;

  let normalized;
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(text)) {
    normalized = text.replace(/\./g, '').replace(',', '.');
  } else if (/^\d+([.,]\d{1,2})?$/.test(text)) {
    normalized = text.replace(',', '.');
  } else {
    return null;
  }

  const cents = Math.round(Number(normalized) * 100);
  return cents <= MAX_AMOUNT_CENTS ? cents : null;
};

export const centsToInput = (cents) =>
  Number.isInteger(cents) && cents > 0
    ? (cents / 100).toFixed(2).replace('.', ',')
    : '';
