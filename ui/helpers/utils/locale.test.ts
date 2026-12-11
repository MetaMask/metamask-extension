import { resolveFormattingLocale } from './locale';

describe('locale helpers', () => {
  describe('resolveFormattingLocale', () => {
    // @ts-expect-error This is missing from the Mocha type definitions
    it.each([
      {
        name: 'combines English app language with German region',
        appLanguage: 'en',
        deviceLocale: 'de-DE',
        expected: 'en-DE',
      },
      {
        name: 'uses device locale when language matches',
        appLanguage: 'de',
        deviceLocale: 'de-CH',
        expected: 'de-CH',
      },
      {
        name: 'maps underscore locale to canonical form with device region',
        appLanguage: 'zh_TW',
        deviceLocale: 'zh-TW',
        expected: 'zh-TW',
      },
      {
        name: 'preserves app script with different device region',
        appLanguage: 'zh_TW',
        deviceLocale: 'zh-CN',
        expected: 'zh-Hant-CN',
      },
      {
        name: 'returns app language when device locale has no region',
        appLanguage: 'de',
        deviceLocale: 'en',
        expected: 'de',
      },
      {
        name: 'returns app language when device locale is invalid',
        appLanguage: 'de',
        deviceLocale: 'invalid!!!',
        expected: 'de',
      },
      {
        name: 'returns en when app language is invalid',
        appLanguage: 'invalid!!!',
        deviceLocale: 'en-US',
        expected: 'en',
      },
      {
        name: 'preserves Hans script when region implies different script',
        appLanguage: 'zh_CN',
        deviceLocale: 'zh-TW',
        expected: 'zh-Hans-TW',
      },
    ])(
      '$name',
      ({
        appLanguage,
        deviceLocale,
        expected,
      }: {
        appLanguage: string;
        deviceLocale: string;
        expected: string;
      }) => {
        const result = resolveFormattingLocale({
          appLanguage,
          deviceLocale,
        });
        expect(result).toBe(expected);
      },
    );
  });
});
