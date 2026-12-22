import { ReceiptLinks } from '../debits/receipt-links';
import zlib from 'zlib';

/**
 * CRC32 calculation table
 */
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    if (c & 1) {
      c = 0xedb88320 ^ (c >>> 1);
    } else {
      c = c >>> 1;
    }
  }
  CRC_TABLE[n] = c;
}

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/**
 * In-memory ZIP archive packager using standard Deflate
 */
export class SimpleZip {
  private files: { path: string; data: Buffer }[] = [];

  addFile(filePath: string, content: string | Buffer) {
    const data = typeof content === 'string' ? Buffer.from(content, 'utf8') : content;
    this.files.push({ path: filePath.replace(/\\/g, '/'), data });
  }

  generateBuffer(): Buffer {
    const localHeaders: Buffer[] = [];
    const centralHeaders: Buffer[] = [];
    let offset = 0;

    for (const file of this.files) {
      const fileNameBuffer = Buffer.from(file.path, 'utf8');
      const uncompressedData = file.data;
      const uncompressedSize = uncompressedData.length;
      const fileCrc = crc32(uncompressedData);

      const compressedData = zlib.deflateRawSync(uncompressedData, { level: 6 });
      const compressedSize = compressedData.length;

      // Local file header (30 bytes + name length)
      const localHeader = Buffer.alloc(30 + fileNameBuffer.length);
      localHeader.writeUInt32LE(0x04034b50, 0); // Local header signature
      localHeader.writeUInt16LE(20, 4);          // Version needed (2.0)
      localHeader.writeUInt16LE(0, 6);           // General purpose bit flag
      localHeader.writeUInt16LE(8, 8);           // Compression method (Deflate)
      localHeader.writeUInt16LE(0, 10);          // Last mod time
      localHeader.writeUInt16LE(0, 12);          // Last mod date
      localHeader.writeUInt32LE(fileCrc, 14);     // CRC-32
      localHeader.writeUInt32LE(compressedSize, 18);   // Compressed size
      localHeader.writeUInt32LE(uncompressedSize, 22); // Uncompressed size
      localHeader.writeUInt16LE(fileNameBuffer.length, 26); // File name length
      localHeader.writeUInt16LE(0, 28);          // Extra field length
      fileNameBuffer.copy(localHeader, 30);

      localHeaders.push(localHeader, compressedData);

      // Central directory header (46 bytes + name length)
      const centralHeader = Buffer.alloc(46 + fileNameBuffer.length);
      centralHeader.writeUInt32LE(0x02014b50, 0); // Central directory signature
      centralHeader.writeUInt16LE(20, 4);         // Version made by
      centralHeader.writeUInt16LE(20, 6);         // Version needed
      centralHeader.writeUInt16LE(0, 8);          // Flags
      centralHeader.writeUInt16LE(8, 10);         // Compression method (Deflate)
      centralHeader.writeUInt16LE(0, 12);         // Last mod time
      centralHeader.writeUInt16LE(0, 14);         // Last mod date
      centralHeader.writeUInt32LE(fileCrc, 16);    // CRC-32
      centralHeader.writeUInt32LE(compressedSize, 20);   // Compressed size
      centralHeader.writeUInt32LE(uncompressedSize, 24); // Uncompressed size
      centralHeader.writeUInt16LE(fileNameBuffer.length, 28); // File name length
      centralHeader.writeUInt16LE(0, 30);         // Extra field length
      centralHeader.writeUInt16LE(0, 32);         // File comment length
      centralHeader.writeUInt16LE(0, 34);         // Disk number start
      centralHeader.writeUInt16LE(0, 36);         // Internal file attributes
      centralHeader.writeUInt32LE(0, 38);         // External file attributes
      centralHeader.writeUInt32LE(offset, 42);    // Relative offset of local header
      fileNameBuffer.copy(centralHeader, 46);

      centralHeaders.push(centralHeader);

      offset += localHeader.length + compressedData.length;
    }

    const centralDirectoryOffset = offset;
    const centralDirectory = Buffer.concat(centralHeaders);
    const centralDirectorySize = centralDirectory.length;

    // End of central directory record (22 bytes)
    const eocd = Buffer.alloc(22);
    eocd.writeUInt32LE(0x06054b50, 0);                 // EOCD signature
    eocd.writeUInt16LE(0, 4);                          // Number of this disk
    eocd.writeUInt16LE(0, 6);                          // Disk with central directory
    eocd.writeUInt16LE(this.files.length, 8);          // Total entries in central directory on this disk
    eocd.writeUInt16LE(this.files.length, 10);         // Total entries in central directory
    eocd.writeUInt32LE(centralDirectorySize, 12);      // Size of central directory
    eocd.writeUInt32LE(centralDirectoryOffset, 16);    // Offset of central directory
    eocd.writeUInt16LE(0, 20);                         // Comment length

    return Buffer.concat([...localHeaders, centralDirectory, eocd]);
  }
}

