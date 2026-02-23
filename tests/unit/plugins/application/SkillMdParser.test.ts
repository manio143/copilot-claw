import { SkillMdParser, parseFrontmatter } from '../../../../src/plugins/application/SkillMdParser.js';
import { createMockLogger, createMockTracer } from '../../../helpers/mockDependencies.js';
import * as path from 'path';
import * as fs from 'fs/promises';

describe('SkillMdParser', () => {
  let parser: SkillMdParser;
  let mockLogger: ReturnType<typeof createMockLogger>;
  let mockTracer: ReturnType<typeof createMockTracer>;
  let testFixturesPath: string;

  beforeEach(() => {
    mockLogger = createMockLogger();
    mockTracer = createMockTracer();
    
    parser = new SkillMdParser(mockLogger, mockTracer);
    
    testFixturesPath = path.join(__dirname, '../../../fixtures/plugins-discovery');
  });

  describe('parse', () => {
    it('should parse SKILL.md successfully', async () => {
      const pluginPath = path.join(testFixturesPath, 'valid-skill');

      const result = await parser.parse(pluginPath);

      expect(result.isSuccess()).toBe(true);
      const content = result.getValue();
      expect(content.rawContent).toBeTruthy();
      expect(content.rawContent.length).toBeGreaterThan(0);
    });

    it('should extract instructions section', async () => {
      const pluginPath = path.join(testFixturesPath, 'valid-skill');

      const result = await parser.parse(pluginPath);

      expect(result.isSuccess()).toBe(true);
      const content = result.getValue();
      expect(content.instructions).toBeDefined();
      expect(content.instructions).toContain('test the plugin discovery system');
    });

    it('should extract examples section', async () => {
      const pluginPath = path.join(testFixturesPath, 'valid-skill');

      const result = await parser.parse(pluginPath);

      expect(result.isSuccess()).toBe(true);
      const content = result.getValue();
      expect(content.examples).toBeDefined();
      expect(content.examples!.length).toBeGreaterThan(0);
    });

    it('should handle missing SKILL.md gracefully', async () => {
      const pluginPath = path.join(testFixturesPath, 'missing-skill-md');

      const result = await parser.parse(pluginPath);

      expect(result.isSuccess()).toBe(true);
      const content = result.getValue();
      expect(content.rawContent).toBe('');
      expect(content.instructions).toBeUndefined();
      expect(content.examples).toBeUndefined();
    });

    it('should handle SKILL.md without sections', async () => {
      // Create temporary SKILL.md without sections
      const tempDir = path.join(testFixturesPath, '..', 'temp-test-' + Date.now());
      await fs.mkdir(tempDir, { recursive: true });
      await fs.writeFile(path.join(tempDir, 'SKILL.md'), 'Just plain content');

      const result = await parser.parse(tempDir);

      expect(result.isSuccess()).toBe(true);
      const content = result.getValue();
      expect(content.rawContent).toBe('Just plain content');
      expect(content.instructions).toBeUndefined();

      // Cleanup
      await fs.rm(tempDir, { recursive: true, force: true });
    });

    it('should log parsing progress', async () => {
      const pluginPath = path.join(testFixturesPath, 'valid-skill');

      await parser.parse(pluginPath);

      expect(mockLogger.debug).toHaveBeenCalledWith(
        'Parsing SKILL.md',
        expect.any(Object)
      );
      expect(mockLogger.debug).toHaveBeenCalledWith(
        'SKILL.md parsed successfully',
        expect.any(Object)
      );
    });

    it('should trace parse operations', async () => {
      const pluginPath = path.join(testFixturesPath, 'valid-skill');

      await parser.parse(pluginPath);

      expect(mockTracer.span).toHaveBeenCalledWith(
        'plugin.skillmd.parse',
        expect.any(Function)
      );
    });
  });

  describe('edge cases', () => {
    it('should handle empty SKILL.md', async () => {
      const tempDir = path.join(testFixturesPath, '..', 'temp-empty-' + Date.now());
      await fs.mkdir(tempDir, { recursive: true });
      await fs.writeFile(path.join(tempDir, 'SKILL.md'), '');

      const result = await parser.parse(tempDir);

      expect(result.isSuccess()).toBe(true);
      const content = result.getValue();
      expect(content.rawContent).toBe('');

      await fs.rm(tempDir, { recursive: true, force: true });
    });

    it('should handle SKILL.md with only whitespace', async () => {
      const tempDir = path.join(testFixturesPath, '..', 'temp-whitespace-' + Date.now());
      await fs.mkdir(tempDir, { recursive: true });
      await fs.writeFile(path.join(tempDir, 'SKILL.md'), '   \n\n  \t  ');

      const result = await parser.parse(tempDir);

      expect(result.isSuccess()).toBe(true);
      const content = result.getValue();
      expect(content.rawContent).toBeTruthy();

      await fs.rm(tempDir, { recursive: true, force: true });
    });

    it('should handle very large SKILL.md', async () => {
      const tempDir = path.join(testFixturesPath, '..', 'temp-large-' + Date.now());
      await fs.mkdir(tempDir, { recursive: true });
      
      // Create large content (1MB)
      const largeContent = '# Large SKILL\n' + 'x'.repeat(1024 * 1024);
      await fs.writeFile(path.join(tempDir, 'SKILL.md'), largeContent);

      const result = await parser.parse(tempDir);

      expect(result.isSuccess()).toBe(true);
      const content = result.getValue();
      expect(content.rawContent.length).toBeGreaterThan(1024 * 1024);

      await fs.rm(tempDir, { recursive: true, force: true });
    });

    it('should handle non-existent directory', async () => {
      const nonExistent = path.join(testFixturesPath, 'nonexistent-' + Date.now());

      const result = await parser.parse(nonExistent);

      // Should succeed with empty content (SKILL.md is optional)
      expect(result.isSuccess()).toBe(true);
      const content = result.getValue();
      expect(content.rawContent).toBe('');
    });
  });

  describe('section extraction', () => {
    it('should extract multiple sections correctly', async () => {
      const tempDir = path.join(testFixturesPath, '..', 'temp-sections-' + Date.now());
      await fs.mkdir(tempDir, { recursive: true });
      
      const content = `# Plugin

## Instructions

These are the instructions.

## Examples

Example 1
Example 2

## Usage

Usage info here
`;
      await fs.writeFile(path.join(tempDir, 'SKILL.md'), content);

      const result = await parser.parse(tempDir);

      expect(result.isSuccess()).toBe(true);
      const parsed = result.getValue();
      expect(parsed.instructions).toContain('These are the instructions');
      expect(parsed.examples).toBeDefined();

      await fs.rm(tempDir, { recursive: true, force: true });
    });

    it('should handle case-insensitive section names', async () => {
      const tempDir = path.join(testFixturesPath, '..', 'temp-case-' + Date.now());
      await fs.mkdir(tempDir, { recursive: true });
      
      const content = `## instructions

Lowercase instructions

## EXAMPLES

Uppercase examples
`;
      await fs.writeFile(path.join(tempDir, 'SKILL.md'), content);

      const result = await parser.parse(tempDir);

      expect(result.isSuccess()).toBe(true);
      const parsed = result.getValue();
      expect(parsed.instructions).toContain('Lowercase instructions');
      expect(parsed.examples).toBeDefined();

      await fs.rm(tempDir, { recursive: true, force: true });
    });
  });
});

