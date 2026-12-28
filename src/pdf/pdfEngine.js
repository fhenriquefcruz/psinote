import { jsPDF } from 'jspdf';
import { toPrintable } from '../domain/printableText.js';

// Padrão visual único dos documentos. Todo PDF do sistema passa por aqui.
//
// O conteúdo vira uma lista de linhas ("átomos") com altura conhecida, e só
// depois é distribuído nas páginas. É o que permite manter título junto do
// texto, evitar linhas órfãs e nunca deixar a assinatura sozinha na página.

const PAGE = { width: 210, height: 297, left: 28, right: 28, top: 24, bottom: 30 };
const CONTENT = PAGE.width - PAGE.left - PAGE.right;
const LIMIT = PAGE.height - PAGE.bottom;
const RIGHT = PAGE.width - PAGE.right;
const CONTINUATION_TOP = 36;

const COLOR = {
  ink: '#17211f',
  soft: '#4f625e',
  line: '#cbd7d3',
  accent: '#176b62'
};

const STYLE = {
  name: { font: 'serif-medium', size: 15, line: 6.4, color: COLOR.ink },
  detail: { font: 'sans', size: 8.2, line: 4.1, color: COLOR.soft },
  title: { font: 'serif-medium', size: 22, line: 8.8, color: COLOR.ink },
  heading: { font: 'serif-medium', size: 13.5, line: 6.2, color: COLOR.accent },
  body: { font: 'serif', size: 11.6, line: 5.9, color: COLOR.ink },
  label: { font: 'sans-strong', size: 7.8, line: 5.4, color: COLOR.soft },
  value: { font: 'serif', size: 11, line: 5.4, color: COLOR.ink },
  cell: { font: 'serif', size: 10.4, line: 5, color: COLOR.ink },
  code: { font: 'sans', size: 7, line: 5.4, color: COLOR.soft },
  small: { font: 'sans', size: 7.6, line: 3.8, color: COLOR.soft }
};

const FONT_FILES = ['serif', 'serif-medium', 'sans', 'sans-strong'];

const createCanvas = (fonts) => {
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', compress: true });

  for (const name of FONT_FILES) {
    if (!fonts?.[name]) throw new Error('Fonte do documento não carregada: ' + name);
    pdf.addFileToVFS(name + '.ttf', fonts[name]);
    pdf.addFont(name + '.ttf', name, 'normal');
  }

  const use = (style) => {
    pdf.setFont(style.font, 'normal');
    pdf.setFontSize(style.size);
    pdf.setTextColor(style.color);
  };

  return {
    pdf,
    write(text, x, y, style, options = undefined) {
      use(style);
      pdf.text(text, x, y, options);
    },
    wrap(text, width, style) {
      use(style);
      return /** @type {string[]} */ (pdf.splitTextToSize(text, width));
    },
    rule(x1, x2, y, color = COLOR.line, weight = 0.2) {
      pdf.setDrawColor(color);
      pdf.setLineWidth(weight);
      pdf.line(x1, y, x2, y);
    }
  };
};

// ---------- blocos ----------

const LIST_ITEM = /^(\d{1,2}[.)]|[-\u2022])\s+(.*)$/;

const textAtoms = (canvas, text, firstGap) => {
  const atoms = [];
  let gap = firstGap;

  for (const paragraph of toPrintable(text).split('\n')) {
    const content = paragraph.trim();
    if (!content) {
      gap = Math.max(gap, 3.4);
      continue;
    }

    const item = content.match(LIST_ITEM);
    const indent = item ? 7 : 0;
    const marker = item ? item[1].replace('-', '\u2022') : '';
    const lines = canvas.wrap(item ? item[2] : content, CONTENT - indent, STYLE.body);

    lines.forEach((line, index) => {
      atoms.push({
        gap: index === 0 ? gap : 0,
        height: STYLE.body.line,
        // Duas linhas juntas no início e no fim do parágrafo.
        keep: lines.length > 1 && (index === 0 || index === lines.length - 2),
        draw: (y) => {
          if (index === 0 && marker) canvas.write(marker, PAGE.left, y + 4.2, STYLE.body);
          canvas.write(line, PAGE.left + indent, y + 4.2, STYLE.body);
        }
      });
    });
    gap = item ? 1.6 : 2.6;
  }

  return atoms;
};

const headingAtoms = (canvas, text) =>
  canvas.wrap(toPrintable(text), CONTENT, STYLE.heading).map((line, index) => ({
    gap: index === 0 ? 7 : 0,
    height: STYLE.heading.line,
    keep: true,
    draw: (y) => canvas.write(line, PAGE.left, y + 4.6, STYLE.heading)
  }));