/**
 * Escape XML special characters
 */
function escapeXml(str: any): string {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export interface DebitExportItem {
  id: string;
  debit_reference: string;
  debit_date: string;
  expense: string;
  description?: string | null;
  paid_to?: string | null;
  payment_method: string;
  amount: number;
  receipt_url?: string | null;
}

/**
 * Generate a Genuine Microsoft Excel .xlsx Binary Workbook with receipt download links
 */
export function buildGenuineDebitXlsx(
  churchName: string,
  debits: DebitExportItem[]
): Buffer {
  const zip = new SimpleZip();

  const links = new ReceiptLinks();

  // 1. [Content_Types].xml
  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`;
  zip.addFile('[Content_Types].xml', contentTypesXml);

  // 2. _rels/.rels
  zip.addFile(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`
  );

  // 3. xl/_rels/workbook.xml.rels
  zip.addFile(
    'xl/_rels/workbook.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`
  );

  // 4. xl/workbook.xml
  zip.addFile(
    'xl/workbook.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="Summary" sheetId="1" r:id="rId1"/>
    <sheet name="Debit Expenses" sheetId="2" r:id="rId2"/>
  </sheets>
</workbook>`
  );

  // 5. xl/styles.xml
  zip.addFile(
    'xl/styles.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="6">
    <font><sz val="11"/><color theme="1"/><name val="Calibri"/><family val="2"/></font>
    <font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/><family val="2"/></font>
    <font><b/><sz val="16"/><color rgb="FF1E293B"/><name val="Calibri"/><family val="2"/></font>
    <font><b/><sz val="11"/><color rgb="FF991B1B"/><name val="Calibri"/><family val="2"/></font>
    <font><sz val="10"/><color rgb="FF64748B"/><name val="Calibri"/><family val="2"/></font>
    <font><u/><sz val="11"/><color rgb="FF0563C1"/><name val="Calibri"/></font>
  </fonts>
  <fills count="4">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF1E3A8A"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFEE2E2"/></patternFill></fill>
  </fills>
  <borders count="1">
    <border><left/><right/><top/><bottom/><diagonal/></border>
  </borders>
  <cellStyleXfs count="1">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
  </cellStyleXfs>
  <cellXfs count="7">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="3" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="4" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="5" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
  </cellXfs>
</styleSheet>`
  );

  // Aggregated sums
  let grandTotal = 0;
  const methodMap = new Map<string, { count: number; total: number }>();

  debits.forEach((d) => {
    const amt = Number(d.amount || 0);
    grandTotal += amt;
    const m = d.payment_method || 'Other';
    const existing = methodMap.get(m) || { count: 0, total: 0 };
    existing.count += 1;
    existing.total += amt;
    methodMap.set(m, existing);
  });

  // 6. xl/worksheets/sheet1.xml (Summary)
  let sheet1Rows = `
    <row r="1" ht="30" customHeight="1">
      <c r="A1" s="2" t="inlineStr"><is><t>Cash Debit / Expenses — Summary</t></is></c>
    </row>
    <row r="2" ht="20">
      <c r="A2" t="inlineStr"><is><t>${escapeXml(churchName)} | Generated: ${new Date().toLocaleDateString('en-US')}</t></is></c>
    </row>
    <row r="4" ht="22">
      <c r="A4" s="1" t="inlineStr"><is><t>Metric</t></is></c>
      <c r="B4" s="1" t="inlineStr"><is><t>Value</t></is></c>
    </row>
    <row r="5">
      <c r="A5" t="inlineStr"><is><t>Total Expense Transactions</t></is></c>
      <c r="B5"><v>${debits.length}</v></c>
    </row>
    <row r="6">
      <c r="A6" t="inlineStr"><is><t>Grand Total Expense Amount (₹)</t></is></c>
      <c r="B6"><v>${grandTotal}</v></c>
    </row>
    <row r="8" ht="22">
      <c r="A8" s="1" t="inlineStr"><is><t>Payment Method</t></is></c>
      <c r="B8" s="1" t="inlineStr"><is><t>Transaction Count</t></is></c>
      <c r="C8" s="1" t="inlineStr"><is><t>Total Amount (₹)</t></is></c>
    </row>
  `;

  let rIdx = 9;
  methodMap.forEach((val, method) => {
    sheet1Rows += `
      <row r="${rIdx}">
        <c r="A${rIdx}" t="inlineStr"><is><t>${escapeXml(method)}</t></is></c>
        <c r="B${rIdx}"><v>${val.count}</v></c>
        <c r="C${rIdx}"><v>${val.total}</v></c>
      </row>
    `;
    rIdx++;
  });

  zip.addFile(
    'xl/worksheets/sheet1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <cols>
    <col min="1" max="1" width="28" customWidth="1"/>
    <col min="2" max="2" width="20" customWidth="1"/>
    <col min="3" max="3" width="22" customWidth="1"/>
  </cols>
  <sheetData>
    ${sheet1Rows}
  </sheetData>
</worksheet>`
  );

  // 7. xl/worksheets/sheet2.xml (Debit Expenses Table with Receipts)
  const headers = [
    'Debit Reference',
    'Date',
    'Expense',
    'Description',
    'Paid To',
    'Payment Method',
    'Amount',
    'Receipt',
  ];
  const colLetters = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

  let sheet2Rows = `
    <row r="1" ht="32" customHeight="1">
      <c r="A1" s="2" t="inlineStr"><is><t>Cash Debit / Expenses Collection</t></is></c>
    </row>
    <row r="2" ht="24" customHeight="1">
      ${headers
        .map(
          (h, i) =>
            `<c r="${colLetters[i]}2" s="1" t="inlineStr"><is><t>${escapeXml(h)}</t></is></c>`
        )
        .join('')}
    </row>
  `;

  let rowCounter = 3;
  debits.forEach((d) => {
    const linked = links.add(`H${rowCounter}`, d.receipt_url);

    sheet2Rows += `
      <row r="${rowCounter}" ht="22" customHeight="1">
        <c r="A${rowCounter}" s="4" t="inlineStr"><is><t>${escapeXml(d.debit_reference)}</t></is></c>
        <c r="B${rowCounter}" s="4" t="inlineStr"><is><t>${escapeXml(d.debit_date)}</t></is></c>
        <c r="C${rowCounter}" t="inlineStr"><is><t>${escapeXml(d.expense)}</t></is></c>
        <c r="D${rowCounter}" t="inlineStr"><is><t>${escapeXml(d.description || '')}</t></is></c>
        <c r="E${rowCounter}" t="inlineStr"><is><t>${escapeXml(d.paid_to || '')}</t></is></c>
        <c r="F${rowCounter}" s="4" t="inlineStr"><is><t>${escapeXml(d.payment_method)}</t></is></c>
        <c r="G${rowCounter}"><v>${d.amount || 0}</v></c>
        <c r="H${rowCounter}" s="${linked ? 6 : 5}" t="inlineStr"><is><t>${linked ? 'Download receipt' : 'No Receipt'}</t></is></c>
      </row>
    `;
    rowCounter++;
  });

  // Summary Total Row
  sheet2Rows += `
    <row r="${rowCounter}" ht="24" customHeight="1">
      <c r="A${rowCounter}" s="3" t="inlineStr"><is><t>Total</t></is></c>
      <c r="B${rowCounter}" s="3"/>
      <c r="C${rowCounter}" s="3"/>
      <c r="D${rowCounter}" s="3"/>
      <c r="E${rowCounter}" s="3"/>
      <c r="F${rowCounter}" s="3"/>
      <c r="G${rowCounter}" s="3"><v>${grandTotal}</v></c>
      <c r="H${rowCounter}" s="3" t="inlineStr"><is><t>${links.count} receipts</t></is></c>
    </row>
  `;


  zip.addFile(
    'xl/worksheets/sheet2.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <cols>
    <col min="1" max="1" width="18" customWidth="1"/>
    <col min="2" max="2" width="14" customWidth="1"/>
    <col min="3" max="3" width="24" customWidth="1"/>
    <col min="4" max="4" width="28" customWidth="1"/>
    <col min="5" max="5" width="20" customWidth="1"/>
    <col min="6" max="6" width="18" customWidth="1"/>
    <col min="7" max="7" width="16" customWidth="1"/>
    <col min="8" max="8" width="24" customWidth="1"/>
  </cols>
  <sheetData>
    ${sheet2Rows}
  </sheetData>
  ${links.xml()}
</worksheet>`
  );

  if (links.count) zip.addFile('xl/worksheets/_rels/sheet2.xml.rels', links.relationships());
  return zip.generateBuffer();
}