describe('parseFrontmatter', () => {
  it('should parse valid YAML frontmatter', () => {
    const content = `---
name: weather
description: Get current weather
version: 1.2.3
---

# Weather Skill

Instructions here.`;

    const { frontmatter, body } = parseFrontmatter(content);

    expect(frontmatter).toBeDefined();
    expect(frontmatter!.name).toBe('weather');
    expect(frontmatter!.description).toBe('Get current weather');
    expect(frontmatter!.version).toBe('1.2.3');
    expect(body).toContain('# Weather Skill');
    expect(body).not.toContain('---');
  });

  it('should handle quoted values', () => {
    const content = `---
name: "my-skill"
description: 'A cool skill'
---

Body`;

    const { frontmatter } = parseFrontmatter(content);

    expect(frontmatter!.name).toBe('my-skill');
    expect(frontmatter!.description).toBe('A cool skill');
  });

  it('should return undefined frontmatter when no delimiters', () => {
    const content = '# Just markdown\n\nNo frontmatter here.';

    const { frontmatter, body } = parseFrontmatter(content);

    expect(frontmatter).toBeUndefined();
    expect(body).toBe(content);
  });

  it('should return undefined frontmatter when only opening delimiter', () => {
    const content = '---\nname: broken\nNo closing delimiter.';

    const { frontmatter, body } = parseFrontmatter(content);

    expect(frontmatter).toBeUndefined();
    expect(body).toBe(content);
  });

  it('should return undefined for empty frontmatter block', () => {
    const content = `---
---

Body`;

    const { frontmatter } = parseFrontmatter(content);

    expect(frontmatter).toBeUndefined();
  });

  it('should skip comment lines in frontmatter', () => {
    const content = `---
# This is a comment
name: test
# Another comment
description: desc
---

Body`;

    const { frontmatter } = parseFrontmatter(content);

    expect(frontmatter!.name).toBe('test');
    expect(frontmatter!.description).toBe('desc');
    expect(Object.keys(frontmatter!).length).toBe(2);
  });

  it('should handle colons in values', () => {
    const content = `---
name: my-skill
description: A skill: does things
---

Body`;

    const { frontmatter } = parseFrontmatter(content);

    expect(frontmatter!.name).toBe('my-skill');
    expect(frontmatter!.description).toBe('A skill: does things');
  });

  it('should handle leading whitespace before frontmatter', () => {
    const content = `\n  ---
name: test
---

Body`;

    const { frontmatter } = parseFrontmatter(content);

    expect(frontmatter!.name).toBe('test');
  });

  it('should skip lines without colon', () => {
    const content = `---
name: test
invalid line
description: desc
---

Body`;

    const { frontmatter } = parseFrontmatter(content);

    expect(frontmatter!.name).toBe('test');
    expect(frontmatter!.description).toBe('desc');
    expect(Object.keys(frontmatter!).length).toBe(2);
  });

  it('should skip keys with empty values', () => {
    const content = `---
name: test
empty:
description: desc
---

Body`;

    const { frontmatter } = parseFrontmatter(content);

    expect(frontmatter!.name).toBe('test');
    expect(frontmatter!.description).toBe('desc');
    expect(frontmatter!['empty']).toBeUndefined();
  });
});

