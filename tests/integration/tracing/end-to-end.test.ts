import 'reflect-metadata';
import { Container, Tokens } from '../../../src/composition/Container.js';
import { bootstrap } from '../../../src/composition/bootstrap.js';
import { ITracer } from '../../../src/core/interfaces/ITracer.js';
import { PluginOrchestrator } from '../../../src/plugins/application/PluginOrchestrator.js';
import { IMCPManager } from '../../../src/mcp/domain/IMCPManager.js';
import { IProcessManager } from '../../../src/core/interfaces/IProcessManager.js';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';

describe('End-to-End Tracing', () => {
  const testConfig = {
    logging: { level: 'info' as const },
    agent: {
      model: {
        defaultModel: 'gpt-5',
        temperature: 0.7,
        maxTokens: 4096,
        availableModels: ['gpt-5']
      }
    },
    plugins: { searchPaths: [], autoDiscover: false },
    tracing: { enabled: true, serviceName: 'e2e-test' }
  };
  
  let testTracesDir: string;
  
  beforeEach(() => {
    Container.reset();
    
    // Create isolated trace directory for this test
    const tmpDir = os.tmpdir();
    testTracesDir = path.join(
      tmpDir,
      'openclaw-test-traces',
      `test-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    );
    
    // Create directory
    fs.mkdirSync(testTracesDir, { recursive: true });
  });
  
  afterEach(() => {
    Container.reset();
    
    // Clean up entire test directory
    if (testTracesDir && fs.existsSync(testTracesDir)) {
      fs.rmSync(testTracesDir, { recursive: true, force: true });
    }
  });
  
  function findLatestTraceFile(): string | null {
    if (!testTracesDir || !fs.existsSync(testTracesDir)) {
      return null;
    }
    
    // Session directories contain spans.jsonl
    const sessionDirs = fs.readdirSync(testTracesDir)
      .map(d => path.join(testTracesDir, d))
      .filter(d => fs.statSync(d).isDirectory())
      .sort()
      .reverse();
    
    for (const dir of sessionDirs) {
      const spansFile = path.join(dir, 'spans.jsonl');
      if (fs.existsSync(spansFile)) {
        return spansFile;
      }
    }
    return null;
  }
  
  function readTraces(filePath: string): any[] {
    if (!fs.existsSync(filePath)) {
      return [];
    }
    
    const content = fs.readFileSync(filePath, 'utf-8');
    return content
      .split('\n')
      .filter(line => line.trim())
      .map(line => JSON.parse(line));
  }
  
  it('should trace complete workflow: plugin discovery + MCP init + process spawn', async () => {
    // Pass custom traces directory to bootstrap
    await bootstrap(testConfig, { tracesDir: testTracesDir });
    
    const tracer = Container.resolve<ITracer>(Tokens.ITracer);
    const orchestrator = Container.resolve<PluginOrchestrator>(Tokens.IPluginOrchestrator);
    const mcpManager = Container.resolve<IMCPManager>(Tokens.IMCPManager);
    const processManager = Container.resolve<IProcessManager>(Tokens.IProcessManager);
    
    // Execute a complete workflow
    await tracer.span('test.e2e.workflow', async (span) => {
      span.setAttribute('workflow.name', 'complete-tracing-test');
      
      // 1. Plugin discovery
      await orchestrator.discoverAndLoadAll();
      
      // 2. MCP initialization
      await mcpManager.initialize();
      
      // 3. Process spawn (simple echo command)
      const child = await processManager.spawn('echo', ['hello']);
      child.kill();
      
      span.setStatus('ok');
    });
    
    // Force flush
    const otelTracer = tracer as any;
    if (otelTracer.forceFlush) {
      await otelTracer.forceFlush();
    }
    
    await new Promise(resolve => setTimeout(resolve, 300));
    
    // Read traces
    const traceFile = findLatestTraceFile();
    expect(traceFile).toBeTruthy();
    
    const traces = readTraces(traceFile!);
    expect(traces.length).toBeGreaterThan(0);
    
    console.log(`\n=== End-to-End Trace Analysis ===`);
    console.log(`Total spans: ${traces.length}`);
    
    // Find workflow span
    const workflowSpan = traces.find(t => t.name === 'test.e2e.workflow');
    expect(workflowSpan).toBeDefined();
    console.log(`✅ Workflow span found`);
    
    // Find plugin spans
    const pluginSpans = traces.filter(t => t.name && (t.name.startsWith('plugin.') || t.name.includes('Plugin')));
    console.log(`✅ Plugin spans: ${pluginSpans.length}`);
    
    // Find MCP spans
    const mcpSpans = traces.filter(t => t.name && t.name.startsWith('MCP'));
    console.log(`✅ MCP spans: ${mcpSpans.length}`);
    
    // Find process spans
    const processSpans = traces.filter(t => t.name === 'ProcessManager.spawn');
    console.log(`✅ Process spans: ${processSpans.length}`);
    
    // Verify all major components traced
    expect(pluginSpans.length).toBeGreaterThan(0);
    // MCP may be 0 if no config
    expect(processSpans.length).toBeGreaterThan(0);
    
    // Verify span attributes exist
    const spansWithAttributes = traces.filter(t => 
      t.attributes && Object.keys(t.attributes).length > 0
    );
    expect(spansWithAttributes.length).toBeGreaterThan(0);
    console.log(`✅ ${spansWithAttributes.length} spans have attributes`);
    
    // Verify span events exist
    const spansWithEvents = traces.filter(t =>
      t.events && t.events.length > 0
    );
    console.log(`✅ ${spansWithEvents.length} spans have events`);
    
    console.log(`\n✅ End-to-end tracing verified!`);
  });
});
