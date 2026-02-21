import { IToolExecutor, ToolExecutionResult } from '../domain/interfaces/IToolExecutor.js';
import { IToolRegistry } from '../../tools/domain/interfaces/IToolRegistry.js';
import { ILogger } from '../../core/interfaces/ILogger.js';
import { ITracer } from '../../core/interfaces/ITracer.js';
import { IEventBus } from '../../core/interfaces/IEventBus.js';
import { Result } from '../../core/types/Result.js';
import { DomainError } from '../../core/errors/DomainError.js';
import { ToolExecutionError, ToolNotFoundError } from '../../core/errors/ToolExecutionError.js';

/**
 * Tool executor implementation
 * 
 * Routes tool execution to plugin or MCP handlers with comprehensive
 * tracing, error handling, and lifecycle events.
 */
export class ToolExecutor implements IToolExecutor {
  constructor(
    private readonly toolRegistry: IToolRegistry,
    private readonly logger: ILogger,
    private readonly tracer: ITracer,
    private readonly eventBus: IEventBus
  ) {}
  
  async execute(
    toolName: string,
    args: Record<string, unknown>
  ): Promise<Result<ToolExecutionResult, DomainError>> {
    return await this.tracer.span('ToolExecutor.execute', async (span) => {
      const startTime = Date.now();
      
      try {
        span.setAttribute('tool.name', toolName);
        span.setAttribute('tool.args_count', Object.keys(args).length);
        
        // 1. Lookup tool
        const toolResult = await this.toolRegistry.get(toolName);
        
        if (toolResult.isFailure()) {
          const error = new ToolExecutionError(
            toolName,
            args,
            `Failed to query tool registry: ${toolResult.getError().message}`,
            toolResult.getError()
          );
          
          span.setStatus('error', error.message);
          span.setAttribute('tool.found', false);
          
          return Result.fail(error);
        }
        
        const tool = toolResult.getValue();
        
        if (!tool) {
          const error = new ToolNotFoundError(toolName);
          
          span.setStatus('error', error.message);
          span.setAttribute('tool.found', false);
          
          return Result.fail(error);
        }
        
        // Determine source from pluginId (mcp: prefix means MCP tool)
        const pluginIdStr = tool.pluginId.toString();
        const source = pluginIdStr.startsWith('mcp:') ? 'mcp' : 'plugin';
        
        span.setAttribute('tool.source', source);
        span.setAttribute('tool.plugin_id', pluginIdStr);
        span.setAttribute('tool.found', true);
        
        this.logger.debug('Executing tool', {
          toolName,
          source,
          pluginId: pluginIdStr,
        });
        
        // 2. Emit pre-execution event
        await this.eventBus.publish({
          eventName: 'tool.before_execute',
          occurredAt: new Date(),
          payload: {
            toolName,
            source,
            pluginId: pluginIdStr,
            args,
          },
        });
        
        // 3. Execute tool
        span.addEvent('tool.executing');
        
        let output: unknown;
        try {
          const executeResult = await tool.execute(args);
          
          if (executeResult.isFailure()) {
            const durationMs = Date.now() - startTime;
            const executeError = executeResult.getError();
            
            this.logger.error('Tool execution failed', executeError, {
              toolName,
              source,
              durationMs,
            });
            
            span.setStatus('error', executeError.message);
            span.setAttribute('tool.duration_ms', durationMs);
            
            // Emit failure event
            await this.eventBus.publish({
              eventName: 'tool.execute_failed',
              occurredAt: new Date(),
              payload: {
                toolName,
                source,
                pluginId: pluginIdStr,
                error: executeError.message,
                durationMs,
              },
            });
            
            return Result.fail(
              new ToolExecutionError(
                toolName,
                args,
                executeError.message,
                executeError
              )
            );
          }
          
          // Extract data from ToolResult
          const toolResult = executeResult.getValue();
          if (toolResult.isError()) {
            const durationMs = Date.now() - startTime;
            const toolError = toolResult.getError();
            
            this.logger.error('Tool returned error result', toolError, {
              toolName,
              source,
              durationMs,
            });
            
            span.setStatus('error', toolError.message);
            span.setAttribute('tool.duration_ms', durationMs);
            
            // Emit failure event
            await this.eventBus.publish({
              eventName: 'tool.execute_failed',
              occurredAt: new Date(),
              payload: {
                toolName,
                source,
                pluginId: pluginIdStr,
                error: toolError.message,
                durationMs,
              },
            });
            
            return Result.fail(
              new ToolExecutionError(
                toolName,
                args,
                toolError.message,
                toolError
              )
            );
          }
          
          output = toolResult.getData();
          
        } catch (executeError: any) {
          const durationMs = Date.now() - startTime;
          
          this.logger.error('Tool execution threw exception', executeError, {
            toolName,
            source,
            durationMs,
          });
          
          span.setStatus('error', executeError.message);
          span.setAttribute('tool.duration_ms', durationMs);
          
          // Emit failure event
          await this.eventBus.publish({
            eventName: 'tool.execute_failed',
            occurredAt: new Date(),
            payload: {
              toolName,
              source,
              pluginId: pluginIdStr,
              error: executeError.message,
              durationMs,
            },
          });
          
          return Result.fail(
            new ToolExecutionError(
              toolName,
              args,
              executeError.message,
              executeError
            )
          );
        }
        
        const durationMs = Date.now() - startTime;
        
        span.setAttribute('tool.duration_ms', durationMs);
        span.setAttribute('tool.success', true);
        span.addEvent('tool.executed', {
          'tool.duration_ms': durationMs,
        });
        
        this.logger.info('Tool executed successfully', {
          toolName,
          source,
          durationMs,
        });
        
        // 4. Emit post-execution event
        await this.eventBus.publish({
          eventName: 'tool.executed',
          occurredAt: new Date(),
          payload: {
            toolName,
            source,
            pluginId: pluginIdStr,
            durationMs,
            success: true,
          },
        });
        
        const result: ToolExecutionResult = {
          success: true,
          output,
          durationMs,
        };
        
        span.setStatus('ok');
        
        return Result.ok(result);
        
      } catch (error: any) {
        const durationMs = Date.now() - startTime;
        
        this.logger.error('Unexpected error in tool execution', error, {
          toolName,
          durationMs,
        });
        
        span.setStatus('error', error.message);
        span.setAttribute('tool.duration_ms', durationMs);
        
        return Result.fail(
          new ToolExecutionError(
            toolName,
            args,
            error.message,
            error
          )
        );
      }
    });
  }
  
  async hasTool(toolName: string): Promise<boolean> {
    const result = await this.toolRegistry.get(toolName);
    
    if (result.isFailure()) {
      this.logger.warn('Error checking if tool exists', {
        toolName,
        error: result.getError().message,
      });
      return false;
    }
    
    return result.getValue() !== null;
  }
  
  async getAvailableTools(): Promise<string[]> {
    const result = await this.toolRegistry.list();
    
    if (result.isFailure()) {
      this.logger.error('Error listing tools', result.getError());
      return [];
    }
    
    const tools = result.getValue();
    return tools.map((tool) => tool.name);
  }
}
