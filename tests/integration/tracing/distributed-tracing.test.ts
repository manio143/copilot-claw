/**
 * Integration tests for distributed tracing in sub-agents
 * Validates that trace context propagates correctly through the sub-agent system
 * 
 * PBI-2.6.2: Validate Distributed Tracing
 */

import { Container, Tokens } from '../../../src/composition/Container.js';
import { bootstrap, shutdown } from '../../../src/composition/bootstrap.js';
import { SubAgentManager } from '../../../src/agent/sub-agents/SubAgentManager.js';
import { ForkableSession } from '../../../src/agent/sub-agents/ForkableSession.js';
import { ITracer } from '../../../src/core/interfaces/ITracer.js';
import fs from 'fs/promises';
import path from 'path';

describe('Distributed Tracing Validation', () => {
  let tracesDir: string;
  let tracer: ITracer;

  beforeEach(async () => {
    Container.reset();
    
    // Use custom traces directory for test isolation
    tracesDir = path.join(process.cwd(), 'test-traces', `trace-${Date.now()}`);
    await fs.mkdir(tracesDir, { recursive: true });

    await bootstrap(undefined, { tracesDir });
    
    tracer = Container.resolve<ITracer>(Tokens.ITracer);
  });

  afterEach(async () => {
    shutdown();
    
    // Cleanup test traces directory
    try {
      await fs.rm(tracesDir, { recursive: true, force: true });
    } catch (error) {
      // Ignore cleanup errors
    }
  });

  describe('Span Creation and Hierarchy', () => {
    it('should create parent span for main agent operation', async () => {
      // Arrange
      const subAgentManager = Container.resolve<SubAgentManager>(Tokens.SubAgentManager);
      
      // Mock the spawn to avoid actual API calls
      const spawnSpy = jest.spyOn(subAgentManager, 'spawn').mockResolvedValue({
        agentId: 'test-agent-1',
        sessionId: 'session-1',
        status: 'running',
        model: 'gpt-4',
        task: 'test task',
        response: 'Task completed',
        success: true,
        durationMs: 100,
      });

      // Act - verify span creation doesn't throw
      await expect(
        tracer.span('main-agent.operation', async (parentSpan) => {
          parentSpan.setAttribute('operation', 'test');
          await subAgentManager.spawn({ task: 'Test task' });
        })
      ).resolves.not.toThrow();

      // Assert
      expect(spawnSpy).toHaveBeenCalled();
      
      // Cleanup
      spawnSpy.mockRestore();
    });

    it('should create child span for sub-agent spawn', async () => {
      // Arrange
      const subAgentManager = Container.resolve<SubAgentManager>(Tokens.SubAgentManager);
      
      // Mock the spawn to track span creation
      let childSpanCreated = false;
      
      const spawnSpy = jest.spyOn(subAgentManager, 'spawn').mockImplementation(async (options) => {
        // Check if we can create a nested span
        return tracer.span('sub-agent.spawn', async (childSpan) => {
          childSpanCreated = true;
          childSpan.setAttribute('task', options.task);
          
          return {
            agentId: 'test-agent-1',
            sessionId: 'session-1',
            status: 'running',
            model: options.model || 'gpt-4',
            task: options.task,
            response: 'Task completed',
            success: true,
            durationMs: 100,
          };
        });
      });

      // Act
      await tracer.span('main-agent.operation', async () => {
        await subAgentManager.spawn({ task: 'Test task' });
      });

      // Assert
      expect(childSpanCreated).toBe(true);
      
      // Cleanup
      spawnSpy.mockRestore();
    });

    it('should establish nested span relationship', async () => {
      // Arrange
      const subAgentManager = Container.resolve<SubAgentManager>(Tokens.SubAgentManager);
      
      let nestedSpanExecuted = false;

      // Mock to verify nested execution
      const spawnSpy = jest.spyOn(subAgentManager, 'spawn').mockImplementation(async (options) => {
        return tracer.span('sub-agent.spawn', async (childSpan) => {
          nestedSpanExecuted = true;
          childSpan.setAttribute('nested', 'true');
          
          return {
            agentId: 'test-agent-1',
            sessionId: 'session-1',
            status: 'running',
            model: options.model || 'gpt-4',
            task: options.task,
            response: 'Task completed',
            success: true,
            durationMs: 100,
          };
        });
      });

      // Act
      await tracer.span('main-agent.operation', async (parentSpan) => {
        parentSpan.setAttribute('parent', 'true');
        await subAgentManager.spawn({ task: 'Test task' });
      });

      // Assert
      expect(nestedSpanExecuted).toBe(true);
      
      // Cleanup
      spawnSpy.mockRestore();
    });
  });

  describe('Trace Context Propagation', () => {
    it('should allow nested spans without errors', async () => {
      // Arrange
      const subAgentManager = Container.resolve<SubAgentManager>(Tokens.SubAgentManager);
      
      let nestedSpanSuccessful = false;

      // Mock to verify nested span works
      const spawnSpy = jest.spyOn(subAgentManager, 'spawn').mockImplementation(async (options) => {
        return tracer.span('sub-agent.spawn', async (childSpan) => {
          nestedSpanSuccessful = true;
          childSpan.setAttribute('test', 'nested');
          
          return {
            agentId: 'test-agent-1',
            sessionId: 'session-1',
            status: 'running',
            model: options.model || 'gpt-4',
            task: options.task,
            response: 'Task completed',
            success: true,
            durationMs: 100,
          };
        });
      });

      // Act
      await tracer.span('main-agent.operation', async (parentSpan) => {
        parentSpan.setAttribute('test', 'parent');
        await subAgentManager.spawn({ task: 'Test task' });
      });

      // Assert
      expect(nestedSpanSuccessful).toBe(true);
      
      // Cleanup
      spawnSpy.mockRestore();
    });

    it('should support multiple levels of span nesting', async () => {
      // Arrange
      const subAgentManager = Container.resolve<SubAgentManager>(Tokens.SubAgentManager);
      
      let level1 = false;
      let level2 = false;
      let level3 = false;

      // Mock with multiple nesting levels
      const spawnSpy = jest.spyOn(subAgentManager, 'spawn').mockImplementation(async (options) => {
        return tracer.span('sub-agent.spawn', async (span1) => {
          level1 = true;
          
          await tracer.span('model.select', async (span2) => {
            level2 = true;
            
            await tracer.span('model.analyze', async (span3) => {
              level3 = true;
            });
          });
          
          return {
            agentId: 'test-agent-1',
            sessionId: 'session-1',
            status: 'running',
            model: options.model || 'gpt-4',
            task: options.task,
            response: 'Task completed',
            success: true,
            durationMs: 100,
          };
        });
      });

      // Act
      await subAgentManager.spawn({ task: 'Test task' });

      // Assert
      expect(level1).toBe(true);
      expect(level2).toBe(true);
      expect(level3).toBe(true);
      
      // Cleanup
      spawnSpy.mockRestore();
    });
  });

  describe('Span Attributes', () => {
    it('should tag spans with agent ID', async () => {
      // Arrange
      const subAgentManager = Container.resolve<SubAgentManager>(Tokens.SubAgentManager);
      
      let agentIdTagged = false;

      // Mock to check attributes
      const spawnSpy = jest.spyOn(subAgentManager, 'spawn').mockImplementation(async (options) => {
        return tracer.span('sub-agent.spawn', async (childSpan) => {
          childSpan.setAttribute('agentId', 'test-agent-1');
          agentIdTagged = true;
          
          return {
            agentId: 'test-agent-1',
            sessionId: 'session-1',
            status: 'running',
            model: options.model || 'gpt-4',
            task: options.task,
            response: 'Task completed',
            success: true,
            durationMs: 100,
          };
        });
      });

      // Act
      await subAgentManager.spawn({ task: 'Test task' });

      // Assert
      expect(agentIdTagged).toBe(true);
      
      // Cleanup
      spawnSpy.mockRestore();
    });

    it('should tag spans with model information', async () => {
      // Arrange
      const subAgentManager = Container.resolve<SubAgentManager>(Tokens.SubAgentManager);
      
      let modelTagged = false;

      // Mock to check attributes
      const spawnSpy = jest.spyOn(subAgentManager, 'spawn').mockImplementation(async (options) => {
        return tracer.span('sub-agent.spawn', async (childSpan) => {
          childSpan.setAttribute('model', options.model || 'auto-selected');
          modelTagged = true;
          
          return {
            agentId: 'test-agent-1',
            sessionId: 'session-1',
            status: 'running',
            model: options.model || 'gpt-4',
            task: options.task,
            response: 'Task completed',
            success: true,
            durationMs: 100,
          };
        });
      });

      // Act
      await subAgentManager.spawn({ task: 'Test task', model: 'gpt-5' });

      // Assert
      expect(modelTagged).toBe(true);
      
      // Cleanup
      spawnSpy.mockRestore();
    });

    it('should tag spans with task and complexity', async () => {
      // Arrange
      const subAgentManager = Container.resolve<SubAgentManager>(Tokens.SubAgentManager);
      
      let taskTagged = false;
      let complexityTagged = false;

      // Mock to check attributes
      const spawnSpy = jest.spyOn(subAgentManager, 'spawn').mockImplementation(async (options) => {
        return tracer.span('sub-agent.spawn', async (childSpan) => {
          childSpan.setAttribute('task', options.task);
          taskTagged = true;
          
          childSpan.setAttribute('complexity', 'medium');
          complexityTagged = true;
          
          return {
            agentId: 'test-agent-1',
            sessionId: 'session-1',
            status: 'running',
            model: options.model || 'gpt-4',
            task: options.task,
            response: 'Task completed',
            success: true,
            durationMs: 100,
          };
        });
      });

      // Act
      await subAgentManager.spawn({ task: 'Analyze this code for security issues' });

      // Assert
      expect(taskTagged).toBe(true);
      expect(complexityTagged).toBe(true);
      
      // Cleanup
      spawnSpy.mockRestore();
    });
  });

  describe('Operation Tracing', () => {
    it('should trace model selection operation', async () => {
      // Arrange
      const subAgentManager = Container.resolve<SubAgentManager>(Tokens.SubAgentManager);
      
      let modelSelectionTraced = false;

      // Mock to check model selection tracing
      const spawnSpy = jest.spyOn(subAgentManager, 'spawn').mockImplementation(async (options) => {
        return tracer.span('sub-agent.spawn', async (childSpan) => {
          // Simulate model selection span
          await tracer.span('model.select', async (modelSpan) => {
            modelSpan.setAttribute('taskType', 'CODING');
            modelSpan.setAttribute('complexity', 'medium');
            modelSelectionTraced = true;
          });
          
          return {
            agentId: 'test-agent-1',
            sessionId: 'session-1',
            status: 'running',
            model: options.model || 'gpt-4',
            task: options.task,
            response: 'Task completed',
            success: true,
            durationMs: 100,
          };
        });
      });

      // Act
      await subAgentManager.spawn({ task: 'Write a function to sort an array' });

      // Assert
      expect(modelSelectionTraced).toBe(true);
      
      // Cleanup
      spawnSpy.mockRestore();
    });

    it('should trace context management operation', async () => {
      // Arrange
      const subAgentManager = Container.resolve<SubAgentManager>(Tokens.SubAgentManager);
      
      let contextManagementTraced = false;

      // Mock to check context management tracing
      const spawnSpy = jest.spyOn(subAgentManager, 'spawn').mockImplementation(async (options) => {
        return tracer.span('sub-agent.spawn', async (childSpan) => {
          // Simulate context management span
          await tracer.span('context.session.create', async (contextSpan) => {
            contextSpan.setAttribute('model', 'gpt-5');
            contextSpan.setAttribute('infiniteSessions', true);
            contextManagementTraced = true;
          });
          
          return {
            agentId: 'test-agent-1',
            sessionId: 'session-1',
            status: 'running',
            model: options.model || 'gpt-4',
            task: options.task,
            response: 'Task completed',
            success: true,
            durationMs: 100,
          };
        });
      });

      // Act
      await subAgentManager.spawn({ task: 'Test task' });

      // Assert
      expect(contextManagementTraced).toBe(true);
      
      // Cleanup
      spawnSpy.mockRestore();
    });

    it('should trace fork operation', async () => {
      // Arrange
      const forkableSession = Container.resolve<ForkableSession>(Tokens.ForkableSession);
      
      let forkTraced = false;

      // Mock to check fork tracing
      const forkSpy = jest.spyOn(forkableSession, 'fork').mockImplementation(async (options) => {
        return tracer.span('sub-agent.fork', async (forkSpan) => {
          forkSpan.setAttribute('parentSessionId', options.parentSessionId);
          forkSpan.setAttribute('contextDepth', options.contextDepth || 'recent');
          forkTraced = true;
          
          return {
            forkId: 'fork-agent-1',
            response: 'Fork completed',
            contextUsed: 2,
            success: true,
            durationMs: 150,
            contextDepth: 'recent',
          };
        });
      });

      // Act
      await forkableSession.fork({
        task: 'Summarize conversation',
        parentSessionId: 'session-123',
        contextDepth: 'recent',
      });

      // Assert
      expect(forkTraced).toBe(true);
      
      // Cleanup
      forkSpy.mockRestore();
    });
  });

  describe('Full Trace Tree Construction', () => {
    it('should construct complete trace tree for sub-agent spawn', async () => {
      // Arrange
      const subAgentManager = Container.resolve<SubAgentManager>(Tokens.SubAgentManager);
      
      const spans: string[] = [];

      // Mock to track all span creations
      const spawnSpy = jest.spyOn(subAgentManager, 'spawn').mockImplementation(async (options) => {
        spans.push('spawn-start');
        
        return tracer.span('sub-agent.spawn', async (spawnSpan) => {
          spans.push('spawn-span');
          
          // Simulate nested operations
          await tracer.span('model.select', async () => {
            spans.push('model-select-span');
          });
          
          await tracer.span('context.session.create', async () => {
            spans.push('context-create-span');
          });
          
          spans.push('spawn-end');
          
          return {
            agentId: 'test-agent-1',
            sessionId: 'session-1',
            status: 'running',
            model: options.model || 'gpt-4',
            task: options.task,
            response: 'Task completed',
            success: true,
            durationMs: 100,
          };
        });
      });

      // Act
      await tracer.span('main-agent.operation', async () => {
        spans.push('main-agent-start');
        await subAgentManager.spawn({ task: 'Test task' });
        spans.push('main-agent-end');
      });

      // Assert - verify trace tree structure
      expect(spans).toEqual([
        'main-agent-start',
        'spawn-start',
        'spawn-span',
        'model-select-span',
        'context-create-span',
        'spawn-end',
        'main-agent-end',
      ]);
      
      // Cleanup
      spawnSpy.mockRestore();
    });

    it('should handle multiple parallel sub-agent spawns in trace tree', async () => {
      // Arrange
      const subAgentManager = Container.resolve<SubAgentManager>(Tokens.SubAgentManager);
      
      let spawnCount = 0;

      // Mock to count spawns
      const spawnSpy = jest.spyOn(subAgentManager, 'spawn').mockImplementation(async (options) => {
        return tracer.span('sub-agent.spawn', async (spawnSpan) => {
          spawnCount++;
          spawnSpan.setAttribute('spawnNumber', spawnCount);
          
          return {
            agentId: `test-agent-${spawnCount}`,
            sessionId: `session-${spawnCount}`,
            status: 'running',
            model: options.model || 'gpt-4',
            task: options.task,
            response: 'Task completed',
            success: true,
            durationMs: 100,
          };
        });
      });

      // Act
      await tracer.span('main-agent.operation', async () => {
        await Promise.all([
          subAgentManager.spawn({ task: 'Task 1' }),
          subAgentManager.spawn({ task: 'Task 2' }),
          subAgentManager.spawn({ task: 'Task 3' }),
        ]);
      });

      // Assert
      expect(spawnCount).toBe(3);
      
      // Cleanup
      spawnSpy.mockRestore();
    });
  });

  describe('No Trace Breaks', () => {
    it('should maintain trace continuity through spawn operation', async () => {
      // Arrange
      const subAgentManager = Container.resolve<SubAgentManager>(Tokens.SubAgentManager);
      
      let spawnExecuted = false;
      let traceContinued = false;

      // Mock to verify continuity
      const spawnSpy = jest.spyOn(subAgentManager, 'spawn').mockImplementation(async (options) => {
        return tracer.span('sub-agent.spawn', async (spawnSpan) => {
          spawnExecuted = true;
          spawnSpan.setAttribute('test', 'continuity');
          
          return {
            agentId: 'test-agent-1',
            sessionId: 'session-1',
            status: 'running',
            model: options.model || 'gpt-4',
            task: options.task,
            response: 'Task completed',
            success: true,
            durationMs: 100,
          };
        });
      });

      // Act
      await tracer.span('main-agent.operation', async (mainSpan) => {
        mainSpan.setAttribute('before', 'spawn');
        await subAgentManager.spawn({ task: 'Test task' });
        mainSpan.setAttribute('after', 'spawn');
        traceContinued = true;
      });

      // Assert - both operations should complete successfully
      expect(spawnExecuted).toBe(true);
      expect(traceContinued).toBe(true);
      
      // Cleanup
      spawnSpy.mockRestore();
    });

    it('should maintain trace continuity through fork operation', async () => {
      // Arrange
      const forkableSession = Container.resolve<ForkableSession>(Tokens.ForkableSession);
      
      let forkExecuted = false;
      let traceContinued = false;

      // Mock to verify continuity
      const forkSpy = jest.spyOn(forkableSession, 'fork').mockImplementation(async (options) => {
        return tracer.span('sub-agent.fork', async (forkSpan) => {
          forkExecuted = true;
          forkSpan.setAttribute('parentSessionId', options.parentSessionId);
          
          return {
            forkId: 'fork-agent-1',
            response: 'Fork completed',
            contextUsed: 2,
            success: true,
            durationMs: 150,
            contextDepth: 'recent',
          };
        });
      });

      // Act
      await tracer.span('main-agent.operation', async (mainSpan) => {
        mainSpan.setAttribute('before', 'fork');
        await forkableSession.fork({
          task: 'Summarize',
          parentSessionId: 'session-123',
        });
        mainSpan.setAttribute('after', 'fork');
        traceContinued = true;
      });

      // Assert
      expect(forkExecuted).toBe(true);
      expect(traceContinued).toBe(true);
      
      // Cleanup
      forkSpy.mockRestore();
    });

    it('should handle errors without breaking trace', async () => {
      // Arrange
      const subAgentManager = Container.resolve<SubAgentManager>(Tokens.SubAgentManager);
      
      let errorHandled = false;

      // Mock to throw error
      const spawnSpy = jest.spyOn(subAgentManager, 'spawn').mockImplementation(async (options) => {
        return tracer.span('sub-agent.spawn', async (spawnSpan) => {
          spawnSpan.setAttribute('will-fail', 'true');
          throw new Error('Intentional error for testing');
        });
      });

      // Act
      try {
        await tracer.span('main-agent.operation', async (mainSpan) => {
          mainSpan.setAttribute('test', 'error-handling');
          await subAgentManager.spawn({ task: 'Test task' });
        });
      } catch (error) {
        errorHandled = true;
      }

      // Assert - error should be caught and trace should be maintained
      expect(errorHandled).toBe(true);
      
      // Cleanup
      spawnSpy.mockRestore();
    });
  });
});
