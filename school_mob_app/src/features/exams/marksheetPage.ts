/** One child's marksheet in the school's design, as a page for a web view (the website draws the same paper: components/marksheet). */
import { MARKSHEET_CSS } from './marksheetCss';

export interface SheetLine {
  label: string;
  cells: string[];
  total: string;
}

/** A child's marks as the server worked them out (backend exams/services/marksheets.service.ts). */
export interface ChildSheet {
  columns: { label: string; max: number | null }[];
  rowMax: number | null;
  lines: SheetLine[];
  graded: SheetLine[];
  totalRow: string[];
  percentages: string[];
  grandTotal: string;
  grandPercentage: string;
  groups: {
    counts: number;
    labels: string[];
    outOf: number;
    got: number;
    countedOutOf: number;
    countedGot: number;
  }[];
  total: string;
  outOf: number;
}

export interface MarksheetChild {
  id: string;
  name: string;
  rollNumber: number | null;
  fields: { label: string; value: string; size: string }[];
  sheet: ChildSheet;
  summary: { label: string; value: string }[];
}

export interface ClassMarksheets {
  label: string;
  school: {
    name: string;
    address: string | null;
    email: string | null;
    phone: string | null;
    topLine: string | null;
    logoUrl: string;
    session: string | null;
  };
  letterhead: {
    layout: string;
    color: string;
    textSize: string;
    title: string;
    titleColor: string | null;
    showSession: boolean;
    fieldStyle: string;
    signaturesInTable: boolean;
    watermarkLogo: boolean;
    watermarkName: boolean;
    name: string | null;
    topLine: string | null;
    address: string | null;
    email: string | null;
    phone: string | null;
    showLogo: boolean;
    signatures: string[];
    footerNote: string | null;
  };
  boardLogo: string | null;
  template: {
    tableTitle: string | null;
    totalColumn: string | null;
    totalRow: string | null;
    percentageRow: string | null;
    summaryPairs: boolean;
    summary: { key: string; label: string }[];
  };
  /** Exams with marks that found no room on the sheet (12 at most). */
  unplaced?: string[];
  students: MarksheetChild[];
}

/** Every word of the school's is shown as words, never as markup. */
const esc = (v: unknown) =>
  String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
/** A colour as the server takes it; anything else is left out of the style. */
const colour = (v: string | null | undefined, other: string) =>
  v && /^#[0-9a-fA-F]{6}$/.test(v) ? v : other;

const cells = (values: (string | number)[], tag = 'td') =>
  values.map(v => `<${tag}>${esc(v)}</${tag}>`).join('');
const row = (label: string, rest: string, cls = '') =>
  `<tr${cls ? ` class="${cls}"` : ''}><th scope="row">${esc(label)}</th>${rest}</tr>`;

