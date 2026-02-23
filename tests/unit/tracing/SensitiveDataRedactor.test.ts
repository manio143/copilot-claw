/**
 * Tests for SensitiveDataRedactor
 */

import { describe, it, expect } from '@jest/globals';
import { SensitiveDataRedactor } from '../../../src/tracing/application/SensitiveDataRedactor.js';

describe('SensitiveDataRedactor', () => {
  describe('redact', () => {
    it('redacts Bearer tokens', () => {
      expect(SensitiveDataRedactor.redact('Authorization: Bearer eyJhbGciOiJ...')).toBe(
        'Authorization: Bearer ***'
      );
    });

    it('redacts GitHub personal access tokens', () => {
      expect(SensitiveDataRedactor.redact('token: ghp_abc123XYZ')).toBe('token: ***');
    });

    it('redacts GitHub OAuth tokens', () => {
      expect(SensitiveDataRedactor.redact('gho_abc123XYZ')).toBe('***');
    });

    it('redacts GitHub app tokens', () => {
      expect(SensitiveDataRedactor.redact('ghs_abc123XYZ')).toBe('***');
    });

    it('redacts sk- style API keys', () => {
      expect(SensitiveDataRedactor.redact('api_key=sk-abc123def456')).toBe('api_key=***');
    });

    it('redacts password fields', () => {
      expect(SensitiveDataRedactor.redact('password: my-secret-pass')).toBe('password: ***');
      expect(SensitiveDataRedactor.redact('"password":"hunter2"')).toBe('"password":"***"');
    });

    it('redacts private key blocks', () => {
      const key = '-----BEGIN RSA PRIVATE KEY-----\nMIIEpA...\n-----END RSA PRIVATE KEY-----';
      expect(SensitiveDataRedactor.redact(key)).toBe('***PRIVATE_KEY***');
    });

    it('redacts generic private key blocks', () => {
      const key = '-----BEGIN PRIVATE KEY-----\nMIIE...\n-----END PRIVATE KEY-----';
      expect(SensitiveDataRedactor.redact(key)).toBe('***PRIVATE_KEY***');
    });

    it('does not modify non-sensitive text', () => {
      const text = 'Loading plugin from /home/user/.openclaw/skills';
      expect(SensitiveDataRedactor.redact(text)).toBe(text);
    });

    it('handles empty string', () => {
      expect(SensitiveDataRedactor.redact('')).toBe('');
    });

    it('handles multiple sensitive values in one string', () => {
      const text = 'key=ghp_abc123 and Bearer eyJxyz';
      const result = SensitiveDataRedactor.redact(text);
      expect(result).not.toContain('ghp_abc123');
      expect(result).not.toContain('eyJxyz');
    });
  });

  describe('redactObject', () => {
    it('redacts string values in flat object', () => {
      const obj = { token: 'Bearer eyJabc', name: 'test' };
      const result = SensitiveDataRedactor.redactObject(obj);
      expect(result.token).toBe('Bearer ***');
      expect(result.name).toBe('test');
    });

    it('redacts nested objects recursively', () => {
      const obj = { auth: { token: 'ghp_secret123' } };
      const result = SensitiveDataRedactor.redactObject(obj);
      expect((result.auth as Record<string, unknown>).token).toBe('***');
    });

    it('redacts strings inside arrays', () => {
      const obj = { tokens: ['ghp_aaa', 'normal', 'ghp_bbb'] };
      const result = SensitiveDataRedactor.redactObject(obj);
      expect((result.tokens as string[])[0]).toBe('***');
      expect((result.tokens as string[])[1]).toBe('normal');
      expect((result.tokens as string[])[2]).toBe('***');
    });

    it('preserves non-string values', () => {
      const obj = { count: 42, flag: true, empty: null };
      const result = SensitiveDataRedactor.redactObject(obj);
      expect(result).toEqual({ count: 42, flag: true, empty: null });
    });

    it('does not mutate original object', () => {
      const obj = { token: 'ghp_original' };
      SensitiveDataRedactor.redactObject(obj);
      expect(obj.token).toBe('ghp_original');
    });

    it('handles empty object', () => {
      expect(SensitiveDataRedactor.redactObject({})).toEqual({});
    });
  });
});
