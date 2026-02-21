import { Result } from '../../core/types/Result.js';
import { PluginError } from '../../core/errors/PluginError.js';
import { ILogger } from '../../core/interfaces/ILogger.js';
import { ITracer } from '../../core/interfaces/ITracer.js';
import * as fs from 'fs/promises';
import * as path from 'path';

/**
 * Parsed SKILL.md content
 */
export interface SkillMdContent {
  /** Raw markdown content */
  rawContent: string;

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
 * Extracts structured information from markdown sections.
 * 
 * @example
 * ```typescript
 * const parser = new SkillMdParser(logger, tracer);
 * const result = await parser.parse('/path/to/plugin');
 * 
 * if (result.isSuccess()) {
 *   const content = result.getValue();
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
        let rawContent: string;
        try {
          rawContent = await fs.readFile(skillMdPath, 'utf-8');
        } catch (error) {
          const err = error as NodeJS.ErrnoException;
          if (err.code === 'ENOENT') {
            // SKILL.md is optional, return empty content
            this.logger.debug('SKILL.md not found (optional)', { path: skillMdPath });
            span.setAttribute('plugin.skillmd.found', false);

            return Result.ok({
              rawContent: '',
              instructions: undefined,
              examples: undefined,
            });
          }
          throw error; // Permission denied or other error
        }

        span.setAttribute('plugin.skillmd.found', true);
        span.setAttribute('plugin.skillmd.size', rawContent.length);

        // Parse markdown sections
        const instructions = this.extractSection(rawContent, 'Instructions');
        const examplesSection = this.extractSection(rawContent, 'Examples');
        const examples = examplesSection ? this.extractExamples(examplesSection) : undefined;

        this.logger.debug('SKILL.md parsed successfully', {
          path: skillMdPath,
          hasInstructions: !!instructions,
          exampleCount: examples?.length || 0,
        });

        span.setAttribute('plugin.skillmd.hasInstructions', !!instructions);
        span.setAttribute('plugin.skillmd.exampleCount', examples?.length || 0);

        return Result.ok({
          rawContent,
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
