import { describe, expect, it } from 'vitest';

import { safeFileName } from '@/lib/downloadFile';

describe('safeFileName', () => {
  it('keeps a plain file name', () => {
    expect(safeFileName('notes.txt')).toBe('notes.txt');
    expect(safeFileName('backup-2027_01.json')).toBe('backup-2027_01.json');
  });

  it('strips directory traversal and path separators', () => {
    expect(safeFileName('../../etc/passwd')).toBe('passwd');
    expect(safeFileName('/data/local/tmp/evil')).toBe('evil');
    expect(safeFileName('a\\b\\c.md')).toBe('c.md');
  });

  it('replaces unsafe characters instead of trusting the input', () => {
    expect(safeFileName('my file;rm -rf.txt')).toBe('my_file_rm_-rf.txt');
  });

  it('rejects empty and dot-only names', () => {
    expect(() => safeFileName('')).toThrow(/valid file name/);
    expect(() => safeFileName('..')).toThrow(/valid file name/);
    expect(() => safeFileName('/')).toThrow(/valid file name/);
  });
});
