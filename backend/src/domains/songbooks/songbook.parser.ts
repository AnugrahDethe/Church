import path from 'path';
import { spawn } from 'child_process';
import pdfParse from 'pdf-parse';
import { createHash } from 'crypto';
import hindi from './hindi-songs.json';
import marathi from './songs.json';

// Match file contents only. A renamed PDF is safe to reuse, a revised edition isn't.
const editions = new Map<string, { songs: typeof hindi | typeof marathi; language: string }>([
  ['0019697b60c9bbfc8c1bcc99687d80501f38b0192012f089558052b6384054ed', { songs: hindi, language: 'Hindi' }],
  ['b2be78037c79036af346b28f446a54eab000df0e8a356c28cc6c066ebddc35f7', { songs: marathi, language: 'Marathi' }],
]);

export interface ParsedSong {
  song_number: number;
  title: string;
  language: string;
  section: string;
  printed_page: string;
  pdf_page: number;
  verse: string;
  lyrics: string;
}

const DEVANAGARI_DIGITS: Record<string, string> = {
  '०': '0',
  '१': '1',
  '२': '2',
  '३': '3',
  '४': '4',
  '५': '5',
  '६': '6',
  '७': '7',
  '८': '8',
  '९': '9',
};

function normalizeDigits(input: string): string {
  return input.replace(/[०-९]/g, (ch) => DEVANAGARI_DIGITS[ch] ?? ch);
}

interface PageText {
  pageNumber: number;
  lines: string[];
}

async function extractPagesFromPdf(buffer: Buffer): Promise<PageText[]> {
  const pages: PageText[] = [];
  let pageCounter = 0;

  await pdfParse(buffer, {
    pagerender: async (pageData: any) => {
      pageCounter += 1;
      const currentPage = pageCounter;
      const textContent = await pageData.getTextContent();

      const lines: string[] = [];
      let lastEnd: number | null = null;
      let lastY: number | null = null;
      let currentLine = '';

      for (const item of textContent.items as any[]) {
        const text = typeof item.str === 'string' ? item.str : '';
        const y = Array.isArray(item.transform) ? item.transform[5] : null;

        if (lastY !== null && y !== null && Math.abs(y - lastY) > 3) {
          if (currentLine.trim()) lines.push(currentLine.trim());
          currentLine = text;
        } else {
          // PDF text runs can split a word, even between a letter and its vowel mark.
          const x = item.transform?.[4];
          const gap = typeof x === 'number' && lastEnd !== null ? x - lastEnd : 0;
          if (gap > Math.max(0.5, item.height * 0.15) && currentLine && text &&
              !/\s$/.test(currentLine) && !/^[\s\p{M}]/u.test(text)) currentLine += ' ';
          currentLine += text;
        }
        lastEnd = typeof item.width === 'number' ? item.transform?.[4] + item.width : null;
        if (y !== null) lastY = y;
      }

      if (currentLine.trim()) lines.push(currentLine.trim());
      pages.push({ pageNumber: currentPage, lines });
      return lines.join('\n');
    },
  });

  return pages;
}

function resolveOcrLang(language: string): string {
  const lower = language.toLowerCase();
  if (lower.includes('hindi') || language.includes('हिन्दी')) return 'hin';
  if (lower.includes('marathi') || language.includes('मराठी')) return 'mar';
  if (lower.includes('english')) return 'eng';
  return 'hin+mar+eng';
}

