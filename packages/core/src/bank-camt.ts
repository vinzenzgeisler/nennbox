import { SaxesParser } from 'saxes';
import {
  BANK_FILE_LIMITS,
  BankFileError,
  cleanText,
  optionalText,
  type BankStatementLine,
  type ParsedBankStatement,
} from './bank-statement-model.js';
import { decimalToCents, parseBankDate } from './bank-values.js';

const NOT_PROVIDED = /^NOTPROVIDED$/i;

interface XmlNode {
  name: string;
  attrs: Record<string, string>;
  children: XmlNode[];
  text: string;
}

const MAX_NODES = 150_000;
const MAX_DEPTH = 32;

const forbidden = () =>
  new BankFileError(
    'forbidden_xml',
    'Die Datei enthält unzulässige XML-Bestandteile (DOCTYPE, Entities oder Anweisungen).',
  );

/**
 * Strict, bounded XML to tree. DOCTYPE, processing instructions, CDATA and any
 * parser error abort the read, so no entity or external resource is ever resolved.
 */
function parseXml(source: string): XmlNode {
  const parser = new SaxesParser({ xmlns: false });
  const root: XmlNode = { name: '#root', attrs: {}, children: [], text: '' };
  const stack: XmlNode[] = [root];
  let failure: BankFileError | null = null;
  let nodes = 0;
  const fail = (error: BankFileError) => {
    failure ??= error;
  };
  parser.on('error', () =>
    fail(new BankFileError('invalid_xml', 'Die XML-Datei ist fehlerhaft.')),
  );
  parser.on('doctype', () => fail(forbidden()));
  parser.on('processinginstruction', () => fail(forbidden()));
  parser.on('opentag', (tag) => {
    if (++nodes > MAX_NODES || stack.length > MAX_DEPTH)
      return fail(
        new BankFileError('invalid_xml', 'Die XML-Datei ist zu verschachtelt.'),
      );
    const name = tag.name.includes(':') ? tag.name.split(':')[1]! : tag.name;
    const node: XmlNode = {
      name,
      attrs: Object.fromEntries(
        Object.entries(tag.attributes).map(([key, value]) => [
          key,
          String(value),
        ]),
      ),
      children: [],
      text: '',
    };
    stack[stack.length - 1]!.children.push(node);
    stack.push(node);
  });
  parser.on('closetag', () => {
    if (stack.length > 1) stack.pop();
  });
  parser.on('text', (text) => {
    const top = stack[stack.length - 1]!;
    if (top.text.length < 4000) top.text += text;
  });
  parser.on('cdata', (text) => {
    const top = stack[stack.length - 1]!;
    if (top.text.length < 4000) top.text += text;
  });
  try {
    parser.write(source).close();
  } catch {
    fail(new BankFileError('invalid_xml', 'Die XML-Datei ist fehlerhaft.'));
  }
  if (failure) throw failure;
  return root;
}

const kids = (node: XmlNode | undefined, name: string): XmlNode[] =>
  node?.children.filter((child) => child.name === name) ?? [];
const kid = (
  node: XmlNode | undefined,
  ...path: string[]
): XmlNode | undefined =>
  path.reduce<XmlNode | undefined>(
    (current, name) => kids(current, name)[0],
    node,
  );
const textOf = (node: XmlNode | undefined) => node?.text.trim() ?? '';

function amountOf(node: XmlNode | undefined): {
  cents: number;
  currency: string;
} | null {
  if (!node) return null;
  const cents = decimalToCents(textOf(node), '.');
  const currency = node.attrs['Ccy'] ?? '';
  return cents === null || !/^[A-Z]{3}$/.test(currency)
    ? null
    : { cents, currency };
}

function bookingDay(entry: XmlNode): string {
  const date = kid(entry, 'BookgDt');
  const raw = textOf(kid(date, 'Dt')) || textOf(kid(date, 'DtTm'));
  return parseBankDate(raw || textOf(kid(entry, 'ValDt', 'Dt')));
}

const alnum = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, '');