// Pares rótulo e valor entre fios finos.
const factAtoms = (canvas, facts, firstGap = 0) => {
  const rows = (facts || []).filter(([, value]) => String(value ?? '').trim());
  if (!rows.length) return [];
  const labelWidth = 40;
  /** @type {PageAtom[]} */
  const atoms = [{ gap: firstGap, height: 2.6, keep: true, draw: (y) => canvas.rule(PAGE.left, RIGHT, y) }];

  rows.forEach(([label, value, styleName], rowIndex) => {
    const style = STYLE[styleName] || STYLE.value;
    const lines = toPrintable(value)
      .split('\n')
      .flatMap((part) => canvas.wrap(part, CONTENT - labelWidth, style));
    lines.forEach((line, index) => {
      atoms.push({
        gap: index === 0 && rowIndex > 0 ? 1.4 : 0,
        height: STYLE.value.line,
        keep: index === 0,
        draw: (y) => {
          if (index === 0) canvas.write(toPrintable(label), PAGE.left, y + 3.9, STYLE.label);
          canvas.write(line, PAGE.left + labelWidth, y + 3.9, style);
        }
      });
    });
  });

  atoms.at(-1).keep = true;
  atoms.push({ gap: 2.6, height: 3, draw: (y) => canvas.rule(PAGE.left, RIGHT, y) });
  return atoms;
};

const tableAtoms = (canvas, { columns, rows }) => {
  const fixed = columns.reduce((total, column) => total + (column.width || 0), 0);
  const flexible = columns.filter((column) => !column.width).length;
  let x = PAGE.left;
  const cells = columns.map((column) => {
    const width = column.width || (CONTENT - fixed) / flexible;
    const cell = { ...column, x, width };
    x += width;
    return cell;
  });
  const place = (text, cell, y, style) =>
    cell.align === 'right'
      ? canvas.write(text, cell.x + cell.width, y, style, { align: 'right' })
      : canvas.write(text, cell.x, y, style);

  const header = {
    gap: 3,
    height: 7,
    keep: true,
    draw: (y) => {
      cells.forEach((cell) => place(toPrintable(cell.label), cell, y + 4, STYLE.label));
      canvas.rule(PAGE.left, RIGHT, y + 6.4, COLOR.soft, 0.25);
    }
  };

  return [
    header,
    ...rows.map((row) => {
      const wrapped = cells.map((cell, index) =>
        canvas.wrap(toPrintable(row[index]) || '\u2013', cell.width - (cell.align === 'right' ? 0 : 5), STYLE.cell)
      );
      const height = Math.max(...wrapped.map((lines) => lines.length)) * STYLE.cell.line + 3;
      return {
        gap: 0,
        height,
        repeat: header,
        draw: (y) => {
          wrapped.forEach((lines, index) =>
            lines.forEach((line, lineIndex) =>
              place(line, cells[index], y + 4.7 + lineIndex * STYLE.cell.line, STYLE.cell)
            )
          );
          canvas.rule(PAGE.left, RIGHT, y + height);
        }
      };
    })
  ];
};

const closingAtoms = (canvas, closing) => {
  if (!closing) return [];
  const atoms = [];

  if (closing.placeAndDate) {
    atoms.push({
      gap: 10,
      height: STYLE.body.line,
      keep: true,
      draw: (y) => canvas.write(toPrintable(closing.placeAndDate), PAGE.left, y + 4.2, STYLE.body)
    });
  }

  if (closing.signatures?.length) {
    const width = closing.signatures.length > 1 ? (CONTENT - 12) / 2 : 84;
    const columns = closing.signatures.map((signature, index) => ({
      x: PAGE.left + index * (width + 12),
      name: canvas.wrap(toPrintable(signature.name), width, STYLE.value),
      detail: canvas.wrap(toPrintable(signature.detail), width, STYLE.detail)
    }));
    const height = Math.max(
      ...columns.map(({ name, detail }) =>
        name.length * STYLE.value.line + detail.length * STYLE.detail.line)
    ) + 3;

    atoms.push({
      gap: 22,
      height,
      draw: (y) => {
        for (const { x, name, detail } of columns) {
          canvas.rule(x, x + width, y, COLOR.soft, 0.25);
          name.forEach((line, index) =>
            canvas.write(line, x, y + 5 + index * STYLE.value.line, STYLE.value));
          detail.forEach((line, index) =>
            canvas.write(
              line,
              x,
              y + 4.4 + name.length * STYLE.value.line + index * STYLE.detail.line,
              STYLE.detail
            ));
        }
      }
    });
  }

  return atoms;
};

// ---------- página ----------

