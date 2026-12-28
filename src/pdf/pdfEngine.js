import { jsPDF } from 'jspdf';
import { toPrintable } from '../domain/printableText.js';

// Padrão visual único dos documentos. Todo PDF do sistema passa por aqui.
//
// O conteúdo vira uma lista de linhas ("átomos") com altura conhecida, e só
// depois é distribuído nas páginas. É o que permite manter título junto do
// texto, evitar linhas órfãs e nunca deixar a assinatura sozinha na página.

const PAGE = { width: 210, height: 297, left: 28, right: 28, top: 25, bottom: 32 };
const CONTENT = PAGE.width - PAGE.left - PAGE.right;
const LIMIT = PAGE.height - PAGE.bottom;
const RIGHT = PAGE.width - PAGE.right;
const CENTER = PAGE.width / 2;
const CONTINUATION_TOP = 36;

const COLOR = {
  ink: '#17211f',
  soft: '#4f625e',
  line: '#cbd7d3',
  accent: '#176b62'
};

// A versão compacta reduz só o ar entre linhas e blocos, nunca o corpo da letra.
const createStyle = (compact) => ({
  name: { font: 'serif-medium', size: 17, line: 7, color: COLOR.ink },
  detail: { font: 'sans', size: 8.2, line: 4.2, color: COLOR.soft },
  title: { font: 'serif-medium', size: 21, line: 8.6, color: COLOR.ink },
  heading: { font: 'serif-medium', size: 13.5, line: 6.4, color: COLOR.accent },
  body: { font: 'serif', size: 11.8, line: compact ? 5.7 : 6.2, color: COLOR.ink },
  strong: { font: 'serif-medium', size: 11.8, line: compact ? 5.7 : 6.2, color: COLOR.ink },
  label: { font: 'sans-strong', size: 7.6, line: 4.6, color: COLOR.soft },
  value: { font: 'serif', size: 11.6, line: 5.4, color: COLOR.ink },
  cell: { font: 'serif', size: 10.8, line: 5.1, color: COLOR.ink },
  code: { font: 'sans', size: 7.2, line: 5.4, color: COLOR.soft },
  small: { font: 'sans', size: 7.6, line: 3.8, color: COLOR.soft },
  space: compact
    ? { paragraph: 2.2, item: 1.3, heading: 6.4, cell: 2.1, signature: 20 }
    : { paragraph: 3, item: 1.8, heading: 8, cell: 3, signature: 24 }
});

const FONT_FILES = ['serif', 'serif-medium', 'sans', 'sans-strong'];