describe('SkillMdParser frontmatter integration', () => {
  let parser: SkillMdParser;
  let mockLogger: ReturnType<typeof createMockLogger>;
  let mockTracer: ReturnType<typeof createMockTracer>;

  beforeEach(() => {
    mockLogger = createMockLogger();
    mockTracer = createMockTracer();
    parser = new SkillMdParser(mockLogger, mockTracer);
  });

  it('should extract frontmatter from SKILL.md file', async () => {
    const tempDir = path.join(__dirname, '../../../fixtures', 'temp-fm-' + Date.now());
    await fs.mkdir(tempDir, { recursive: true });
    await fs.writeFile(path.join(tempDir, 'SKILL.md'), `---
name: weather
description: Get weather forecasts
version: 2.0.0
---

# Weather Skill

## Instructions

Use this skill to get weather data.
`);

    const result = await parser.parse(tempDir);

    expect(result.isSuccess()).toBe(true);
    const content = result.getValue();
    expect(content.frontmatter).toBeDefined();
    expect(content.frontmatter!.name).toBe('weather');
    expect(content.frontmatter!.description).toBe('Get weather forecasts');
    expect(content.frontmatter!.version).toBe('2.0.0');
    expect(content.instructions).toContain('Use this skill to get weather data');
    expect(content.rawContent).not.toContain('---');

    await fs.rm(tempDir, { recursive: true, force: true });
  });

  it('should return undefined frontmatter when SKILL.md has none', async () => {
    const tempDir = path.join(__dirname, '../../../fixtures', 'temp-nofm-' + Date.now());
    await fs.mkdir(tempDir, { recursive: true });
    await fs.writeFile(path.join(tempDir, 'SKILL.md'), '# Just a skill\n\nNo frontmatter.');

    const result = await parser.parse(tempDir);

    expect(result.isSuccess()).toBe(true);
    const content = result.getValue();
    expect(content.frontmatter).toBeUndefined();
    expect(content.rawContent).toContain('# Just a skill');

    await fs.rm(tempDir, { recursive: true, force: true });
  });
});