const drawLetterhead = (canvas, /** @type {PrintableDocument['letterhead']} */ { name, detail, contact }) => {
  const contactLines = contact
    ? canvas.wrap(toPrintable(contact), 66, STYLE.detail).slice(0, 3)
    : [];
  const nameLines = canvas.wrap(toPrintable(name), contactLines.length ? 82 : CONTENT, STYLE.name);

  let y = PAGE.top;
  nameLines.forEach((line) => {
    canvas.write(line, PAGE.left, y, STYLE.name);
    y += STYLE.name.line;
  });
  canvas.write(toPrintable(detail), PAGE.left, y - 1, STYLE.detail);
  contactLines.forEach((line, index) =>
    canvas.write(line, RIGHT, PAGE.top + index * STYLE.detail.line, STYLE.detail, { align: 'right' }));

  const bottom = Math.max(y, PAGE.top + (contactLines.length - 1) * STYLE.detail.line) + 4;
  canvas.rule(PAGE.left, RIGHT, bottom, COLOR.accent, 0.35);
  return bottom;
};

const drawContinuation = (canvas, model) => {
  canvas.write(canvas.wrap(toPrintable(model.letterhead.name), 90, STYLE.small)[0], PAGE.left, 22, STYLE.small);
  canvas.write(toPrintable(model.title), RIGHT, 22, STYLE.small, { align: 'right' });
  canvas.rule(PAGE.left, RIGHT, 25.5);
};

const drawFooters = (canvas, model) => {
  const total = canvas.pdf.getNumberOfPages();

  for (let page = 1; page <= total; page += 1) {
    canvas.pdf.setPage(page);
    const y = PAGE.height - 15;
    canvas.write('Página ' + page + ' de ' + total, RIGHT, y, STYLE.small, { align: 'right' });

    // Resolução CFP 06/2019: rubrica da primeira à penúltima, assinatura na última.
    if (model.signable && page < total) {
      canvas.write('Rubrica', PAGE.left, y, STYLE.small);
      canvas.rule(PAGE.left + 12, PAGE.left + 48, y + 0.6, COLOR.soft, 0.2);
    } else if (model.footer) {
      canvas.write(toPrintable(model.footer), PAGE.left, y, STYLE.small);
    }
  }
};

const paginate = (canvas, atoms, startY, onNewPage) => {
  let y = startY;
  let atTop = false;

  const breakPage = (repeat) => {
    canvas.pdf.addPage();
    onNewPage();
    y = CONTINUATION_TOP;
    atTop = true;
    if (repeat) {
      repeat.draw(y);
      y += repeat.height;
    }
  };

  for (let index = 0; index < atoms.length; ) {
    let end = index;
    while (atoms[end].keep && end < atoms.length - 1) end += 1;
    const group = atoms.slice(index, end + 1);
    const height = group.reduce(
      (total, atom, position) => total + atom.height + (position || !atTop ? atom.gap : 0),
      0
    );

    if (!atTop && y + height > LIMIT) breakPage(group[0].repeat);

    for (const atom of group) {
      if (!atTop) y += atom.gap;
      if (y + atom.height > LIMIT) breakPage(atom.repeat);
      atom.draw(y);
      y += atom.height;
      atTop = false;
    }
    index = end + 1;
  }
};

/**
 * @param {PrintableDocument} model
 * @param {Record<string, string>} fonts Fontes TTF em base64.
 */
export const renderPdf = (model, fonts) => {
  const canvas = createCanvas(fonts);
  const { pdf } = canvas;

  pdf.setLanguage('pt-BR');
  pdf.setProperties({
    title: toPrintable(model.title),
    author: toPrintable(model.letterhead.name),
    subject: model.reference || '',
    creator: 'PsiNote'
  });

  let y = drawLetterhead(canvas, model.letterhead) + (model.kicker ? 22 : 17);
  if (model.kicker) {
    canvas.write(toPrintable(model.kicker), PAGE.left, y - 11, STYLE.label);
  }
  canvas.wrap(toPrintable(model.title), CONTENT, STYLE.title).forEach((line) => {
    canvas.write(line, PAGE.left, y, STYLE.title);
    y += STYLE.title.line;
  });

  const content = [
    ...factAtoms(canvas, model.facts),
    ...model.blocks.flatMap((block, index) => {
      if (block.type === 'heading') return headingAtoms(canvas, block.text);
      if (block.type === 'table') return tableAtoms(canvas, block);
      if (block.type === 'facts') return factAtoms(canvas, block.facts, 2.4);
      const afterHeading = model.blocks[index - 1]?.type === 'heading';
      return textAtoms(canvas, block.text, afterHeading ? 1.6 : 5);
    })
  ];
  const closing = closingAtoms(canvas, model.closing);

  // A assinatura leva consigo as três últimas linhas do texto.
  if (closing.length) content.slice(-3).forEach((atom) => { atom.keep = true; });

  paginate(canvas, [...content, ...closing], y - 1, () => drawContinuation(canvas, model));
  drawFooters(canvas, model);
  return pdf;
};