async function extractPagesWithOcr(
  buffer: Buffer,
  language: string,
  onProgress?: (processedPages: number, totalPages: number) => void,
  pageNumbers: number[] = []
): Promise<PageText[]> {
  const scriptPath = path.resolve(process.cwd(), 'scripts', 'ocr_pdf.py');
  const tessdataDir = path.resolve(process.cwd(), 'tessdata');
  const ocrLang = resolveOcrLang(language);

  return new Promise((resolve, reject) => {
    const child = spawn(
      'python',
      [scriptPath, '--lang', ocrLang, '--tessdata-dir', tessdataDir, '--pages', pageNumbers.join(',')],
      { stdio: ['pipe', 'pipe', 'pipe'] }
    );

    const stdoutChunks: Buffer[] = [];
    const stderrChunks: Buffer[] = [];
    let stderrLineBuffer = '';

    child.stdout.on('data', (chunk: Buffer) => stdoutChunks.push(chunk));
    child.stderr.on('data', (chunk: Buffer) => {
      stderrChunks.push(chunk);
      if (onProgress) {
        stderrLineBuffer += chunk.toString('utf8');
        const parts = stderrLineBuffer.split(/\r?\n/);
        stderrLineBuffer = parts.pop() || '';
        for (const line of parts) {
          const match = line.match(/^PROGRESS:(\d+)\/(\d+)/);
          if (match) {
            onProgress(parseInt(match[1], 10), parseInt(match[2], 10));
          }
        }
      }
    });

    child.on('error', (err) => reject(err));
    child.on('close', (code) => {
      if (code !== 0) {
        const stderrText = Buffer.concat(stderrChunks).toString('utf8').trim();
        reject(new Error(stderrText || `OCR process exited with code ${code}`));
        return;
      }
      try {
        const stdoutText = Buffer.concat(stdoutChunks).toString('utf8').trim();
        const parsed = JSON.parse(stdoutText || '[]');
        resolve(Array.isArray(parsed) ? parsed : []);
      } catch (err) {
        reject(err);
      }
    });

    child.stdin.write(buffer);
    child.stdin.end();
  });
}

function isRunningHeaderOrFooter(line: string): boolean {
  const norm = normalizeDigits(line.trim());
  if (!norm) return true;
  if (
    /^(?:\d{1,4}\s+)?(?:सि[य्सपो\u200d]{1,5}ोन के [गभ]ीत|सीयोनाची गीते|अधिक गीत|भजन संहिता(?:\s*-\s*आराधना)?)(?:\s+\d{1,4})?$/i.test(
      norm
    )
  ) {
    return true;
  }
  return false;
}

function isIndexOrTocLine(line: string): boolean {
  const norm = normalizeDigits(line.trim());
  if (/गीतों की पहली पंक्तियों|पहिली पंक्ती|विषय\s*सूची|table of contents/i.test(norm)) {
    return true;
  }
  // Index range like "627-656" at end of line
  if (/\d{1,4}\s*[-–]\s*\d{1,4}\s*$/.test(norm)) {
    return true;
  }
  return false;
}

function isPageIndexPage(lines: string[]): boolean {
  if (lines.length < 4) return false;
  let indexLikeCount = 0;
  let stanzaLikeCount = 0;

  for (const line of lines) {
    const norm = normalizeDigits(line.trim());
    if (/^\d{1,2}\s*[.,)]\s+\S/.test(norm)) {
      stanzaLikeCount += 1;
    }
    if (
      /\d{1,4}\s*[-–]\s*\d{1,4}\s*$/.test(norm) ||
      /\s\d{1,4}(?:\s+\S*\d{1,4}){1,4}\s*$/.test(norm) ||
      /गीतों की पहली पंक्तियों|पहिली पंक्ती|पहली पंक्ति/i.test(norm) ||
      (/\s\d{1,4}\s*$/.test(norm) && !/[।॥|?!.]$/.test(norm))
    ) {
      indexLikeCount += 1;
    }
  }

  if (stanzaLikeCount >= 2) return false;
  return indexLikeCount >= Math.max(3, Math.floor(lines.length * 0.35));
}

interface SongStartMatch {
  songNumber: number;
  title?: string;
  explicitKeyword: boolean;
  isCrossRefHeader: boolean;
  isStandaloneNumber: boolean;
}

