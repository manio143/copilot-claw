/**
 * AppConfig Tests
 * Tests for configuration schema and validation
 */

import { parseConfig, defaultConfig, AppConfigSchema } from '../../../src/core/config/AppConfig.js';

describe('AppConfig', () => {
  describe('parseConfig', () => {
    it('should load agent config with defaults', () => {
      const config = parseConfig({});

      expect(config.agent).toBeDefined();
      expect(config.agent.model.defaultModel).toBe('gpt-5');
      expect(config.agent.model.temperature).toBe(0.7);
      expect(config.agent.model.maxTokens).toBe(4096);
      expect(config.agent.model.availableModels).toEqual([
        'gpt-5',
        'claude-sonnet-4.5',
        'claude-opus-4',
      ]);
    });

    it('should load custom model config', () => {
      const config = parseConfig({
        agent: {
          model: {
            defaultModel: 'claude-sonnet-4.5',
          },
        },
      });

      expect(config.agent.model.defaultModel).toBe('claude-sonnet-4.5');
      // Should still have other defaults
      expect(config.agent.model.temperature).toBe(0.7);
    });

    it('should load custom temperature', () => {
      const config = parseConfig({
        agent: {
          model: {
            temperature: 0.3,
          },
        },
      });

      expect(config.agent.model.temperature).toBe(0.3);
    });

    it('should load custom maxTokens', () => {
      const config = parseConfig({
        agent: {
          model: {
            maxTokens: 2000,
          },
        },
      });

      expect(config.agent.model.maxTokens).toBe(2000);
    });

    it('should load availableModels array', () => {
      const config = parseConfig({
        agent: {
          model: {
            availableModels: ['gpt-5', 'claude-opus-4'],
          },
        },
      });

      expect(config.agent.model.availableModels).toEqual(['gpt-5', 'claude-opus-4']);
    });

    it('should validate temperature range', () => {
      expect(() => {
        parseConfig({
          agent: {
            model: {
              temperature: 1.5,
            },
          },
        });
      }).toThrow();

      expect(() => {
        parseConfig({
          agent: {
            model: {
              temperature: -0.1,
            },
          },
        });
      }).toThrow();
    });

    it('should validate maxTokens positive', () => {
      expect(() => {
        parseConfig({
          agent: {
            model: {
              maxTokens: -100,
            },
          },
        });
      }).toThrow();

      expect(() => {
        parseConfig({
          agent: {
            model: {
              maxTokens: 0,
            },
          },
        });
      }).toThrow();
    });

    it('should load systemPromptPath', () => {
      const config = parseConfig({
        agent: {
          systemPromptPath: '/path/to/prompt.txt',
        },
      });

      expect(config.agent.systemPromptPath).toBe('/path/to/prompt.txt');
    });

    it('should handle missing systemPromptPath', () => {
      const config = parseConfig({});

      expect(config.agent.systemPromptPath).toBeUndefined();
    });

    it('should load logging config', () => {
      const config = parseConfig({
        logging: {
          level: 'debug',
        },
      });

      expect(config.logging.level).toBe('debug');
    });

    it('should validate logging level', () => {
      expect(() => {
        parseConfig({
          logging: {
            level: 'invalid',
          },
        });
      }).toThrow();
    });

    it('should load tracing config', () => {
      const config = parseConfig({
        tracing: {
          enabled: false,
          serviceName: 'my-service',
        },
      });

      expect(config.tracing.enabled).toBe(false);
      expect(config.tracing.serviceName).toBe('my-service');
    });

    it('should load plugins config', () => {
      const config = parseConfig({
        plugins: {
          searchPaths: ['/path/to/plugins'],
          autoDiscover: false,
        },
      });

      expect(config.plugins.searchPaths).toEqual(['/path/to/plugins']);
      expect(config.plugins.autoDiscover).toBe(false);
    });
  });

  describe('defaultConfig', () => {
    it('should return default configuration', () => {
      const config = defaultConfig();

      expect(config.logging.level).toBe('info');
      expect(config.agent.model.defaultModel).toBe('gpt-5');
      expect(config.agent.model.temperature).toBe(0.7);
      expect(config.agent.model.maxTokens).toBe(4096);
      expect(config.tracing.enabled).toBe(true);
      expect(config.plugins.autoDiscover).toBe(true);
    });
  });

  describe('AppConfigSchema', () => {
    it('should parse valid config', () => {
      const result = AppConfigSchema.safeParse({
        logging: { level: 'info' },
        agent: {
          model: {
            defaultModel: 'gpt-5',
            temperature: 0.7,
            maxTokens: 4096,
          },
        },
      });

      expect(result.success).toBe(true);
    });

    it('should reject invalid temperature', () => {
      const result = AppConfigSchema.safeParse({
        agent: {
          model: {
            temperature: 2.0,
          },
        },
      });

      expect(result.success).toBe(false);
    });

    it('should reject invalid maxTokens', () => {
      const result = AppConfigSchema.safeParse({
        agent: {
          model: {
            maxTokens: -500,
          },
        },
      });

      expect(result.success).toBe(false);
    });
  });

  describe('complete configuration', () => {
    it('should parse a complete config file', () => {
      const fullConfig = {
        logging: {
          level: 'debug',
          file: '/var/log/openclaw.log',
        },
        agent: {
          model: {
            defaultModel: 'claude-opus-4',
            temperature: 0.8,
            maxTokens: 8000,
            availableModels: ['gpt-5', 'claude-opus-4', 'claude-sonnet-4.5'],
          },
          systemPromptPath: '/etc/openclaw/system-prompt.txt',
        },
        plugins: {
          searchPaths: ['/usr/local/lib/openclaw/plugins', '~/.openclaw/plugins'],
          autoDiscover: true,
        },
        tracing: {
          enabled: true,
          outputDir: '/var/log/openclaw/traces',
          serviceName: 'openclaw-production',
        },
      };

      const config = parseConfig(fullConfig);

      expect(config.logging.level).toBe('debug');
      expect(config.logging.file).toBe('/var/log/openclaw.log');
      expect(config.agent.model.defaultModel).toBe('claude-opus-4');
      expect(config.agent.model.temperature).toBe(0.8);
      expect(config.agent.systemPromptPath).toBe('/etc/openclaw/system-prompt.txt');
      expect(config.plugins.searchPaths).toEqual([
        '/usr/local/lib/openclaw/plugins',
        '~/.openclaw/plugins',
      ]);
      expect(config.tracing.serviceName).toBe('openclaw-production');
    });
  });
});
