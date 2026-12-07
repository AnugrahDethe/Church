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

/**
 * Generate a Genuine Microsoft Excel .xlsx Binary Workbook
 */
export function buildGenuineXlsx(
  churchName: string,
  offerings: any[]
): Buffer {
  const zip = new SimpleZip();

  // 1. [Content_Types].xml
  zip.addFile(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/worksheets/sheet3.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`
  );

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
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet3.xml"/>
  <Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`
  );

  // 4. xl/workbook.xml
  zip.addFile(
    'xl/workbook.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="Summary" sheetId="1" r:id="rId1"/>
    <sheet name="Offering Collections" sheetId="2" r:id="rId2"/>
    <sheet name="Denominations" sheetId="3" r:id="rId3"/>
  </sheets>
</workbook>`
  );

  // 5. xl/styles.xml (Standard Excel Styles: fonts, fills, cell formats)
  zip.addFile(
    'xl/styles.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="4">
    <font><sz val="11"/><color theme="1"/><name val="Calibri"/><family val="2"/></font>
    <font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/><family val="2"/></font>
    <font><b/><sz val="16"/><color rgb="FF1E293B"/><name val="Calibri"/><family val="2"/></font>
    <font><b/><sz val="11"/><color rgb="FF991B1B"/><name val="Calibri"/><family val="2"/></font>
  </fonts>
  <fills count="4">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF366092"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFDE2E4"/></patternFill></fill>
  </fills>
  <borders count="1">
    <border><left/><right/><top/><bottom/><diagonal/></border>
  </borders>
  <cellStyleXfs count="1">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
  </cellStyleXfs>
  <cellXfs count="5">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="3" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
  </cellXfs>
</styleSheet>`
  );

  // Calculate sums
  let sum1 = 0, sum2 = 0, sum5 = 0, sum10 = 0, sum20 = 0, sum50 = 0, sum100 = 0, sum200 = 0, sum500 = 0;
  let grandTotal = 0;
  const placeMap = new Map<string, { count: number; total: number }>();

  offerings.forEach((o) => {
    sum1 += Number(o.qty_1 || 0);
    sum2 += Number(o.qty_2 || 0);
    sum5 += Number(o.qty_5 || 0);
    sum10 += Number(o.qty_10 || 0);
    sum20 += Number(o.qty_20 || 0);
    sum50 += Number(o.qty_50 || 0);
    sum100 += Number(o.qty_100 || 0);
    sum200 += Number(o.qty_200 || 0);
    sum500 += Number(o.qty_500 || 0);
    grandTotal += Number(o.total_amount || 0);

    const loc = o.location || 'Unknown';
    const existing = placeMap.get(loc) || { count: 0, total: 0 };
    existing.count += 1;
    existing.total += Number(o.total_amount || 0);
    placeMap.set(loc, existing);
  });

  // 6. xl/worksheets/sheet1.xml (Summary)
  let sheet1Rows = `
    <row r="1" ht="30" customHeight="1">
      <c r="A1" s="2" t="inlineStr"><is><t>Cash Offering Collection — Summary</t></is></c>
    </row>
    <row r="2" ht="20">
      <c r="A2" t="inlineStr"><is><t>${escapeXml(churchName)} | Generated: ${new Date().toLocaleDateString('en-US')}</t></is></c>
    </row>
    <row r="4" ht="22">
      <c r="A4" s="1" t="inlineStr"><is><t>Metric</t></is></c>
      <c r="B4" s="1" t="inlineStr"><is><t>Value</t></is></c>
    </row>
    <row r="5">
      <c r="A5" t="inlineStr"><is><t>Total Collections Recorded</t></is></c>
      <c r="B5"><v>${offerings.length}</v></c>
    </row>
    <row r="6">
      <c r="A6" t="inlineStr"><is><t>Grand Total Amount (₹)</t></is></c>
      <c r="B6"><v>${grandTotal}</v></c>
    </row>
    <row r="8" ht="22">
      <c r="A8" s="1" t="inlineStr"><is><t>Location / Place</t></is></c>
      <c r="B8" s="1" t="inlineStr"><is><t>Collections Count</t></is></c>
      <c r="C8" s="1" t="inlineStr"><is><t>Total Amount (₹)</t></is></c>
    </row>
  `;

  let rIdx = 9;
  placeMap.forEach((val, loc) => {
    sheet1Rows += `
      <row r="${rIdx}">
        <c r="A${rIdx}" t="inlineStr"><is><t>${escapeXml(loc)}</t></is></c>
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
    <col min="1" max="1" width="30" customWidth="1"/>
    <col min="2" max="2" width="20" customWidth="1"/>
    <col min="3" max="3" width="20" customWidth="1"/>
  </cols>
  <sheetData>
    ${sheet1Rows}
  </sheetData>
</worksheet>`
  );

  // 7. xl/worksheets/sheet2.xml (Offering Collections — Primary Table matching screenshot)
  const colsLetters = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L'];
  const headers = ['Date', '₹1', '₹2', '₹5', '₹10', '₹20', '₹50', '₹100', '₹200', '₹500', 'Total', 'Place'];

  let sheet2Rows = `
    <row r="1" ht="32" customHeight="1">
      <c r="A1" s="2" t="inlineStr"><is><t>Cash Offering Collection</t></is></c>
    </row>
    <row r="2" ht="24" customHeight="1">
      ${headers
        .map(
          (h, i) =>
            `<c r="${colsLetters[i]}2" s="1" t="inlineStr"><is><t>${escapeXml(h)}</t></is></c>`
        )
        .join('')}
    </row>
  `;

  let rowCounter = 3;
  offerings.forEach((o) => {
    sheet2Rows += `
      <row r="${rowCounter}" ht="20">
        <c r="A${rowCounter}" s="4" t="inlineStr"><is><t>${escapeXml(o.collection_date)}</t></is></c>
        <c r="B${rowCounter}"><v>${o.qty_1 || 0}</v></c>
        <c r="C${rowCounter}"><v>${o.qty_2 || 0}</v></c>
        <c r="D${rowCounter}"><v>${o.qty_5 || 0}</v></c>
        <c r="E${rowCounter}"><v>${o.qty_10 || 0}</v></c>
        <c r="F${rowCounter}"><v>${o.qty_20 || 0}</v></c>
        <c r="G${rowCounter}"><v>${o.qty_50 || 0}</v></c>
        <c r="H${rowCounter}"><v>${o.qty_100 || 0}</v></c>
        <c r="I${rowCounter}"><v>${o.qty_200 || 0}</v></c>
        <c r="J${rowCounter}"><v>${o.qty_500 || 0}</v></c>
        <c r="K${rowCounter}"><v>${o.total_amount || 0}</v></c>
        <c r="L${rowCounter}" s="4" t="inlineStr"><is><t>${escapeXml(o.location || '')}</t></is></c>
      </row>
    `;
    rowCounter++;
  });

  // Summary Highlight Row (Row with total sums matching screenshot)
  sheet2Rows += `
    <row r="${rowCounter}" ht="24" customHeight="1">
      <c r="A${rowCounter}" s="3" t="inlineStr"><is><t>Total</t></is></c>
      <c r="B${rowCounter}" s="3"><v>${sum1}</v></c>
      <c r="C${rowCounter}" s="3"><v>${sum2}</v></c>
      <c r="D${rowCounter}" s="3"><v>${sum5}</v></c>
      <c r="E${rowCounter}" s="3"><v>${sum10}</v></c>
      <c r="F${rowCounter}" s="3"><v>${sum20}</v></c>
      <c r="G${rowCounter}" s="3"><v>${sum50}</v></c>
      <c r="H${rowCounter}" s="3"><v>${sum100}</v></c>
      <c r="I${rowCounter}" s="3"><v>${sum200}</v></c>
      <c r="J${rowCounter}" s="3"><v>${sum500}</v></c>
      <c r="K${rowCounter}" s="3"><v>${grandTotal}</v></c>
      <c r="L${rowCounter}" s="3" t="inlineStr"><is><t>All Places</t></is></c>
    </row>
  `;

  zip.addFile(
    'xl/worksheets/sheet2.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <cols>
    <col min="1" max="1" width="16" customWidth="1"/>
    <col min="2" max="10" width="10" customWidth="1"/>
    <col min="11" max="11" width="16" customWidth="1"/>
    <col min="12" max="12" width="16" customWidth="1"/>
  </cols>
  <sheetData>
    ${sheet2Rows}
  </sheetData>
</worksheet>`
  );

  // 8. xl/worksheets/sheet3.xml (Denominations Breakdown)
  const denomItems = [
    { label: '₹1', qty: sum1, val: sum1 * 1 },
    { label: '₹2', qty: sum2, val: sum2 * 2 },
    { label: '₹5', qty: sum5, val: sum5 * 5 },
    { label: '₹10', qty: sum10, val: sum10 * 10 },
    { label: '₹20', qty: sum20, val: sum20 * 20 },
    { label: '₹50', qty: sum50, val: sum50 * 50 },
    { label: '₹100', qty: sum100, val: sum100 * 100 },
    { label: '₹200', qty: sum200, val: sum200 * 200 },
    { label: '₹500', qty: sum500, val: sum500 * 500 },
  ];

  let sheet3Rows = `
    <row r="1" ht="28" customHeight="1">
      <c r="A1" s="2" t="inlineStr"><is><t>Denomination Breakdown</t></is></c>
    </row>
    <row r="3" ht="22">
      <c r="A3" s="1" t="inlineStr"><is><t>Denomination Note/Coin</t></is></c>
      <c r="B3" s="1" t="inlineStr"><is><t>Total Quantity</t></is></c>
      <c r="C3" s="1" t="inlineStr"><is><t>Total Value (₹)</t></is></c>
    </row>
  `;

  let dIdx = 4;
  denomItems.forEach((d) => {
    sheet3Rows += `
      <row r="${dIdx}">
        <c r="A${dIdx}" t="inlineStr"><is><t>${d.label}</t></is></c>
        <c r="B${dIdx}"><v>${d.qty}</v></c>
        <c r="C${dIdx}"><v>${d.val}</v></c>
      </row>
    `;
    dIdx++;
  });

  sheet3Rows += `
    <row r="${dIdx}" ht="22">
      <c r="A${dIdx}" s="3" t="inlineStr"><is><t>Total</t></is></c>
      <c r="B${dIdx}" s="3"><v>${sum1 + sum2 + sum5 + sum10 + sum20 + sum50 + sum100 + sum200 + sum500}</v></c>
      <c r="C${dIdx}" s="3"><v>${grandTotal}</v></c>
    </row>
  `;

  zip.addFile(
    'xl/worksheets/sheet3.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <cols>
    <col min="1" max="1" width="25" customWidth="1"/>
    <col min="2" max="2" width="18" customWidth="1"/>
    <col min="3" max="3" width="22" customWidth="1"/>
  </cols>
  <sheetData>
    ${sheet3Rows}
  </sheetData>
</worksheet>`
  );

  return zip.generateBuffer();
}
