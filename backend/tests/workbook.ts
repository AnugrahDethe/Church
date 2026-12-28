import { inflateRawSync } from 'node:zlib';

// The app's XLSX writers use local ZIP headers with known compressed sizes.
export function workbookPart(buffer: Buffer, path: string): string {
  let pos = 0;
  while (buffer.readUInt32LE(pos) === 0x04034b50) {
    const nameLength = buffer.readUInt16LE(pos + 26);
    const start = pos + 30 + nameLength + buffer.readUInt16LE(pos + 28);
    const end = start + buffer.readUInt32LE(pos + 18);
    if (buffer.toString('utf8', pos + 30, pos + 30 + nameLength) === path) {
      return inflateRawSync(buffer.subarray(start, end)).toString('utf8');
    }
    pos = end;
  }
  throw new Error('Missing workbook part ' + path);
}
