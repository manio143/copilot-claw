import { Result } from '../../core/types/Result.js';
import { PluginError } from '../../core/errors/PluginError.js';
import { ILogger } from '../../core/interfaces/ILogger.js';
import { ITracer } from '../../core/interfaces/ITracer.js';
import * as fs from 'fs/promises';
import * as path from 'path';

/**
 * YAML frontmatter metadata from SKILL.md
 * Based on the AgentSkills.io standard.
 */
export interface SkillFrontmatter {
  /** Skill name (required for standalone SKILL.md) */
  name?: string;
  /** Skill description */
  description?: string;
  /** Skill version (semver) */
  version?: string;
  /** Skill author */
  author?: string;
  /** Skill license */
  license?: string;
  /** Arbitrary additional fields */
  [key: string]: string | undefined;
}

/**
 * Parsed SKILL.md content
 */
export interface SkillMdContent {
  /** Raw markdown content (without frontmatter) */
  rawContent: string;

  /** YAML frontmatter metadata */
  frontmatter?: SkillFrontmatter;

  /** Instructions section (extracted from ## Instructions heading) */
  instructions?: string;

  /** Examples section (extracted from ## Examples heading) */
  examples?: string[];
}

/**
 * SKILL.md parser interface
 */
export interface ISkillMdParser {
  /**
   * Parse SKILL.md file from plugin directory
   * 
   * @param pluginPath - Absolute path to plugin directory
   * @returns Result containing parsed content or error
   */
  parse(pluginPath: string): Promise<Result<SkillMdContent, PluginError>>;
}

/**
 * SKILL.md parser implementation
 * 
 * Reads and parses SKILL.md files from plugin directories.
 * Extracts YAML frontmatter (name, description, version, etc.)
 * and structured information from markdown sections.
 * 
 * When a SKILL.md has frontmatter with at least a `name` field,
 * it can serve as a standalone skill definition without skill.json.
 * 
 * @example
 * ```typescript
 * const parser = new SkillMdParser(logger, tracer);
 * const result = await parser.parse('/path/to/plugin');
 * 
 * if (result.isSuccess()) {
 *   const content = result.getValue();
 *   console.log(content.frontmatter?.name);
 *   console.log(content.instructions);
 * }
 * ```
 */
export class SkillMdParser implements ISkillMdParser {
  constructor(
    private readonly logger: ILogger,
    private readonly tracer: ITracer
  ) {}

  /**
   * Parse SKILL.md file from plugin directory
   */
  async parse(pluginPath: string): Promise<Result<SkillMdContent, PluginError>> {
    return this.tracer.span('plugin.skillmd.parse', async (span) => {
      span.setAttribute('plugin.path', pluginPath);

      const skillMdPath = path.join(pluginPath, 'SKILL.md');
      span.setAttribute('plugin.skillmd.path', skillMdPath);

      this.logger.debug('Parsing SKILL.md', { path: skillMdPath });

      try {
        // Read file
        let fullContent: string;
        try {
          fullContent = await fs.readFile(skillMdPath, 'utf-8');
        } catch (error) {
          const err = error as NodeJS.ErrnoException;
          if (err.code === 'ENOENT') {
            // SKILL.md is optional, return empty content
            this.logger.debug('SKILL.md not found (optional)', { path: skillMdPath });
            span.setAttribute('plugin.skillmd.found', false);

            return Result.ok({
              rawContent: '',
              frontmatter: undefined,
              instructions: undefined,
              examples: undefined,
            });
          }
          throw error; // Permission denied or other error
        }

        span.setAttribute('plugin.skillmd.found', true);
        span.setAttribute('plugin.skillmd.size', fullContent.length);

        // Parse frontmatter
        const { frontmatter, body } = parseFrontmatter(fullContent);

        // Parse markdown sections from body (without frontmatter)
        const instructions = this.extractSection(body, 'Instructions');
        const examplesSection = this.extractSection(body, 'Examples');
        const examples = examplesSection ? this.extractExamples(examplesSection) : undefined;

        this.logger.debug('SKILL.md parsed successfully', {
          path: skillMdPath,
          hasFrontmatter: !!frontmatter,
          name: frontmatter?.name,
          hasInstructions: !!instructions,
          exampleCount: examples?.length || 0,
        });

        span.setAttribute('plugin.skillmd.hasFrontmatter', !!frontmatter);
        span.setAttribute('plugin.skillmd.hasInstructions', !!instructions);
        span.setAttribute('plugin.skillmd.exampleCount', examples?.length || 0);

        return Result.ok({
          rawContent: body,
          frontmatter,
          instructions,
          examples,
        });
      } catch (error) {
        const err = error as Error;
        span.setAttribute('plugin.skillmd.error', err.message);
        this.logger.error('Failed to parse SKILL.md', err, { path: skillMdPath });

        return Result.fail(
          new PluginError(
            'SKILL_MD_READ_ERROR',
            `Failed to read SKILL.md: ${err.message}`,
            { path: skillMdPath, error: err.message }
          )
        );
      }
    });
  }

