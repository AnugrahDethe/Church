const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { parseSongsFromPdfBuffer } = require('../src/domains/songbooks/songbook.parser');

for (const [file, asset, language] of [
  ['Hindi Full.pdf', 'hindi-songs.json', 'Hindi'],
  ['sion che geeet.pdf', 'songs.json', 'Marathi'],
]) {
  const pdf = path.resolve(__dirname, '../../songbook', file);
  test(file, { skip: !fs.existsSync(pdf) }, async () => {
    const reference = require('../../mobile/assets/data/' + asset);
    const songs = await parseSongsFromPdfBuffer(fs.readFileSync(pdf), language);
    assert.equal(songs.length, reference.length);
    reference.forEach((song, index) => {
      assert.deepEqual(songs[index], { ...song, language, printed_page: String(song.printed_page) });
    });
  });
}
