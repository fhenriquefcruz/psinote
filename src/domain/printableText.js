// Faixas presentes nas quatro fontes embutidas em src/assets/fonts.
const SUPPORTED = /^[\n\u0020-\u007e\u00a0-\u00ac\u00ae-\u0131\u0134-\u0148\u014a-\u017e\u01fa-\u021b\u1e80-\u1e85\u1ea0-\u1ef9\u2010\u2013\u2014\u2018-\u201a\u201c-\u201e\u2020-\u2022\u2026\u2030\u2032\u2033\u2039\u203a\u20ac\u2116\u2122\u2212\u2248\u2260\u2264\u2265]$/u;

// Só troca variantes invisíveis ou equivalentes; nunca muda o sentido do texto.
export const normalizePrintable = (value) =>
  String(value ?? '')
    .normalize('NFC')
    .replace(/\r\n?/g, '\n')
    .replace(/\t/g, ' ')
    .replace(/[\u00ad\u200b-\u200d\u2060\ufeff]/g, '')
    .replace(/[\u2002-\u200a\u202f]/g, '\u00a0')
    .replace(/\u2011/g, '\u2010')
    .replace(/[\u25cf\u25aa\u25e6\u2023\u2043\u00b7]/g, (mark) => (mark === '\u00b7' ? mark : '\u2022'));

export const unprintableCharacters = (value) => [
  ...new Set([...normalizePrintable(value)].filter((character) => !SUPPORTED.test(character)))
];

export const toPrintable = (value) => {
  const missing = unprintableCharacters(value);
  if (missing.length) {
    throw new Error('Remova os símbolos que o PDF não imprime: ' + missing.slice(0, 8).join(' '));
  }
  return normalizePrintable(value).trim();
};