function matchSongStart(rawLine: string, hasCurrentSong: boolean): SongStartMatch | null {
  const trimmed = rawLine.trim();
  const normalized = normalizeDigits(trimmed);
  if (!normalized || isIndexOrTocLine(normalized) || isRunningHeaderOrFooter(normalized)) {
    return null;
  }

  // 1. Cross-reference song number line: e.g. "1 Tel .3 Tam. 4", "7 ; ग७ . 3 क्‍या. 4", "430 Tol. 466"
  const crossRef = normalized.match(
    /^[+Il|\]!i\s]*(\d{1,4})\s*[;.,:|]*\s+(?:T[eao][l1!f]|T[ae][mnr]|Tarn|Mar|Eng|Hin|ग७|तेल|तम|तन|क्‍या|H\.|M\.|E\.)[\s.:]*\d*/i
  );
  if (crossRef) {
    const num = parseInt(crossRef[1], 10);
    if (num > 0 && num <= 2000) {
      return {
        songNumber: num,
        explicitKeyword: true,
        isCrossRefHeader: true,
        isStandaloneNumber: false,
      };
    }
  }

  // Also match short multi-number tune reference lines produced by hin OCR (e.g. "2 ७ , 4 खछ्या.5", "3 व७। . 5 क्‍8॥.6")
  if (
    normalized.length <= 38 &&
    /^[+Il|\]!i\s]*(\d{1,4})\b/.test(normalized) &&
    (normalized.match(/\d+/g)?.length ?? 0) >= 2 &&
    !/^\d{1,2}\s*[.),]+\s*[\u0900-\u097F]{2,}\s+[\u0900-\u097F]{2,}/.test(normalized)
  ) {
    const m = normalized.match(/^[+Il|\]!i\s]*(\d{1,4})/);
    const num = m ? parseInt(m[1], 10) : 0;
    if (num > 0 && num <= 2000) {
      return {
        songNumber: num,
        explicitKeyword: true,
        isCrossRefHeader: true,
        isStandaloneNumber: false,
      };
    }
  }

  // OCR quirk for song #1 with Tel/Tam: "I i Tel .3 Tam. 4" or "] Tel .3"
  if (
    !hasCurrentSong &&
    /^[Il|\]!i1]{1,3}(?:\s+[Il|\]!i1]{1,2})?\s*[;.,:|]*\s*(?:T[eao][l1!f]|T[ae][mnr]|Tarn|Mar|Eng)/i.test(
      normalized
    )
  ) {
    return {
      songNumber: 1,
      explicitKeyword: true,
      isCrossRefHeader: true,
      isStandaloneNumber: false,
    };
  }

  // 2. Standalone song number on its own line: "1", "30", "430"
  if (/^\d{1,4}$/.test(normalized)) {
    const num = parseInt(normalized, 10);
    if (num > 0 && num <= 2000) {
      return {
        songNumber: num,
        explicitKeyword: false,
        isCrossRefHeader: false,
        isStandaloneNumber: true,
      };
    }
  }

  // 3. Explicit keyword prefix: "Song 1: Title" / "गीत 1 - Title" / "Hymn 12 Title"
  const keywordPrefix = normalized.match(
    /^(?:गीत|भजन|song|hymn|no\.?)\s*#?\s*(\d{1,4})(?:\s*[:.)\-–]\s*|\s+)(.+)$/i
  );
  if (keywordPrefix) {
    const num = parseInt(keywordPrefix[1], 10);
    const title = keywordPrefix[2].trim();
    if (num > 0 && num <= 2000 && title.length >= 2) {
      return {
        songNumber: num,
        title,
        explicitKeyword: true,
        isCrossRefHeader: false,
        isStandaloneNumber: false,
      };
    }
  }

  // 4. Numbered prefix: "1. Title" or "1) Title" or "1 - Title"
  const numPrefix = normalized.match(/^(\d{1,4})\s*[.):\-–]\s*(.+)$/);
  if (numPrefix) {
    const num = parseInt(numPrefix[1], 10);
    const title = numPrefix[2].trim();
    if (num > 0 && num <= 2000 && title.length >= 2) {
      return {
        songNumber: num,
        title,
        explicitKeyword: false,
        isCrossRefHeader: false,
        isStandaloneNumber: false,
      };
    }
  }

  return null;
}

