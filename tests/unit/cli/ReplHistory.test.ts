import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { ReplHistory } from '../../../src/cli/ReplHistory.js';

describe('ReplHistory', () => {
  let testDir: string;
  let historyPath: string;

  beforeEach(() => {
    testDir = fs.mkdtempSync(path.join(os.tmpdir(), 'repl-history-test-'));
    historyPath = path.join(testDir, 'repl-history');
  });

  afterEach(() => {
    fs.rmSync(testDir, { recursive: true, force: true });
  });

  describe('load', () => {
    it('should return empty array when file does not exist', () => {
      const history = new ReplHistory(historyPath);
      const lines = history.load();
      expect(lines).toEqual([]);
    });

    it('should load lines from existing file', () => {
      fs.writeFileSync(historyPath, 'hello\nworld\nfoo\n');
      const history = new ReplHistory(historyPath);
      const lines = history.load();
      expect(lines).toEqual(['hello', 'world', 'foo']);
    });

    it('should filter out empty lines', () => {
      fs.writeFileSync(historyPath, 'hello\n\n\nworld\n');
      const history = new ReplHistory(historyPath);
      const lines = history.load();
      expect(lines).toEqual(['hello', 'world']);
    });

    it('should respect maxLines and return most recent', () => {
      fs.writeFileSync(historyPath, 'a\nb\nc\nd\ne\n');
      const history = new ReplHistory(historyPath, 3);
      const lines = history.load();
      expect(lines).toEqual(['c', 'd', 'e']);
    });
  });

  describe('append', () => {
    it('should create file and append line', () => {
      const history = new ReplHistory(historyPath);
      history.append('test command');
      const content = fs.readFileSync(historyPath, 'utf-8');
      expect(content).toBe('test command\n');
    });

    it('should append multiple lines', () => {
      const history = new ReplHistory(historyPath);
      history.append('first');
      history.append('second');
      const content = fs.readFileSync(historyPath, 'utf-8');
      expect(content).toBe('first\nsecond\n');
    });

    it('should skip empty and whitespace-only input', () => {
      const history = new ReplHistory(historyPath);
      history.append('');
      history.append('   ');
      history.append('\t\n');
      expect(fs.existsSync(historyPath)).toBe(false);
    });

    it('should trim input before saving', () => {
      const history = new ReplHistory(historyPath);
      history.append('  hello  ');
      const content = fs.readFileSync(historyPath, 'utf-8');
      expect(content).toBe('hello\n');
    });

    it('should create parent directories if needed', () => {
      const nestedPath = path.join(testDir, 'nested', 'dir', 'history');
      const history = new ReplHistory(nestedPath);
      history.append('test');
      const content = fs.readFileSync(nestedPath, 'utf-8');
      expect(content).toBe('test\n');
    });
  });

  describe('rotate', () => {
    it('should trim file to maxLines when exceeded', () => {
      fs.writeFileSync(historyPath, 'a\nb\nc\nd\ne\n');
      const history = new ReplHistory(historyPath, 3);
      history.rotate();
      const content = fs.readFileSync(historyPath, 'utf-8');
      expect(content).toBe('c\nd\ne\n');
    });

    it('should leave file unchanged when under maxLines', () => {
      fs.writeFileSync(historyPath, 'a\nb\n');
      const history = new ReplHistory(historyPath, 5);
      history.rotate();
      const content = fs.readFileSync(historyPath, 'utf-8');
      expect(content).toBe('a\nb\n');
    });

    it('should handle missing file gracefully', () => {
      const history = new ReplHistory(historyPath, 3);
      expect(() => history.rotate()).not.toThrow();
    });
  });

  describe('round-trip', () => {
    it('should persist and reload history across instances', () => {
      const h1 = new ReplHistory(historyPath);
      h1.append('command 1');
      h1.append('command 2');
      h1.append('command 3');

      const h2 = new ReplHistory(historyPath);
      const loaded = h2.load();
      expect(loaded).toEqual(['command 1', 'command 2', 'command 3']);
    });
  });
});
