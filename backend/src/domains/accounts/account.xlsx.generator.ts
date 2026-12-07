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

export interface CombinedOfferingItem {
  id: string;
  collection_reference: string;
  collection_date: string;
  location: string;
  total_amount: number;
  qty_1?: number;
  qty_2?: number;
  qty_5?: number;
  qty_10?: number;
  qty_20?: number;
  qty_50?: number;
  qty_100?: number;
  qty_200?: number;
  qty_500?: number;
  collector_name?: string | null;
  denominations?: Record<string, number>;
  notes_count?: number;
  created_at: string;
}

export interface CombinedDebitItem {
  id: string;
  debit_reference: string;
  debit_date: string;
  expense: string;
  description?: string | null;
  paid_to?: string | null;
  payment_method: string;
  amount: number;
  has_receipt?: boolean;
  receipt_buffer?: Buffer | null;
  receipt_extension?: string | null;
  created_at: string;
}

/**
 * Format date as MM/DD/YYYY to match user's Excel style
 */
function formatDisplayDate(dateStr: string): string {
  if (!dateStr) return '';
  try {
    const [y, m, d] = dateStr.split('-');
    if (y && m && d) {
      return `${m}/${d}/${y}`;
    }
    const dt = new Date(dateStr);
    const mm = String(dt.getMonth() + 1).padStart(2, '0');
    const dd = String(dt.getDate()).padStart(2, '0');
    const yyyy = dt.getFullYear();
    return `${mm}/${dd}/${yyyy}`;
  } catch {
    return dateStr;
  }
}

/**
 * Generate Side-by-Side Genuine Excel .xlsx Binary Workbook with Embedded Receipt Images
 * Left Side: Date, ₹1, ₹2, ₹5, ₹10, ₹20, ₹50, ₹100, ₹200, ₹500, Total, Place (Credit)
 * Right Side: Debit Reference, Date, Expense, Description, Paid To, Payment Method, Amount, Receipt (Debit)
 */
