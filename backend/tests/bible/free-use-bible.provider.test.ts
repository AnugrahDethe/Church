import { freeUseBibleProvider } from '../../src/domains/bible/providers/free-use-bible.provider';
import { env } from '../../src/config/env';

// Mock the global fetch
global.fetch = jest.fn();

describe('FreeUseBibleProvider', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    env.FREE_USE_BIBLE_BASE_URL = 'https://bible.helloao.org/api';
  });

  it('listBibles() successfully normalizes and returns Bible versions', async () => {
    const mockResponse = {
      translations: [
        {
          id: 'AAB',
          name: 'Accessible Ancients Bible',
          englishName: 'Accessible Ancients Bible',
          language: 'eng',
          languageName: 'English',
          licenseUrl: 'https://example.com/license',
          shortName: 'AAB',
          textDirection: 'ltr'
        }
      ]
    };

    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: true,
      json: async () => mockResponse,
    });

    const bibles = await freeUseBibleProvider.listBibles();

    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(global.fetch).toHaveBeenCalledWith(
      'https://bible.helloao.org/api/available_translations.json',
      expect.objectContaining({ headers: { 'Accept': 'application/json' } })
    );

    expect(bibles).toHaveLength(1);
    expect(bibles[0].id).toBe('AAB');
    expect(bibles[0].name).toBe('Accessible Ancients Bible');
    expect(bibles[0].language.id).toBe('eng');
    expect(bibles[0].copyright).toBe('License: https://example.com/license');
  });

  it('handles 404 Not Found gracefully', async () => {
    (global.fetch as jest.Mock).mockResolvedValueOnce({
      ok: false,
      status: 404,
    });

    await expect(freeUseBibleProvider.getChapter('AAB', 'GEN.1')).rejects.toThrow('Bible content not found');
  });
});