function remittanceOf(detail: XmlNode | undefined, entry: XmlNode): string {
  const info = kid(detail, 'RmtInf');
  const unstructured = kids(info, 'Ustrd').map(textOf).filter(Boolean);
  const structured = kids(info, 'Strd').flatMap((item) => [
    textOf(kid(item, 'CdtrRefInf', 'Ref')),
    textOf(kid(item, 'AddtlRmtInf')),
  ]);
  // The structured creditor reference (RF…) is what matching trusts most: keep it even when a
  // free-text purpose exists, unless that text already contains it.
  const written = alnum(unstructured.join(''));
  const references = kids(info, 'Strd')
    .map((item) => textOf(kid(item, 'CdtrRefInf', 'Ref')))
    .filter((ref) => ref && !written.includes(alnum(ref)));
  const fallback =
    textOf(kid(detail, 'AddtlTxInf')) || textOf(kid(entry, 'AddtlNtryInf'));
  return cleanText(
    [...unstructured, ...(unstructured.length ? references : structured)]
      .filter(Boolean)
      .join(' ') || fallback,
    1000,
  );
}

function lineOf(
  entry: XmlNode,
  detail: XmlNode | undefined,
  amount: { cents: number; currency: string },
  date: string,
): BankStatementLine {
  const payer = kid(detail, 'RltdPties');
  const debtor = kid(payer, 'Dbtr');
  const refs = kid(detail, 'Refs');
  return {
    bookingDate: date,
    amountCents: amount.cents,
    currency: amount.currency,
    payerName: optionalText(
      textOf(kid(debtor, 'Nm')) || textOf(kid(debtor, 'Pty', 'Nm')),
      200,
    ),
    payerIban: optionalText(
      textOf(kid(payer, 'DbtrAcct', 'Id', 'IBAN')).replace(/\s/g, ''),
      40,
    ),
    remittance: remittanceOf(detail, entry),
    creditorReference: optionalText(
      textOf(kid(detail, 'RmtInf', 'Strd', 'CdtrRefInf', 'Ref')),
      40,
    ),
    bankReference: optionalText(
      [
        textOf(kid(refs, 'EndToEndId')),
        textOf(kid(refs, 'AcctSvcrRef')),
        textOf(kid(entry, 'AcctSvcrRef')),
      ].find((value) => value && !NOT_PROVIDED.test(value)),
      80,
    ),
  };
}

/** Reads CAMT.053 (any version): credits only; debits, reversals and pending entries are skipped. */
export function parseCamt053(source: string): ParsedBankStatement {
  const document = kid(parseXml(source), 'Document');
  const statements = kids(kid(document, 'BkToCstmrStmt'), 'Stmt');
  if (!document || !kid(document, 'BkToCstmrStmt'))
    throw new BankFileError(
      'unsupported',
      'Das ist kein CAMT.053-Kontoauszug.',
    );
  const lines: BankStatementLine[] = [];
  let skipped = 0;
  for (const statement of statements) {
    for (const entry of kids(statement, 'Ntry')) {
      const status =
        textOf(kid(entry, 'Sts')) || textOf(kid(entry, 'Sts', 'Cd'));
      const credit = textOf(kid(entry, 'CdtDbtInd')) === 'CRDT';
      const reversal = textOf(kid(entry, 'RvslInd')).toLowerCase() === 'true';
      const total = amountOf(kid(entry, 'Amt'));
      if (
        !credit ||
        reversal ||
        !total ||
        total.cents <= 0 ||
        (status && status !== 'BOOK')
      ) {
        skipped++;
        continue;
      }
      const date = bookingDay(entry);
      const details = kids(kid(entry, 'NtryDtls'), 'TxDtls');
      const split = details
        .map((detail) => amountOf(kid(detail, 'AmtDtls', 'TxAmt', 'Amt')))
        .filter((value) => value !== null);
      const useDetails =
        details.length > 1 &&
        split.length === details.length &&
        split.reduce((sum, item) => sum + item.cents, 0) === total.cents;
      if (useDetails)
        details.forEach((detail, index) =>
          lines.push(lineOf(entry, detail, split[index]!, date)),
        );
      else lines.push(lineOf(entry, details[0], total, date));
      if (lines.length > BANK_FILE_LIMITS.maxLines)
        throw new BankFileError(
          'too_many_lines',
          `Die Datei hat mehr als ${BANK_FILE_LIMITS.maxLines} Gutschriften.`,
        );
    }
  }
  if (!lines.length && !skipped)
    throw new BankFileError(
      'empty',
      'Der Kontoauszug enthält keine Buchungen.',
    );
  if (!lines.length)
    throw new BankFileError(
      'no_credits',
      'Der Kontoauszug enthält keine Gutschriften.',
    );
  return { format: 'camt053', lines, skipped };
}