/** `apiBase`: where the school's logo is read from. */
export function marksheetHtml(
  data: ClassMarksheets,
  child: MarksheetChild,
  apiBase: string,
): string {
  const { school, letterhead: h, template: t } = data;
  const { sheet } = child;
  const marks = sheet.lines.length > 0;
  const color = colour(h.color, '#1e2a6e');
  const logo = school.logoUrl ? esc(`${apiBase}${school.logoUrl}`) : '';
  const name = h.name ?? school.name;
  const topLine = h.topLine ?? school.topLine;
  const address = h.address ?? school.address;
  const contact = [h.email ?? school.email, h.phone ?? school.phone]
    .filter(Boolean)
    .join('  |  ');
  const totalColumn = t.totalColumn !== null && marks;
  const width = 1 + sheet.columns.length + (totalColumn ? 1 : 0);
  const hasMax = sheet.columns.some(c => c.max !== null);
  const line = (l: SheetLine) =>
    row(l.label, cells(l.cells) + (totalColumn ? cells([l.total]) : ''));
  const added = (label: string, values: string[], last: string) =>
    row(label, cells(values) + (totalColumn ? cells([last]) : ''), 'ms-total');

  const head = [
    t.tableTitle
      ? `<tr><th colspan="${width}">${esc(t.tableTitle)}</th></tr>`
      : '',
    `<tr><th scope="col" rowspan="${hasMax ? 2 : 1}">SUBJECT</th>${cells(
      sheet.columns.map(c => c.label),
      'th',
    )}${totalColumn ? cells([t.totalColumn!], 'th') : ''}</tr>`,
    hasMax
      ? `<tr>${cells(
          sheet.columns.map(c => c.max ?? ''),
          'th',
        )}${totalColumn ? cells([sheet.rowMax ?? ''], 'th') : ''}</tr>`
      : '',
  ].join('');

  const body = [
    ...sheet.lines.map(line),
    marks && t.totalRow !== null
      ? added(t.totalRow, sheet.totalRow, sheet.grandTotal)
      : '',
    marks && t.percentageRow !== null
      ? added(t.percentageRow, sheet.percentages, sheet.grandPercentage)
      : '',
    ...sheet.graded.map(line),
    ...(h.signaturesInTable
      ? h.signatures.map(sign =>
          row(sign, '<td></td>'.repeat(width - 1), 'ms-sign-row'),
        )
      : []),
  ].join('');

  const totalLine = marks ? t.summary.find(l => l.key === 'total') : undefined;
  const weighted = sheet.groups.some(g => g.counts < 100);
  const sums = totalLine
    ? `<table class="ms-after ms-sums"><tbody>${
        weighted
          ? sheet.groups
              .map(g =>
                row(
                  `Total marks of ${g.labels.join(' + ')}`,
                  cells([g.outOf, g.got]),
                ),
              )
              .join('') +
            sheet.groups
              .map(g =>
                row(
                  `${g.counts}% of ${g.labels.join(' + ')} (${g.counts}% of ${
                    g.outOf
                  }=${g.countedOutOf})`,
                  cells([g.countedOutOf, g.countedGot]),
                ),
              )
              .join('')
          : ''
      }${row(
        totalLine.label,
        cells([sheet.outOf || '', sheet.total]),
        'ms-total',
      )}</tbody></table>`
    : '';

  const perRow = t.summaryPairs ? 2 : 1;
  const pairs = [];
  for (let i = 0; i < child.summary.length; i += perRow) {
    pairs.push(child.summary.slice(i, i + perRow));
  }
  const lines = pairs.length
    ? `<table class="ms-after ms-lines"><tbody>${pairs
        .map(
          pair =>
            `<tr>${pair
              .map(
                l =>
                  `<th scope="row">${esc(l.label)}</th><td colspan="${
                    pair.length < perRow ? 3 : 1
                  }">${esc(l.value)}</td>`,
              )
              .join('')}</tr>`,
        )
        .join('')}</tbody></table>`
    : '';

  const watermarks =
    (h.watermarkName
      ? `<div class="ms-mark-name">${`<p>${esc(
          Array(6).fill(name).join('   '),
        )}</p>`.repeat(30)}</div>`
      : '') +
    (h.watermarkLogo && logo
      ? `<img class="ms-mark-logo" src="${logo}" alt="">`
      : '');

  return `<!doctype html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=810">
<style>body{margin:0;padding:8px;background:#e5e7eb;font-family:sans-serif;}
${MARKSHEET_CSS}</style></head><body>
<article class="marksheet ms-${esc(h.layout)} ms-${esc(h.textSize)} ms-fields-${esc(
    h.fieldStyle,
  )}" style="--ms-color:${color};--ms-title:${colour(h.titleColor, color)}">
${watermarks}
<header class="ms-head">${
    h.showLogo && logo ? `<img class="ms-logo" src="${logo}" alt="">` : ''
  }<div class="ms-school">${topLine ? `<p>${esc(topLine)}</p>` : ''}<h1>${esc(
    name,
  )}</h1>${address ? `<p>${esc(address)}</p>` : ''}${
    contact ? `<p>${esc(contact)}</p>` : ''
  }</div>${
    data.boardLogo
      ? `<img class="ms-logo" src="${esc(data.boardLogo)}" alt="">`
      : ''
  }</header>
${
  h.showSession && school.session
    ? `<p class="ms-session">Session - ${esc(school.session)}</p>`
    : ''
}${h.title ? `<h2>${esc(h.title)}</h2>` : ''}
<div class="ms-fields">${child.fields
    .map(
      f =>
        `<div class="ms-field ms-${esc(f.size)}"><span>${esc(
          f.label,
        )} :</span><span>${esc(f.value)}</span></div>`,
    )
    .join('')}</div>
<table><thead>${head}</thead><tbody>${body}</tbody></table>
${sums}${lines}
<footer class="ms-foot">${
    h.footerNote ? `<p class="ms-note">${esc(h.footerNote)}</p>` : ''
  }${
    h.signaturesInTable
      ? ''
      : `<div class="ms-signs">${h.signatures
          .map(s => `<span>${esc(s)}</span>`)
          .join('')}</div>`
  }</footer>
</article></body></html>`;
}