const createCanvas = (fonts, compact) => {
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
    style: createStyle(compact),
    write(text, x, y, style, options = undefined) {
      use(style);
      pdf.text(text, x, y, options);
    },
    measure(text, style) {
      use(style);
      return pdf.getTextWidth(text);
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
const CLAUSE_LEAD = /^(\S+(?: \S+){0,3}\.) (?=\S)/;

// Não separa em linhas diferentes o que se lê junto.
const bindPairs = (text) =>
  text.replace(/(R\$|CPF|CRP|n[ºo.]|art\.|p\.) (?=\d)/gi, '$1\u00a0').replace(/ ([\u2013\u2014]) /g, '\u00a0$1 ');

// Escolhe as quebras do parágrafo inteiro de uma vez, e não linha a linha: os
// espaços ficam parecidos entre si e a última linha não sobra com uma palavra.
const MIN_SPACE = 0.84;

const breakLines = (words, width, space) => {
  const count = words.length;
  const best = Array(count + 1).fill(Infinity);
  const next = Array(count + 1).fill(count);
  best[count] = 0;

  for (let start = count - 1; start >= 0; start -= 1) {
    let used = 0;
    for (let end = start + 1; end <= count; end += 1) {
      used += words[end - 1].width;
      const gaps = end - start - 1;
      if (gaps && used + gaps * space * MIN_SPACE > width) break;

      // Quanto cada espaço estica (positivo) ou encolhe (negativo).
      const stretch = gaps ? (width - used) / gaps / space - 1 : 8;
      let cost;
      if (end < count) cost = stretch >= 0 ? stretch ** 3 : (stretch / (1 - MIN_SPACE)) ** 2 * 0.15;
      else {
        const lonely = start > 0 && (gaps === 0 || used + gaps * space < width * 0.12);
        cost = (lonely ? 0.7 : 0) + (stretch < 0 ? 0.1 : 0);
      }
      if (cost + best[end] < best[start]) {
        best[start] = cost + best[end];
        next[start] = end;
      }
    }
  }

  const lines = [];
  for (let start = 0; start < count; start = next[start]) lines.push(words.slice(start, next[start]));
  return lines;
};

const composeParagraph = (canvas, text, width, strongLead = false) => {
  const bound = bindPairs(text);
  const lead = strongLead ? bound.match(CLAUSE_LEAD)?.[1] : '';
  const leadCount = lead ? lead.split(' ').length : 0;
  const words = bound.split(/ +/).flatMap((word, index) => {
    const style = index < leadCount ? canvas.style.strong : canvas.style.body;
    // Um endereço ou código maior que a linha é dividido.
    const parts = canvas.measure(word, style) > width ? canvas.wrap(word, width, style) : [word];
    return parts.map((part) => ({ text: part, style, width: canvas.measure(part, style) }));
  });
  const space = canvas.measure(' ', canvas.style.body);

  return breakLines(words, width, space).map((line, index, lines) => {
    const natural = line.reduce((total, word) => total + word.width, 0);
    const justified = line.length > 1 ? (width - natural) / (line.length - 1) : space;
    const last = index === lines.length - 1;
    // Na última linha o espaço só encolhe; nas outras, preenche a largura. Se
    // uma palavra longa abriria buracos, a linha fica sem justificar.
    return { words: line, gap: last || justified > space * 2.8 ? Math.min(space, justified) : justified };
  });
};

const drawLine = (canvas, { words, gap }, x, y) => {
  let cursor = x;
  words.forEach((word, index) => {
    canvas.write(index < words.length - 1 ? word.text + ' ' : word.text, cursor, y, word.style);
    cursor += word.width + gap;
  });
};

const textAtoms = (canvas, text, firstGap, strongLead) => {
  const atoms = [];
  let gap = firstGap;

  for (const paragraph of toPrintable(text).split('\n')) {
    const content = paragraph.trim();
    if (!content) {
      gap = Math.max(gap, 3.6);
      continue;
    }

    const item = content.match(LIST_ITEM);
    const indent = item ? 8 : 0;
    const marker = item ? item[1].replace('-', '\u2022') : '';
    const lines = composeParagraph(canvas, item ? item[2] : content, CONTENT - indent, strongLead && Boolean(item));

    lines.forEach((line, index) => {
      atoms.push({
        gap: index === 0 ? gap : 0,
        height: canvas.style.body.line,
        // Duas linhas juntas no início e no fim do parágrafo.
        keep: lines.length > 1 && (index === 0 || index === lines.length - 2),
        draw: (y) => {
          if (index === 0 && marker) {
            canvas.write(marker, PAGE.left, y + 4.4, strongLead ? canvas.style.strong : canvas.style.body);
          }
          drawLine(canvas, line, PAGE.left + indent, y + 4.4);
        }
      });
    });
    gap = item ? canvas.style.space.item : canvas.style.space.paragraph;
  }

  return atoms;
};

const headingAtoms = (canvas, text) =>
  canvas.wrap(toPrintable(text), CONTENT, canvas.style.heading).map((line, index) => ({
    gap: index === 0 ? canvas.style.space.heading : 0,
    height: canvas.style.heading.line,
    keep: true,
    draw: (y) => canvas.write(line, PAGE.left, y + 4.6, canvas.style.heading)
  }));

// Rótulo sobre o valor, em duas colunas; textos longos ocupam a largura toda.
const factAtoms = (canvas, facts, firstGap = 0) => {
  const columnGap = 10;
  const half = (CONTENT - columnGap) / 2;
  const items = (facts || [])
    .filter(([, value]) => String(value ?? '').trim())
    .map(([label, value, styleName]) => {
      const style = canvas.style[styleName] || canvas.style.value;
      const text = toPrintable(value);
      const lines = text.split('\n').flatMap((part) => canvas.wrap(part, CONTENT, style));
      const short = lines.length === 1 && canvas.measure(text, style) <= half;
      return { label: toPrintable(label), lines, style, short };
    });
  if (!items.length) return [];

  const rows = [];
  for (let index = 0; index < items.length; index += 1) {
    const pair = items[index].short && items[index + 1]?.short;
    rows.push(pair ? [items[index], items[index + 1]] : [items[index]]);
    if (pair) index += 1;
  }

  /** @type {PageAtom[]} */
  const atoms = [{ gap: firstGap, height: 3.6, keep: true, draw: (y) => canvas.rule(PAGE.left, RIGHT, y) }];
  rows.forEach((row, rowIndex) => {
    const height = canvas.style.label.line + Math.max(...row.map(({ lines, style }) => lines.length * style.line));
    atoms.push({
      gap: rowIndex ? 2.6 : 0,
      height,
      keep: true,
      draw: (y) => row.forEach(({ label, lines, style }, column) => {
        const x = PAGE.left + column * (half + columnGap);
        canvas.write(label, x, y + 2.8, canvas.style.label);
        lines.forEach((line, index) =>
          canvas.write(line, x, y + canvas.style.label.line + 3.8 + index * style.line, style));
      })
    });
  });
  atoms.push({ gap: 2.4, height: 1, draw: (y) => canvas.rule(PAGE.left, RIGHT, y) });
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
      cells.forEach((cell) => place(toPrintable(cell.label), cell, y + 4, canvas.style.label));
      canvas.rule(PAGE.left, RIGHT, y + 6.4, COLOR.soft, 0.25);
    }
  };

  return [
    header,
    ...rows.map((row) => {
      const wrapped = cells.map((cell, index) =>
        canvas.wrap(toPrintable(row[index]) || '\u2013', cell.width - (cell.align === 'right' ? 0 : 5), canvas.style.cell)
      );
      const height = Math.max(...wrapped.map((lines) => lines.length)) * canvas.style.cell.line + canvas.style.space.cell;
      return {
        gap: 0,
        height,
        repeat: header,
        draw: (y) => {
          wrapped.forEach((lines, index) =>
            lines.forEach((line, lineIndex) =>
              place(line, cells[index], y + 4.7 + lineIndex * canvas.style.cell.line, canvas.style.cell)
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
      gap: 11,
      height: canvas.style.body.line,
      keep: true,
      stretch: 1,
      draw: (y) =>
        canvas.write(toPrintable(closing.placeAndDate), RIGHT, y + 4.4, canvas.style.body, { align: 'right' })
    });
  }

  if (closing.signatures?.length) {
    const single = closing.signatures.length === 1;
    const width = single ? 86 : (CONTENT - 14) / 2;
    const columns = closing.signatures.map((signature, index) => ({
      x: single ? CENTER - width / 2 : PAGE.left + index * (width + 14),
      name: canvas.wrap(toPrintable(signature.name), width, canvas.style.value),
      detail: canvas.wrap(toPrintable(signature.detail), width, canvas.style.detail)
    }));
    const height = Math.max(
      ...columns.map(({ name, detail }) =>
        name.length * canvas.style.value.line + detail.length * canvas.style.detail.line)
    ) + 3;

    atoms.push({
      gap: canvas.style.space.signature,
      height,
      stretch: 1,
      draw: (y) => {
        for (const { x, name, detail } of columns) {
          const middle = x + width / 2;
          canvas.rule(x, x + width, y, COLOR.soft, 0.25);
          name.forEach((line, index) =>
            canvas.write(line, middle, y + 5.2 + index * canvas.style.value.line, canvas.style.value, { align: 'center' }));
          detail.forEach((line, index) =>
            canvas.write(
              line,
              middle,
              y + 4.6 + name.length * canvas.style.value.line + index * canvas.style.detail.line,
              canvas.style.detail,
              { align: 'center' }
            ));
        }
      }
    });
  }

  return atoms;
};

// ---------- página ----------

const drawLetterhead = (canvas, /** @type {PrintableDocument['letterhead']} */ { name, detail }) => {
  let y = PAGE.top;
  canvas.wrap(toPrintable(name), CONTENT, canvas.style.name).forEach((line) => {
    canvas.write(line, CENTER, y, canvas.style.name, { align: 'center' });
    y += canvas.style.name.line;
  });
  canvas.write(toPrintable(detail), CENTER, y - 1.2, canvas.style.detail, { align: 'center' });
  canvas.rule(CENTER - 11, CENTER + 11, y + 4, COLOR.accent, 0.45);
  return y + 4;
};

const drawContinuation = (canvas, model) => {
  canvas.write(canvas.wrap(toPrintable(model.letterhead.name), 90, canvas.style.small)[0], PAGE.left, 22, canvas.style.small);
  canvas.write(toPrintable(model.title), RIGHT, 22, canvas.style.small, { align: 'right' });
  canvas.rule(PAGE.left, RIGHT, 25.5);
};

const drawFooters = (canvas, model) => {
  const total = canvas.pdf.getNumberOfPages();
  const contact = model.letterhead.contact
    ? canvas.wrap(toPrintable(model.letterhead.contact).replace(/\n/g, '  |  '), CONTENT, canvas.style.small).slice(0, 2)
    : [];

  for (let page = 1; page <= total; page += 1) {
    canvas.pdf.setPage(page);
    const y = PAGE.height - 21;
    if (total > 1) {
      canvas.write('Página ' + page + ' de ' + total, RIGHT, y, canvas.style.small, { align: 'right' });
    }

    // Resolução CFP 06/2019: rubrica da primeira à penúltima, assinatura na última.
    if (model.signable && page < total) {
      canvas.write('Rubrica', PAGE.left, y, canvas.style.small);
      canvas.rule(PAGE.left + 12, PAGE.left + 50, y + 0.6, COLOR.soft, 0.2);
    } else if (model.footer) {
      canvas.write(toPrintable(model.footer), PAGE.left, y, canvas.style.small);
    }

    if (contact.length) {
      canvas.rule(PAGE.left, RIGHT, y + 3.6);
      contact.forEach((line, index) =>
        canvas.write(line, CENTER, y + 8.4 + index * canvas.style.small.line, canvas.style.small, { align: 'center' }));
    }
  }
};

// Um documento curto não fica amontoado no alto: a sobra da página única abre o
// topo, o início do texto e o fecho, na mesma proporção.
const balanceSinglePage = (atoms, startY) => {
  const used = atoms.reduce((total, atom) => total + atom.gap + atom.height, 0);
  const free = LIMIT - startY - used;
  const targets = atoms.filter((atom) => atom.stretch);
  if (free <= 24 || !targets.length) return 0;

  const extra = Math.min(free * 0.5, 72);
  const share = extra / (targets.length + 1);
  targets.forEach((atom) => { atom.gap += Math.min(share, 20); });
  return Math.min(share, 16);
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

const renderWith = (/** @type {PrintableDocument} */ model, fonts, compact) => {
  const canvas = createCanvas(fonts, compact);
  const { pdf } = canvas;

  pdf.setLanguage('pt-BR');
  pdf.setProperties({
    title: toPrintable(model.title),
    author: toPrintable(model.letterhead.name),
    subject: model.reference || '',
    creator: 'PsiNote'
  });

  const titleLines = canvas.wrap(toPrintable(model.title), CONTENT, canvas.style.title);
  const titleTop = drawLetterhead(canvas, model.letterhead) + 20;
  const contentTop = titleTop + titleLines.length * canvas.style.title.line + (model.kicker ? 5.5 : 0) + 2;

  const content = [
    ...factAtoms(canvas, model.facts),
    ...model.blocks.flatMap((block, index) => {
      if (block.type === 'heading') return headingAtoms(canvas, block.text);
      if (block.type === 'table') {
        const [header, ...rows] = tableAtoms(canvas, block);
        return [{ ...header, gap: model.blocks[index - 1]?.type === 'heading' ? 2 : 6 }, ...rows];
      }
      if (block.type === 'facts') return factAtoms(canvas, block.facts, 2.4);
      const afterHeading = model.blocks[index - 1]?.type === 'heading';
      return textAtoms(canvas, block.text, afterHeading ? 1.8 : 7, block.clauses);
    })
  ];
  const closing = closingAtoms(canvas, model.closing);

  // A assinatura leva consigo as três últimas linhas do texto.
  if (closing.length) content.slice(-3).forEach((atom) => { atom.keep = true; });

  const firstText = content.find((atom, index) => index > 0 && atom.gap === 7);
  if (closing.length && firstText) firstText.stretch = 1;

  const atoms = [...content, ...closing];
  const drop = balanceSinglePage(atoms, contentTop);
  titleLines.forEach((line, index) =>
    canvas.write(line, CENTER, titleTop + drop + index * canvas.style.title.line, canvas.style.title, { align: 'center' }));
  if (model.kicker) {
    canvas.write(
      toPrintable(model.kicker),
      CENTER,
      titleTop + drop + (titleLines.length - 1) * canvas.style.title.line + 6.4,
      canvas.style.detail,
      { align: 'center' }
    );
  }

  paginate(canvas, atoms, contentTop + drop, () => drawContinuation(canvas, model));
  drawFooters(canvas, model);
  return pdf;
};

/**
 * @param {PrintableDocument} model
 * @param {Record<string, string>} fonts Fontes TTF em base64.
 */
export const renderPdf = (model, fonts) => {
  const regular = renderWith(model, fonts, false);
  if (regular.getNumberOfPages() === 1) return regular;

  // Compacta só quando isso poupa uma folha quase vazia no fim.
  const compact = renderWith(model, fonts, true);
  return compact.getNumberOfPages() < regular.getNumberOfPages() ? compact : regular;
};