export function buildCombinedAccountsXlsx(
  churchName: string,
  offerings: CombinedOfferingItem[],
  debits: CombinedDebitItem[]
): Buffer {
  const zip = new SimpleZip();
  const images: { id: number; rId: string; filename: string; buffer: Buffer; rowIdx: number }[] = [];
  let imageCounter = 1;

  // 1. [Content_Types].xml
  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Default Extension="png" ContentType="image/png"/>
  <Default Extension="jpeg" ContentType="image/jpeg"/>
  <Default Extension="jpg" ContentType="image/jpeg"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  <Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>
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
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`
  );

  // 4. xl/workbook.xml
  zip.addFile(
    'xl/workbook.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="Credit &amp; Debit Statement" sheetId="1" r:id="rId1"/>
  </sheets>
</workbook>`
  );

  // 5. xl/styles.xml
  zip.addFile(
    'xl/styles.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="9">
    <font><sz val="11"/><color theme="1"/><name val="Calibri"/><family val="2"/></font>
    <font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/><family val="2"/></font>
    <font><b/><sz val="11"/><color rgb="FF000000"/><name val="Calibri"/><family val="2"/></font>
    <font><b/><sz val="12"/><color rgb="FF065F46"/><name val="Calibri"/><family val="2"/></font>
    <font><b/><sz val="12"/><color rgb="FF991B1B"/><name val="Calibri"/><family val="2"/></font>
    <font><b/><sz val="13"/><color rgb="FF0F172A"/><name val="Calibri"/><family val="2"/></font>
    <font><sz val="10"/><color rgb="FF64748B"/><name val="Calibri"/><family val="2"/></font>
    <font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/><family val="2"/></font>
    <font><sz val="10"/><color rgb="FF94A3B8"/><name val="Calibri"/><family val="2"/></font>
  </fonts>
  <fills count="8">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF059669"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFDC2626"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF1E3A8A"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFD1FAE5"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFEE2E2"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF1F5F9"/></patternFill></fill>
  </fills>
  <borders count="1">
    <border><left/><right/><top/><bottom/><diagonal/></border>
  </borders>
  <cellStyleXfs count="1">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
  </cellStyleXfs>
  <cellXfs count="10">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="1" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="1" fillId="4" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="3" fillId="5" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="4" fillId="6" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="5" fillId="7" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="8" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
  </cellXfs>
</styleSheet>`
  );

  // Totals calculations
  let sum1 = 0, sum2 = 0, sum5 = 0, sum10 = 0, sum20 = 0, sum50 = 0, sum100 = 0, sum200 = 0, sum500 = 0;
  let totalCredit = 0;
  let totalDebit = 0;

  offerings.forEach((o) => {
    const d = o.denominations || {};
    const q1 = Number(o.qty_1 ?? d.qty_1 ?? 0);
    const q2 = Number(o.qty_2 ?? d.qty_2 ?? 0);
    const q5 = Number(o.qty_5 ?? d.qty_5 ?? 0);
    const q10 = Number(o.qty_10 ?? d.qty_10 ?? 0);
    const q20 = Number(o.qty_20 ?? d.qty_20 ?? 0);
    const q50 = Number(o.qty_50 ?? d.qty_50 ?? 0);
    const q100 = Number(o.qty_100 ?? d.qty_100 ?? 0);
    const q200 = Number(o.qty_200 ?? d.qty_200 ?? 0);
    const q500 = Number(o.qty_500 ?? d.qty_500 ?? 0);

    sum1 += q1;
    sum2 += q2;
    sum5 += q5;
    sum10 += q10;
    sum20 += q20;
    sum50 += q50;
    sum100 += q100;
    sum200 += q200;
    sum500 += q500;
    totalCredit += Number(o.total_amount || 0);
  });

  debits.forEach((d) => {
    totalDebit += Number(d.amount || 0);
  });

  const netBalance = totalCredit - totalDebit;
  const maxRows = Math.max(offerings.length, debits.length);

  let sheetRows = '';

  // Row 1: Header Titles
  sheetRows += `<row r="1" ht="24" customHeight="1">
    <c r="A1" s="1" t="inlineStr"><is><t>Date</t></is></c>
    <c r="B1" s="1" t="inlineStr"><is><t>₹1</t></is></c>
    <c r="C1" s="1" t="inlineStr"><is><t>₹2</t></is></c>
    <c r="D1" s="1" t="inlineStr"><is><t>₹5</t></is></c>
    <c r="E1" s="1" t="inlineStr"><is><t>₹10</t></is></c>
    <c r="F1" s="1" t="inlineStr"><is><t>₹20</t></is></c>
    <c r="G1" s="1" t="inlineStr"><is><t>₹50</t></is></c>
    <c r="H1" s="1" t="inlineStr"><is><t>₹100</t></is></c>
    <c r="I1" s="1" t="inlineStr"><is><t>₹200</t></is></c>
    <c r="J1" s="1" t="inlineStr"><is><t>₹500</t></is></c>
    <c r="K1" s="1" t="inlineStr"><is><t>Total</t></is></c>
    <c r="L1" s="1" t="inlineStr"><is><t>Place</t></is></c>
    <c r="M1" s="3" t="inlineStr"><is><t>|</t></is></c>
    <c r="N1" s="2" t="inlineStr"><is><t>Debit Reference</t></is></c>
    <c r="O1" s="2" t="inlineStr"><is><t>Date</t></is></c>
    <c r="P1" s="2" t="inlineStr"><is><t>Expense</t></is></c>
    <c r="Q1" s="2" t="inlineStr"><is><t>Description</t></is></c>
    <c r="R1" s="2" t="inlineStr"><is><t>Paid To</t></is></c>
    <c r="S1" s="2" t="inlineStr"><is><t>Payment Method</t></is></c>
    <c r="T1" s="2" t="inlineStr"><is><t>Amount</t></is></c>
    <c r="U1" s="2" t="inlineStr"><is><t>Receipt</t></is></c>
  </row>`;

  // Rows 2 onwards: Data
  for (let i = 0; i < maxRows; i++) {
    const rowNum = 2 + i;
    const off = offerings[i];
    const deb = debits[i];

    const hasReceiptImage = Boolean(deb?.receipt_buffer && deb.receipt_buffer.length > 0);
    const rowHeight = hasReceiptImage ? 160 : 22;

    if (hasReceiptImage && deb?.receipt_buffer) {
      const ext = (deb.receipt_extension || 'png').toLowerCase();
      const filename = `image${imageCounter}.${ext === 'jpg' ? 'jpeg' : ext}`;
      const rId = `rId${imageCounter}`;
      images.push({
        id: imageCounter,
        rId,
        filename,
        buffer: deb.receipt_buffer,
        rowIdx: rowNum - 1, // 0-indexed row for drawing anchor
      });
      imageCounter++;
    }

    sheetRows += `<row r="${rowNum}" ht="${rowHeight}" customHeight="1">`;

    // Credit columns (A to L)
    if (off) {
      const d = off.denominations || {};
      const q1 = off.qty_1 ?? d.qty_1 ?? 0;
      const q2 = off.qty_2 ?? d.qty_2 ?? 0;
      const q5 = off.qty_5 ?? d.qty_5 ?? 0;
      const q10 = off.qty_10 ?? d.qty_10 ?? 0;
      const q20 = off.qty_20 ?? d.qty_20 ?? 0;
      const q50 = off.qty_50 ?? d.qty_50 ?? 0;
      const q100 = off.qty_100 ?? d.qty_100 ?? 0;
      const q200 = off.qty_200 ?? d.qty_200 ?? 0;
      const q500 = off.qty_500 ?? d.qty_500 ?? 0;
      const isDonation = off.collection_reference?.startsWith('DON');
      const placeText = (off.location || '') + (isDonation ? ' (Donation)' : ' (Offering)');

      sheetRows += `
        <c r="A${rowNum}" s="4" t="inlineStr"><is><t>${escapeXml(formatDisplayDate(off.collection_date))}</t></is></c>
        <c r="B${rowNum}" s="4" t="n"><v>${q1}</v></c>
        <c r="C${rowNum}" s="4" t="n"><v>${q2}</v></c>
        <c r="D${rowNum}" s="4" t="n"><v>${q5}</v></c>
        <c r="E${rowNum}" s="4" t="n"><v>${q10}</v></c>
        <c r="F${rowNum}" s="4" t="n"><v>${q20}</v></c>
        <c r="G${rowNum}" s="4" t="n"><v>${q50}</v></c>
        <c r="H${rowNum}" s="4" t="n"><v>${q100}</v></c>
        <c r="I${rowNum}" s="4" t="n"><v>${q200}</v></c>
        <c r="J${rowNum}" s="4" t="n"><v>${q500}</v></c>
        <c r="K${rowNum}" s="5" t="n"><v>${off.total_amount}</v></c>
        <c r="L${rowNum}" s="4" t="inlineStr"><is><t>${escapeXml(placeText)}</t></is></c>
      `;
    } else {
      sheetRows += `
        <c r="A${rowNum}" s="4" t="inlineStr"><is><t></t></is></c>
        <c r="B${rowNum}" s="4" t="inlineStr"><is><t></t></is></c>
        <c r="C${rowNum}" s="4" t="inlineStr"><is><t></t></is></c>
        <c r="D${rowNum}" s="4" t="inlineStr"><is><t></t></is></c>
        <c r="E${rowNum}" s="4" t="inlineStr"><is><t></t></is></c>
        <c r="F${rowNum}" s="4" t="inlineStr"><is><t></t></is></c>
        <c r="G${rowNum}" s="4" t="inlineStr"><is><t></t></is></c>
        <c r="H${rowNum}" s="4" t="inlineStr"><is><t></t></is></c>
        <c r="I${rowNum}" s="4" t="inlineStr"><is><t></t></is></c>
        <c r="J${rowNum}" s="4" t="inlineStr"><is><t></t></is></c>
        <c r="K${rowNum}" s="4" t="inlineStr"><is><t></t></is></c>
        <c r="L${rowNum}" s="4" t="inlineStr"><is><t></t></is></c>
      `;
    }

    // Divider column (M)
    sheetRows += `<c r="M${rowNum}" s="3" t="inlineStr"><is><t>|</t></is></c>`;

    // Debit columns (N to U)
    if (deb) {
      const receiptStatusText = hasReceiptImage ? '' : (deb.has_receipt ? 'Attached' : 'No Receipt');
      sheetRows += `
        <c r="N${rowNum}" s="4" t="inlineStr"><is><t>${escapeXml(deb.debit_reference)}</t></is></c>
        <c r="O${rowNum}" s="4" t="inlineStr"><is><t>${escapeXml(formatDisplayDate(deb.debit_date))}</t></is></c>
        <c r="P${rowNum}" s="4" t="inlineStr"><is><t>${escapeXml(deb.expense)}</t></is></c>
        <c r="Q${rowNum}" s="4" t="inlineStr"><is><t>${escapeXml(deb.description || '')}</t></is></c>
        <c r="R${rowNum}" s="4" t="inlineStr"><is><t>${escapeXml(deb.paid_to || '')}</t></is></c>
        <c r="S${rowNum}" s="4" t="inlineStr"><is><t>${escapeXml(deb.payment_method)}</t></is></c>
        <c r="T${rowNum}" s="5" t="n"><v>${deb.amount}</v></c>
        <c r="U${rowNum}" s="${hasReceiptImage ? 4 : 9}" t="inlineStr"><is><t>${receiptStatusText}</t></is></c>
      `;
    } else {
      sheetRows += `
        <c r="N${rowNum}" s="4" t="inlineStr"><is><t></t></is></c>
        <c r="O${rowNum}" s="4" t="inlineStr"><is><t></t></is></c>
        <c r="P${rowNum}" s="4" t="inlineStr"><is><t></t></is></c>
        <c r="Q${rowNum}" s="4" t="inlineStr"><is><t></t></is></c>
        <c r="R${rowNum}" s="4" t="inlineStr"><is><t></t></is></c>
        <c r="S${rowNum}" s="4" t="inlineStr"><is><t></t></is></c>
        <c r="T${rowNum}" s="4" t="inlineStr"><is><t></t></is></c>
        <c r="U${rowNum}" s="4" t="inlineStr"><is><t></t></is></c>
      `;
    }

    sheetRows += `</row>`;
  }

  // Row TOTAL:
  const totalRowNum = 2 + maxRows;
  sheetRows += `<row r="${totalRowNum}" ht="24" customHeight="1">
    <c r="A${totalRowNum}" s="6" t="inlineStr"><is><t>TOTAL</t></is></c>
    <c r="B${totalRowNum}" s="6" t="n"><v>${sum1}</v></c>
    <c r="C${totalRowNum}" s="6" t="n"><v>${sum2}</v></c>
    <c r="D${totalRowNum}" s="6" t="n"><v>${sum5}</v></c>
    <c r="E${totalRowNum}" s="6" t="n"><v>${sum10}</v></c>
    <c r="F${totalRowNum}" s="6" t="n"><v>${sum20}</v></c>
    <c r="G${totalRowNum}" s="6" t="n"><v>${sum50}</v></c>
    <c r="H${totalRowNum}" s="6" t="n"><v>${sum100}</v></c>
    <c r="I${totalRowNum}" s="6" t="n"><v>${sum200}</v></c>
    <c r="J${totalRowNum}" s="6" t="n"><v>${sum500}</v></c>
    <c r="K${totalRowNum}" s="6" t="n"><v>${totalCredit}</v></c>
    <c r="L${totalRowNum}" s="6" t="inlineStr"><is><t>All Places</t></is></c>
    <c r="M${totalRowNum}" s="3" t="inlineStr"><is><t>|</t></is></c>
    <c r="N${totalRowNum}" s="7" t="inlineStr"><is><t>TOTAL</t></is></c>
    <c r="O${totalRowNum}" s="7" t="inlineStr"><is><t></t></is></c>
    <c r="P${totalRowNum}" s="7" t="inlineStr"><is><t></t></is></c>
    <c r="Q${totalRowNum}" s="7" t="inlineStr"><is><t></t></is></c>
    <c r="R${totalRowNum}" s="7" t="inlineStr"><is><t></t></is></c>
    <c r="S${totalRowNum}" s="7" t="inlineStr"><is><t></t></is></c>
    <c r="T${totalRowNum}" s="7" t="n"><v>${totalDebit}</v></c>
    <c r="U${totalRowNum}" s="7" t="inlineStr"><is><t>${images.length > 0 ? `${images.length} Photos` : ''}</t></is></c>
  </row>`;

  // Summary Row: Net Balance
  const netRowNum = totalRowNum + 2;
  sheetRows += `<row r="${netRowNum}" ht="26" customHeight="1">
    <c r="A${netRowNum}" s="8" t="inlineStr"><is><t>CHURCH CASH STATEMENT — TOTAL CREDIT: ₹${totalCredit.toLocaleString('en-IN')} | TOTAL DEBIT: ₹${totalDebit.toLocaleString('en-IN')} | NET BALANCE: ₹${netBalance.toLocaleString('en-IN')} ${netBalance >= 0 ? '(SURPLUS)' : '(DEFICIT)'}</t></is></c>
    <c r="B${netRowNum}" s="8"/>
    <c r="C${netRowNum}" s="8"/>
    <c r="D${netRowNum}" s="8"/>
    <c r="E${netRowNum}" s="8"/>
    <c r="F${netRowNum}" s="8"/>
    <c r="G${netRowNum}" s="8"/>
    <c r="H${netRowNum}" s="8"/>
    <c r="I${netRowNum}" s="8"/>
    <c r="J${netRowNum}" s="8"/>
    <c r="K${netRowNum}" s="8"/>
    <c r="L${netRowNum}" s="8"/>
    <c r="M${netRowNum}" s="8"/>
    <c r="N${netRowNum}" s="8"/>
    <c r="O${netRowNum}" s="8"/>
    <c r="P${netRowNum}" s="8"/>
    <c r="Q${netRowNum}" s="8"/>
    <c r="R${netRowNum}" s="8"/>
    <c r="S${netRowNum}" s="8"/>
    <c r="T${netRowNum}" s="8"/>
    <c r="U${netRowNum}" s="8"/>
  </row>`;

  const drawingXmlRef = images.length > 0 ? `<drawing r:id="rId1"/>` : '';

  const sheet1Xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <cols>
    <col min="1" max="1" width="13" customWidth="1"/>
    <col min="2" max="10" width="8" customWidth="1"/>
    <col min="11" max="11" width="14" customWidth="1"/>
    <col min="12" max="12" width="16" customWidth="1"/>
    <col min="13" max="13" width="3" customWidth="1"/>
    <col min="14" max="14" width="18" customWidth="1"/>
    <col min="15" max="15" width="13" customWidth="1"/>
    <col min="16" max="16" width="16" customWidth="1"/>
    <col min="19" max="19" width="15" customWidth="1"/>
    <col min="20" max="20" width="14" customWidth="1"/>
    <col min="21" max="21" width="38" customWidth="1"/>
  </cols>
  <sheetData>
    ${sheetRows}
  </sheetData>
  <mergeCells count="1">
    <mergeCell ref="A${netRowNum}:U${netRowNum}"/>
  </mergeCells>
  ${drawingXmlRef}
</worksheet>`;
  zip.addFile('xl/worksheets/sheet1.xml', sheet1Xml);

  // 6. Drawings & Images (if any receipts exist)
  if (images.length > 0) {
    // sheet1 rels linking to drawing1.xml
    zip.addFile(
      'xl/worksheets/_rels/sheet1.xml.rels',
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing1.xml"/>
</Relationships>`
    );

    // drawing1.xml.rels linking each image
    let drawingRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">`;
    images.forEach((img) => {
      drawingRelsXml += `
  <Relationship Id="${img.rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/${img.filename}"/>`;
    });
    drawingRelsXml += `\n</Relationships>`;
    zip.addFile('xl/drawings/_rels/drawing1.xml.rels', drawingRelsXml);

    // drawing1.xml positioning pictures in Column U (column index 20)
    let drawingXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">`;

    images.forEach((img) => {
      drawingXml += `
  <xdr:twoCellAnchor editAs="oneCell">
    <xdr:from>
      <xdr:col>20</xdr:col>
      <xdr:colOff>18000</xdr:colOff>
      <xdr:row>${img.rowIdx}</xdr:row>
      <xdr:rowOff>18000</xdr:rowOff>
    </xdr:from>
    <xdr:to>
      <xdr:col>21</xdr:col>
      <xdr:colOff>-18000</xdr:colOff>
      <xdr:row>${img.rowIdx + 1}</xdr:row>
      <xdr:rowOff>-18000</xdr:rowOff>
    </xdr:to>
    <xdr:pic>
      <xdr:nvPicPr>
        <xdr:cNvPr id="${img.id}" name="Receipt_${img.id}"/>
        <xdr:cNvPicPr>
          <a:picLocks noChangeAspect="1"/>
        </xdr:cNvPicPr>
      </xdr:nvPicPr>
      <xdr:blipFill>
        <a:blip xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:embed="${img.rId}"/>
        <a:stretch><a:fillRect/></a:stretch>
      </xdr:blipFill>
      <xdr:spPr>
        <a:xfrm><a:off x="0" y="0"/><a:ext cx="1200000" cy="800000"/></a:xfrm>
        <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
      </xdr:spPr>
    </xdr:pic>
    <xdr:clientData/>
  </xdr:twoCellAnchor>`;

      // Add image binary to zip in xl/media/
      zip.addFile(`xl/media/${img.filename}`, img.buffer);
    });

    drawingXml += `\n</xdr:wsDr>`;
    zip.addFile('xl/drawings/drawing1.xml', drawingXml);
  }

  return zip.generateBuffer();
}

/**
 * Generate CSV format with the exact side-by-side columns
 */
export function buildCombinedAccountsCsv(
  offerings: CombinedOfferingItem[],
  debits: CombinedDebitItem[]
): string {
  let sum1 = 0, sum2 = 0, sum5 = 0, sum10 = 0, sum20 = 0, sum50 = 0, sum100 = 0, sum200 = 0, sum500 = 0;
  let totalCredit = 0;
  let totalDebit = 0;

  offerings.forEach((o) => {
    const d = o.denominations || {};
    const q1 = Number(o.qty_1 ?? d.qty_1 ?? 0);
    const q2 = Number(o.qty_2 ?? d.qty_2 ?? 0);
    const q5 = Number(o.qty_5 ?? d.qty_5 ?? 0);
    const q10 = Number(o.qty_10 ?? d.qty_10 ?? 0);
    const q20 = Number(o.qty_20 ?? d.qty_20 ?? 0);
    const q50 = Number(o.qty_50 ?? d.qty_50 ?? 0);
    const q100 = Number(o.qty_100 ?? d.qty_100 ?? 0);
    const q200 = Number(o.qty_200 ?? d.qty_200 ?? 0);
    const q500 = Number(o.qty_500 ?? d.qty_500 ?? 0);

    sum1 += q1;
    sum2 += q2;
    sum5 += q5;
    sum10 += q10;
    sum20 += q20;
    sum50 += q50;
    sum100 += q100;
    sum200 += q200;
    sum500 += q500;
    totalCredit += Number(o.total_amount || 0);
  });

  debits.forEach((d) => {
    totalDebit += Number(d.amount || 0);
  });

  const maxRows = Math.max(offerings.length, debits.length);

  const lines: string[] = [];

  // Header line
  lines.push('Date,₹1,₹2,₹5,₹10,₹20,₹50,₹100,₹200,₹500,Total,Place,,Debit Reference,Date,Expense,Description,Paid To,Payment Method,Amount,Receipt Available');

  for (let i = 0; i < maxRows; i++) {
    const off = offerings[i];
    const deb = debits[i];

    const d = off?.denominations || {};
    const leftPart = off
      ? [
          `"${formatDisplayDate(off.collection_date)}"`,
          off.qty_1 ?? d.qty_1 ?? 0,
          off.qty_2 ?? d.qty_2 ?? 0,
          off.qty_5 ?? d.qty_5 ?? 0,
          off.qty_10 ?? d.qty_10 ?? 0,
          off.qty_20 ?? d.qty_20 ?? 0,
          off.qty_50 ?? d.qty_50 ?? 0,
          off.qty_100 ?? d.qty_100 ?? 0,
          off.qty_200 ?? d.qty_200 ?? 0,
          off.qty_500 ?? d.qty_500 ?? 0,
          off.total_amount,
          `"${(off.location || '') + (off.collection_reference?.startsWith('DON') ? ' (Donation)' : ' (Offering)')}"`,
        ].join(',')
      : ',,,,,,,,,,,';

    const rightPart = deb
      ? [
          `"${deb.debit_reference}"`,
          `"${formatDisplayDate(deb.debit_date)}"`,
          `"${deb.expense || ''}"`,
          `"${deb.description || ''}"`,
          `"${deb.paid_to || ''}"`,
          `"${deb.payment_method || ''}"`,
          deb.amount,
          `"${deb.receipt_buffer || deb.has_receipt ? 'Yes' : 'No'}"`,
        ].join(',')
      : ',,,,,,,';

    lines.push(`${leftPart},,${rightPart}`);
  }

  // TOTAL Row
  lines.push(
    `TOTAL,${sum1},${sum2},${sum5},${sum10},${sum20},${sum50},${sum100},${sum200},${sum500},${totalCredit},All Places,,TOTAL,,,,,,${totalDebit},`
  );

  return lines.join('\n');
}
