import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { invalid } from './inputs';
import { TransactionDto } from './investment.dto';
import type { TransactionInput } from '@tradepilot/shared-types';

const header = 'date,type,asset,currency,platform,amount,units,fx,funding,reference';

export function readTransactionCsv(csv: string): TransactionInput[] {
  const lines = csv.replace(/^\uFEFF/, '').trimEnd().split(/\r?\n/);
  if (lines.shift() !== header || !lines.length || lines.length > 200) {
    return invalid('Use the exported CSV template with 1 to 200 data rows.');
  }
  return lines.map((line, index) => {
    const columns = line.split(',');
    if (columns.length !== 10) return invalid(`CSV row ${index + 2} must contain 10 columns.`);
    const [date, type, asset, currency, platform, amount, units, fx, funding, reference] = columns;
    const row = plainToInstance(TransactionDto, { date, type, asset: asset || null, currency, platform, amount,
      units: units || null, fx: fx || null, funding, reference: reference || undefined });
    if (validateSync(row).length) return invalid(`Invalid transaction at CSV row ${index + 2}.`);
    return row;
  });
}

export function writeTransactionCsv(rows: TransactionInput[]): string {
  const lines = rows.map(row => [row.date, row.type, row.asset, row.currency, row.platform,
    row.amount, row.units, row.fx, row.funding, row.reference].join(','));
  return [header, ...lines, ''].join('\r\n');
}