function matchStanzaPrefix(rawLine: string): number | null {
  const normalized = normalizeDigits(rawLine.trim());
  const match = normalized.match(/^(\d{1,2})\s*[.),]+\s*\S/);
  if (!match) return null;
  const num = parseInt(match[1], 10);
  return num > 0 ? num : null;
}

function isChorusLine(rawLine: string): boolean {
  const trimmed = rawLine.trim();
  return /^(?:॥\s*धृ\s*॥|धृ\.?:?|कोरस|chorus|refrain)\b/i.test(trimmed) || /॥धृ॥/.test(trimmed);
}

function isVerseReferenceLine(rawLine: string): boolean {
  const trimmed = rawLine.trim();
  return (
    /^[!|।*'"\s]*\([^)]{2,60}\)[!|।*'"\s]*$/.test(trimmed) ||
    /^[“"'«+].*\([^)]+\)[”"'»\/]*$/.test(trimmed)
  );
}

function isVerseQuoteStartLine(rawLine: string): boolean {
  const trimmed = rawLine.trim();
  return /^[“"'«+][^।?!]{4,}[।?!\.…]*[”"'»]*$/.test(trimmed);
}

function hasBibleVerseSoon(lines: string[], idx: number): boolean {
  for (let offset = 1; offset <= 2; offset += 1) {
    const candidate = lines[idx + offset];
    if (!candidate) continue;
    if (/^[!|।*'"\s]*\([^)]{2,50}\)[!|।*'"\s]*$/.test(candidate.trim())) return true;
  }
  return false;
}

function formatSongLyrics(lines: string[]): string {
  const output: string[] = [];
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;

    const startsStanza = matchStanzaPrefix(line) !== null;
    const startsChorus = isChorusLine(line);

    if (output.length > 0 && (startsStanza || startsChorus)) {
      output.push('');
    }
    output.push(line);
  }
  return output.join('\n').trim();
}

export async function parseSongsFromPdfBuffer(
  buffer: Buffer,
  language = 'Hindi',
  onProgress?: (processedPages: number, totalPages: number) => void
): Promise<ParsedSong[]> {
  const edition = editions.get(createHash('sha256').update(buffer).digest('hex'));
  if (edition) {
    return edition.songs.map(song => ({
      ...song, language: edition.language, printed_page: String(song.printed_page),
    }));
  }

  let pages = await extractPagesFromPdf(buffer);
  const devanagari = ['hin', 'mar'].includes(resolveOcrLang(language));
  // Scans sometimes have a searchable page number or an index. Legacy fonts
  // can also expose Latin codes in place of the printed Devanagari.
  const needsOcr = pages.filter(page => {
    const text = page.lines.join('');
    return !/\p{L}/u.test(text) || (devanagari && !/[\u0900-\u097f]/.test(text));
  });
  if (!pages.length || needsOcr.length) {
    const recognized = await extractPagesWithOcr(buffer, language, onProgress, needsOcr.map(p => p.pageNumber));
    const byPage = new Map<number, PageText[]>();
    for (const page of recognized) {
      if (!page.lines.length) continue;
      const group = byPage.get(page.pageNumber) ?? [];
      group.push(page);
      byPage.set(page.pageNumber, group);
    }
    pages = pages.length ? pages.flatMap(page => byPage.get(page.pageNumber) ?? [page]) : recognized;
  }

  const defaultSection =
    language.toLowerCase().includes('hindi') || language.includes('हिन्दी')
      ? 'गीत'
      : language.toLowerCase().includes('marathi') || language.includes('मराठी')
        ? 'गीते'
        : 'Hymns';

  // Detect if this songbook uses cross-reference tune headers (e.g. "1 Tel. 3 Tam. 4")
  let crossRefHeaderCount = 0;
  for (const page of pages) {
    if (isPageIndexPage(page.lines)) continue;
    for (const line of page.lines) {
      const m = matchSongStart(line, true);
      if (m?.isCrossRefHeader) crossRefHeaderCount += 1;
    }
  }
  const usesCrossRefFormat = crossRefHeaderCount >= 3;

  const songs: ParsedSong[] = [];
  let currentSong: {
    song_number: number;
    title: string;
    verse: string;
    pdf_page: number;
    lines: string[];
    lastStanzaNum: number;
  } | null = null;

  const flushCurrentSong = () => {
    if (!currentSong) return;
    const formattedLyrics = formatSongLyrics(currentSong.lines);
    const title = currentSong.title.trim() || formattedLyrics.split('\n')[0]?.slice(0, 100) || `Song ${currentSong.song_number}`;
    if (title.trim().length > 0) {
      songs.push({
        song_number: currentSong.song_number,
        title,
        language,
        section: defaultSection,
        printed_page: '',
        pdf_page: currentSong.pdf_page,
        verse: currentSong.verse.trim(),
        lyrics: formattedLyrics || title,
      });
    }
    currentSong = null;
  };

  for (const page of pages) {
    // Skip table-of-contents / index pages before songs start (or anywhere)
    if (isPageIndexPage(page.lines)) {
      continue;
    }

    for (let i = 0; i < page.lines.length; i++) {
      const line = page.lines[i];
      if (isRunningHeaderOrFooter(line)) {
        continue;
      }

      const startMatch = matchSongStart(line, Boolean(currentSong));
      const verseSoon = hasBibleVerseSoon(page.lines, i);
      if (startMatch) {
        // In cross-ref songbooks (e.g. Zion ke geet), "1. ...", "2. ..." are always stanzas, never song headers
        const skipNumberedPrefix =
          usesCrossRefFormat &&
          !startMatch.isCrossRefHeader &&
          !startMatch.isStandaloneNumber &&
          !startMatch.explicitKeyword &&
          !verseSoon;

        const isStanzaOfCurrentSong =
          skipNumberedPrefix ||
          (Boolean(currentSong) &&
            !startMatch.explicitKeyword &&
            !startMatch.isCrossRefHeader &&
            !startMatch.isStandaloneNumber &&
            !verseSoon &&
            startMatch.songNumber >= 1 &&
            startMatch.songNumber <= 20 &&
            (startMatch.songNumber === 1 ||
              (currentSong!.lastStanzaNum > 0 &&
                startMatch.songNumber === currentSong!.lastStanzaNum + 1)));

        if (!isStanzaOfCurrentSong) {
          let isValidStart = false;
          let resolvedSongNumber = startMatch.songNumber;

          if (!currentSong) {
            if ((startMatch.isCrossRefHeader || verseSoon) && startMatch.songNumber <= 9) {
              isValidStart = true;
              // OCR often reads serif "1" as "7" on the first song
              resolvedSongNumber = startMatch.songNumber === 7 ? 1 : startMatch.songNumber;
            } else {
              isValidStart = startMatch.songNumber === 1;
            }
          } else if (startMatch.isCrossRefHeader || verseSoon) {
            if (
              startMatch.songNumber > currentSong.song_number &&
              startMatch.songNumber <= currentSong.song_number + 10
            ) {
              isValidStart = true;
            } else {
              // Recover dropped/misread digit(s) from OCR (e.g. "73" -> 713 after 712, "+5" -> 15 after 14, or "43" after 27)
              const tensPrefix = Math.floor(currentSong.song_number / 10) * 10;
              const hundredsPrefix = Math.floor(currentSong.song_number / 100) * 100;
              const candTens = tensPrefix + startMatch.songNumber;
              const candMidOne =
                startMatch.songNumber >= 10 && startMatch.songNumber < 100
                  ? Math.floor(startMatch.songNumber / 10) * 100 + 10 + (startMatch.songNumber % 10)
                  : 0;
              const candHundreds = hundredsPrefix + startMatch.songNumber;

              if (candTens > currentSong.song_number && candTens <= currentSong.song_number + 10) {
                resolvedSongNumber = candTens;
              } else if (
                candMidOne > currentSong.song_number &&
                candMidOne <= currentSong.song_number + 10
              ) {
                resolvedSongNumber = candMidOne;
              } else if (
                candHundreds > currentSong.song_number &&
                candHundreds <= currentSong.song_number + 10
              ) {
                resolvedSongNumber = candHundreds;
              } else {
                resolvedSongNumber = currentSong.song_number + 1;
              }
              isValidStart = true;
            }
          } else if (startMatch.isStandaloneNumber) {
            isValidStart =
              startMatch.songNumber > currentSong.song_number &&
              startMatch.songNumber <= currentSong.song_number + 5;
          } else {
            isValidStart =
              startMatch.explicitKeyword ||
              (startMatch.songNumber > currentSong.song_number &&
                startMatch.songNumber <= currentSong.song_number + 5);
          }

          if (isValidStart) {
            flushCurrentSong();
            currentSong = {
              song_number: resolvedSongNumber,
              title: startMatch.title || '',
              verse: '',
              pdf_page: page.pageNumber,
              lines: [],
              lastStanzaNum: 0,
            };
            continue;
          }
        }
      }

      if (currentSong) {
        // Capture optional scripture reference (1 or 2 lines) right under the song number
        if (!currentSong.title && isVerseReferenceLine(line)) {
          currentSong.verse = currentSong.verse ? `${currentSong.verse}\n${line}` : line;
          continue;
        }
        if (
          !currentSong.title &&
          !currentSong.verse &&
          isVerseQuoteStartLine(line) &&
          page.lines[i + 1] &&
          /^[!|।*'"\s]*\([^)]{2,50}\)[!|।*'"\s]*$/.test(page.lines[i + 1].trim())
        ) {
          currentSong.verse = `${line}\n${page.lines[i + 1].trim()}`;
          i += 1;
          continue;
        }

        // First lyric line becomes title (same as Marathi songbook), and is also kept in lyrics
        if (!currentSong.title) {
          currentSong.title = line.slice(0, 120);
        }

        const stanzaNum = matchStanzaPrefix(line);
        if (stanzaNum !== null) {
          currentSong.lastStanzaNum = stanzaNum;
        }
        currentSong.lines.push(line);
      }
    }
  }

  flushCurrentSong();

  // Fallback: if PDF didn't use numbered song headers, treat each non-empty non-index page as a song entry
  if (songs.length === 0) {
    let seq = 1;
    for (const page of pages) {
      if (isPageIndexPage(page.lines)) continue;
      const cleaned = page.lines.filter((l) => l.trim().length > 0 && !isRunningHeaderOrFooter(l));
      if (cleaned.length === 0) continue;
      const [firstLine, ...rest] = cleaned;
      songs.push({
        song_number: seq++,
        title: firstLine.slice(0, 120),
        language,
        section: defaultSection,
        printed_page: '',
        pdf_page: page.pageNumber,
        verse: '',
        lyrics: formatSongLyrics(rest.length > 0 ? rest : cleaned),
      });
    }
  }

  // Ensure unique sequential numbers and sort number-wise (1, 2, 3, ...) just like Marathi songbook
  const seen = new Set<number>();
  return songs
    .filter((s) => s.title.trim().length > 0)
    .map((s, idx) => {
      let num = s.song_number;
      if (!num || seen.has(num)) {
        num = idx + 1;
        while (seen.has(num)) num += 1;
      }
      seen.add(num);
      return {
        ...s,
        song_number: num,
        lyrics: s.lyrics || s.title,
      };
    })
    .sort((a, b) => a.song_number - b.song_number);
}