  /**
   * Extract content from a markdown section
   * 
   * Finds content between ## {sectionName} and the next ## heading
   */
  private extractSection(markdown: string, sectionName: string): string | undefined {
    // Match ## {sectionName} heading (case-insensitive)
    const headingRegex = new RegExp(`^##\\s+${sectionName}\\s*$`, 'im');
    const headingMatch = markdown.match(headingRegex);

    if (!headingMatch || headingMatch.index === undefined) {
      return undefined;
    }

    const startIndex = headingMatch.index + headingMatch[0].length;

    // Find next ## heading or end of file
    const nextHeadingRegex = /^##\s+/m;
    const remainingContent = markdown.slice(startIndex);
    const nextHeadingMatch = remainingContent.match(nextHeadingRegex);

    const endIndex = nextHeadingMatch?.index
      ? startIndex + nextHeadingMatch.index
      : markdown.length;

    // Extract section content
    const content = markdown.slice(startIndex, endIndex).trim();

    return content.length > 0 ? content : undefined;
  }

  /**
   * Extract individual examples from Examples section
   * 
   * Splits by code blocks or bullet points
   */
  private extractExamples(examplesSection: string): string[] {
    const examples: string[] = [];

    // Try to extract code blocks first
    const codeBlockRegex = /```[\s\S]*?```/g;
    const codeBlocks = examplesSection.match(codeBlockRegex);

    if (codeBlocks && codeBlocks.length > 0) {
      examples.push(...codeBlocks.map(block => block.trim()));
      return examples;
    }

    // Fallback: split by bullet points
    const bulletPointRegex = /^[-*]\s+(.+)$/gm;
    let match: RegExpExecArray | null;

    while ((match = bulletPointRegex.exec(examplesSection)) !== null) {
      examples.push(match[1].trim());
    }

    // If no bullet points, return whole section as single example
    if (examples.length === 0 && examplesSection.trim().length > 0) {
      examples.push(examplesSection.trim());
    }

    return examples;
  }
}

// ── Frontmatter Parser ────────────────────────────────────────────

/**
 * Parse YAML frontmatter from markdown content.
 *
 * Frontmatter is delimited by `---` on the first line and a closing `---`.
 * Supports simple `key: value` pairs (no nested YAML).
 * Quoted values (single or double) are unquoted.
 *
 * @returns Object with `frontmatter` (or undefined) and `body` (content without frontmatter)
 */
export function parseFrontmatter(content: string): {
  frontmatter: SkillFrontmatter | undefined;
  body: string;
} {
  const trimmed = content.trimStart();
  if (!trimmed.startsWith('---')) {
    return { frontmatter: undefined, body: content };
  }

  // Find closing ---
  const endIndex = trimmed.indexOf('\n---', 3);
  if (endIndex === -1) {
    return { frontmatter: undefined, body: content };
  }

  const yamlBlock = trimmed.slice(3, endIndex).trim();
  const body = trimmed.slice(endIndex + 4).trimStart(); // skip past closing ---

  const frontmatter: SkillFrontmatter = {};

  for (const line of yamlBlock.split('\n')) {
    const trimmedLine = line.trim();
    if (trimmedLine === '' || trimmedLine.startsWith('#')) {
      continue;
    }

    const colonIndex = trimmedLine.indexOf(':');
    if (colonIndex === -1) {
      continue;
    }

    const key = trimmedLine.slice(0, colonIndex).trim();
    let value = trimmedLine.slice(colonIndex + 1).trim();

    // Unquote
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    if (key && value) {
      frontmatter[key] = value;
    }
  }

  // Must have at least one field to count as valid frontmatter
  if (Object.keys(frontmatter).length === 0) {
    return { frontmatter: undefined, body: content };
  }

  return { frontmatter, body };
}
