import { SimpleZip } from '../accounts/account.xlsx.generator';
import {
  FinancialSummary,
  YearlyFinancialItem,
  MonthlyTrendItem,
  LocationBreakdownItem,
  PaymentMethodBreakdownItem,
  ExpenseBreakdownItem,
} from './reports.types';

export interface ReportExportData {
  churchName: string;
  summary: FinancialSummary;
  yearly: YearlyFinancialItem[];
  monthly: MonthlyTrendItem[];
  locations: LocationBreakdownItem[];
  paymentMethods: PaymentMethodBreakdownItem[];
  expenses: ExpenseBreakdownItem[];
  rawOfferings: any[];
  rawDebits: any[];
}

function escapeXml(str: any): string {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Generate CSV representation of Financial Report
 */
export function buildFinancialReportCsv(data: ReportExportData): string {
  const lines: string[] = [];

  lines.push(`"${data.churchName.toUpperCase()} — ACCOUNTS & FINANCIAL REPORT"`);
  lines.push(`"Report Period: ${data.summary.period_label}"`);
  lines.push(`"Generated On: ${new Date().toLocaleDateString('en-US')}"`);
  lines.push('');

  // 1. Executive Summary
  lines.push('"1. EXECUTIVE FINANCIAL SUMMARY"');
  lines.push('"Metric","Value"');
  lines.push(`"Total Offering (Credit)",${data.summary.total_offering}`);
  lines.push(`"Total Debit (Expense)",${data.summary.total_debit}`);
  lines.push(`"Net Movement",${data.summary.net_movement}`);
  lines.push(`"Offering Collections Count",${data.summary.offering_count}`);
  lines.push(`"Debit Transactions Count",${data.summary.debit_count}`);
  lines.push(`"Average Offering Collection",${data.summary.avg_offering}`);
  lines.push(`"Average Debit Expense",${data.summary.avg_debit}`);
  lines.push('');

  // 2. Yearly Breakdown
  lines.push('"2. YEAR-TO-YEAR FINANCIAL COMPARISON"');
  lines.push('"Year","Total Offering","Total Debit","Net Movement","Collections","Expenses"');
  data.yearly.forEach((y) => {
    lines.push(`${y.year},${y.offering},${y.debit},${y.net_movement},${y.offering_count},${y.debit_count}`);
  });
  lines.push('');

  // 3. Monthly Breakdown
  lines.push('"3. MONTHLY FINANCIAL TREND"');
  lines.push('"Month","Offering","Debit","Net Movement"');
  data.monthly.forEach((m) => {
    lines.push(`"${m.month_label}",${m.offering},${m.debit},${m.net_movement}`);
  });
  lines.push('');

  // 4. Offering by Location
  lines.push('"4. OFFERING ANALYSIS BY LOCATION"');
  lines.push('"Location","Total Amount","Collection Count","Percentage"');
  data.locations.forEach((loc) => {
    lines.push(`"${loc.location}",${loc.total_amount},${loc.collection_count},${loc.percentage}%`);
  });
  lines.push('');

  // 5. Debit by Payment Method
  lines.push('"5. DEBIT ANALYSIS BY PAYMENT METHOD"');
  lines.push('"Payment Method","Total Amount","Transaction Count","Percentage"');
  data.paymentMethods.forEach((pm) => {
    lines.push(`"${pm.payment_method}",${pm.total_amount},${pm.transaction_count},${pm.percentage}%`);
  });
  lines.push('');

  // 6. Debit by Expense Category
  lines.push('"6. EXPENSE ANALYSIS BY CATEGORY"');
  lines.push('"Expense Description","Total Amount","Transaction Count","Percentage"');
  data.expenses.forEach((exp) => {
    lines.push(`"${exp.expense}",${exp.total_amount},${exp.transaction_count},${exp.percentage}%`);
  });

  return lines.join('\n');
}

/**
 * Generate OpenXML (.xlsx) Workbook for Financial Report
 */
export function buildFinancialReportXlsx(data: ReportExportData): Buffer {
  const zip = new SimpleZip();

  // [Content_Types].xml
  zip.addFile(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`
  );

  // _rels/.rels
  zip.addFile(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`
  );

  // xl/_rels/workbook.xml.rels
  zip.addFile(
    'xl/_rels/workbook.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`
  );

  // xl/workbook.xml
  zip.addFile(
    'xl/workbook.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="Financial Report" sheetId="1" r:id="rId1"/>
  </sheets>
</workbook>`
  );

  // xl/styles.xml
  zip.addFile(
    'xl/styles.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="3">
    <font><sz val="11"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
    <font><b/><sz val="14"/><color rgb="FF7B5CF6"/><name val="Calibri"/></font>
  </fonts>
  <fills count="3">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF1E2040"/><bgColor indexed="64"/></patternFill></fill>
  </fills>
  <borders count="1">
    <border><left/><right/><top/><bottom/></border>
  </borders>
  <cellStyleXfs count="1">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
  </cellStyleXfs>
  <cellXfs count="3">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
    <xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>
  </cellXfs>
</styleSheet>`
  );

  // Build Sheet XML Rows
  const sheetRows: string[] = [];
  let r = 1;

  // Title Header
  sheetRows.push(`<row r="${r}"><c r="A${r}" s="2" t="inlineStr"><is><t>${escapeXml(data.churchName)} — FINANCIAL ACCOUNTS REPORT</t></is></c></row>`);
  r++;
  sheetRows.push(`<row r="${r}"><c r="A${r}" t="inlineStr"><is><t>Period: ${escapeXml(data.summary.period_label)}</t></is></c></row>`);
  r++;
  sheetRows.push(`<row r="${r}"><c r="A${r}" t="inlineStr"><is><t>Generated: ${escapeXml(new Date().toLocaleDateString('en-US'))}</t></is></c></row>`);
  r += 2;

  // Executive Summary Section
  sheetRows.push(`<row r="${r}"><c r="A${r}" s="1" t="inlineStr"><is><t>EXECUTIVE FINANCIAL SUMMARY</t></is></c><c r="B${r}" s="1" t="inlineStr"><is><t>VALUE</t></is></c></row>`);
  r++;
  sheetRows.push(`<row r="${r}"><c r="A${r}" t="inlineStr"><is><t>Total Offering (Credit)</t></is></c><c r="B${r}"><v>${data.summary.total_offering}</v></c></row>`);
  r++;
  sheetRows.push(`<row r="${r}"><c r="A${r}" t="inlineStr"><is><t>Total Debit (Expense)</t></is></c><c r="B${r}"><v>${data.summary.total_debit}</v></c></row>`);
  r++;
  sheetRows.push(`<row r="${r}"><c r="A${r}" t="inlineStr"><is><t>Net Movement</t></is></c><c r="B${r}"><v>${data.summary.net_movement}</v></c></row>`);
  r++;
  sheetRows.push(`<row r="${r}"><c r="A${r}" t="inlineStr"><is><t>Offering Collections Count</t></is></c><c r="B${r}"><v>${data.summary.offering_count}</v></c></row>`);
  r++;
  sheetRows.push(`<row r="${r}"><c r="A${r}" t="inlineStr"><is><t>Debit Transactions Count</t></is></c><c r="B${r}"><v>${data.summary.debit_count}</v></c></row>`);
  r += 2;

  // Yearly Comparison Table
  sheetRows.push(`<row r="${r}"><c r="A${r}" s="1" t="inlineStr"><is><t>Year</t></is></c><c r="B${r}" s="1" t="inlineStr"><is><t>Total Offering</t></is></c><c r="C${r}" s="1" t="inlineStr"><is><t>Total Debit</t></is></c><c r="D${r}" s="1" t="inlineStr"><is><t>Net Movement</t></is></c><c r="E${r}" s="1" t="inlineStr"><is><t>Collections</t></is></c><c r="F${r}" s="1" t="inlineStr"><is><t>Expenses</t></is></c></row>`);
  r++;
  data.yearly.forEach((y) => {
    sheetRows.push(`<row r="${r}"><c r="A${r}"><v>${y.year}</v></c><c r="B${r}"><v>${y.offering}</v></c><c r="C${r}"><v>${y.debit}</v></c><c r="D${r}"><v>${y.net_movement}</v></c><c r="E${r}"><v>${y.offering_count}</v></c><c r="F${r}"><v>${y.debit_count}</v></c></row>`);
    r++;
  });
  r++;

  // Monthly Trend Table
  sheetRows.push(`<row r="${r}"><c r="A${r}" s="1" t="inlineStr"><is><t>Month</t></is></c><c r="B${r}" s="1" t="inlineStr"><is><t>Offering</t></is></c><c r="C${r}" s="1" t="inlineStr"><is><t>Debit</t></is></c><c r="D${r}" s="1" t="inlineStr"><is><t>Net Movement</t></is></c></row>`);
  r++;
  data.monthly.forEach((m) => {
    sheetRows.push(`<row r="${r}"><c r="A${r}" t="inlineStr"><is><t>${escapeXml(m.month_label)}</t></is></c><c r="B${r}"><v>${m.offering}</v></c><c r="C${r}"><v>${m.debit}</v></c><c r="D${r}"><v>${m.net_movement}</v></c></row>`);
    r++;
  });

  const sheetXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>
    ${sheetRows.join('\n    ')}
  </sheetData>
</worksheet>`;

  zip.addFile('xl/worksheets/sheet1.xml', sheetXml);

  return zip.generateBuffer();
}
