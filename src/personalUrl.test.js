import { describe, expect, it } from 'vitest';
import { personalUrl } from './personalUrl.js';

describe('personal site links', () => {
  it('retains a public HTTPS path', () => expect(personalUrl('https://personal.example.com/app/')).toBe('https://personal.example.com/app/'));
  it.each(['javascript:alert(1)', 'http://personal.example.com', 'https://localhost/', 'https://127.0.0.1/', 'https://user:secret@personal.example.com/', 'https://personal.example.com/?recovery=secret', 'not a url'])('rejects unsafe or unusable links: %s', (value) => expect(personalUrl(value)).toBe(''));
});
