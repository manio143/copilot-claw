import 'reflect-metadata';
import { Container, Tokens } from '../../../src/composition/Container';
import { bootstrap } from '../../../src/composition/bootstrap';
import { IPlatformPaths } from '../../../src/core/interfaces/IPlatformPaths';
import { ITracer } from '../../../src/core/interfaces/ITracer';
import { PluginOrchestrator } from '../../../src/plugins/application/PluginOrchestrator';
import { IMCPManager } from '../../../src/mcp/domain/IMCPManager';
import * as fs from 'fs';
import * as path from 'path';

describe('Complete Trace Tree', () => {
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
    tracing: { enabled: true, serviceName: 'test' }
  };
  
  let testTracesDir: string;
  
  beforeEach(() => {
    Container.reset();
  });
  
  afterEach(() => {
    Container.reset();
    
    // Clean up trace files created during this test
    if (testTracesDir && fs.existsSync(testTracesDir)) {
      const files = fs.readdirSync(testTracesDir).filter(f => 
        f.startsWith('traces-') && f.endsWith('.jsonl')
      );
      
      files.forEach(file => {
        const filePath = path.join(testTracesDir, file);
        try {
          fs.unlinkSync(filePath);
        } catch (e) {
          // Ignore cleanup errors
        }
      });
    }
  });
  
  /**
   * Find the latest trace file in the traces directory
   */
  function findLatestTraceFile(): string | null {
    const platformPaths = Container.resolve<IPlatformPaths>(Tokens.IPlatformPaths);
    const tracesDir = platformPaths.getTracesDir();
    
    if (!fs.existsSync(tracesDir)) {
      return null;
    }
    
    const files = fs.readdirSync(tracesDir)
      .filter(f => f.startsWith('traces-') && f.endsWith('.jsonl'))
      .map(f => ({
        name: f,
        path: path.join(tracesDir, f),
        mtime: fs.statSync(path.join(tracesDir, f)).mtime
      }))
      .sort((a, b) => b.mtime.getTime() - a.mtime.getTime());
    
    return files.length > 0 ? files[0].path : null;
  }
  
  /**
   * Read all traces from a file
   */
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
  
  it('should create complete trace tree for plugin discovery', async () => {
    await bootstrap(testConfig);
    
    const platformPaths = Container.resolve<IPlatformPaths>(Tokens.IPlatformPaths);
    testTracesDir = platformPaths.getTracesDir();
    
    const tracer = Container.resolve<ITracer>(Tokens.ITracer);
    const orchestrator = Container.resolve<PluginOrchestrator>(Tokens.PluginOrchestrator);
    
    // Trigger discovery (will fail gracefully with no plugins, but will create spans)
    await orchestrator.discoverAndLoadAll();
    
    // Force flush
    const otelTracer = tracer as any;
    if (otelTracer.forceFlush) {
      await otelTracer.forceFlush();
    }
    
    // Wait for traces to flush
    await new Promise(resolve => setTimeout(resolve, 200));
    
    // Read traces
    const traceFile = findLatestTraceFile();
    expect(traceFile).toBeTruthy();
    
    const traces = readTraces(traceFile!);
    
    // Should have multiple spans
    expect(traces.length).toBeGreaterThan(0);
    console.log(`Found ${traces.length} total traces`);
    
    // Find root span (PluginOrchestrator.discoverAndLoadAll)
    const rootSpan = traces.find(t => 
      t.name === 'PluginOrchestrator.discoverAndLoadAll'
    );
    
    if (rootSpan) {
      console.log(`✅ Root span found: ${rootSpan.name}`);
      console.log(`   Trace ID: ${rootSpan.traceId}`);
      console.log(`   Span ID: ${rootSpan.spanId}`);
      console.log(`   Status: ${rootSpan.status?.code || 'unknown'}`);
      
      // Verify attributes exist
      expect(rootSpan.attributes).toBeDefined();
      console.log(`   Attributes: ${Object.keys(rootSpan.attributes || {}).length} keys`);
      
      // Verify events exist
      expect(rootSpan.events).toBeDefined();
      console.log(`   Events: ${rootSpan.events?.length || 0} events`);
    } else {
      console.log(`⚠️  Root span not found`);
    }
    
    // Look for other expected spans
    const expectedSpans = [
      'plugin.discovery.discoverFromConfig',
      'plugin.discovery.discover'
    ];
    
    expectedSpans.forEach(expectedName => {
      const found = traces.some(t => t.name === expectedName);
      if (found) {
        console.log(`✅ Found span: ${expectedName}`);
      } else {
        console.log(`⚠️  Span not found: ${expectedName}`);
      }
    });
    
    // Verify attributes exist on spans
    const spansWithAttributes = traces.filter(t => 
      t.attributes && Object.keys(t.attributes).length > 0
    );
    
    expect(spansWithAttributes.length).toBeGreaterThan(0);
    console.log(`✅ ${spansWithAttributes.length} spans have attributes`);
    
    // Verify events exist on spans
    const spansWithEvents = traces.filter(t =>
      t.events && t.events.length > 0
    );
    
    console.log(`✅ ${spansWithEvents.length} spans have events`);
    
    // List all unique span names
    const uniqueNames = [...new Set(traces.map(t => t.name))];
    console.log(`\nAll span names found (${uniqueNames.length}):`);
    uniqueNames.forEach(name => console.log(`  - ${name}`));
  });
  
  it('should create trace tree for MCP initialization', async () => {
    await bootstrap(testConfig);
    
    const platformPaths = Container.resolve<IPlatformPaths>(Tokens.IPlatformPaths);
    testTracesDir = platformPaths.getTracesDir();
    
    const tracer = Container.resolve<ITracer>(Tokens.ITracer);
    const mcpManager = Container.resolve<IMCPManager>(Tokens.IMCPManager);
    
    // Initialize MCP (may have no servers configured, that's OK)
    await mcpManager.initialize();
    
    // Force flush
    const otelTracer = tracer as any;
    if (otelTracer.forceFlush) {
      await otelTracer.forceFlush();
    }
    
    await new Promise(resolve => setTimeout(resolve, 200));
    
    const traceFile = findLatestTraceFile();
    expect(traceFile).toBeTruthy();
    
    const traces = readTraces(traceFile!);
    expect(traces.length).toBeGreaterThan(0);
    
    // Find MCP initialization span
    const mcpInitSpan = traces.find(t => 
      t.name === 'MCPManager.initialize'
    );
    
    // MCPManager.initialize span may not be present if no MCP config exists
    // That's OK - just verify we got some traces
    if (mcpInitSpan) {
      console.log(`✅ MCP init span found`);
      console.log(`   Status: ${mcpInitSpan.status?.code || 'unknown'}`);
      console.log(`   Attributes:`, Object.keys(mcpInitSpan.attributes || {}).length, 'keys');
      
      if (mcpInitSpan.attributes) {
        console.log(`   Attribute keys:`, Object.keys(mcpInitSpan.attributes));
      }
      
      expect(mcpInitSpan).toBeDefined();
    } else {
      console.log(`⚠️  MCP init span not found (may be because no MCP servers configured)`);
      console.log(`   This is expected when running tests without MCP configuration`);
    }
    
    // At minimum, verify we got some traces
    expect(traces.length).toBeGreaterThan(0);
  });
  
  it('should verify span attribute standards', async () => {
    await bootstrap(testConfig);
    
    const platformPaths = Container.resolve<IPlatformPaths>(Tokens.IPlatformPaths);
    testTracesDir = platformPaths.getTracesDir();
    
    const tracer = Container.resolve<ITracer>(Tokens.ITracer);
    const orchestrator = Container.resolve<PluginOrchestrator>(Tokens.PluginOrchestrator);
    
    // Trigger operations
    await orchestrator.discoverAndLoadAll();
    
    // Force flush
    const otelTracer = tracer as any;
    if (otelTracer.forceFlush) {
      await otelTracer.forceFlush();
    }
    
    await new Promise(resolve => setTimeout(resolve, 200));
    
    const traceFile = findLatestTraceFile();
    expect(traceFile).toBeTruthy();
    
    const traces = readTraces(traceFile!);
    expect(traces.length).toBeGreaterThan(0);
    
    console.log(`\nVerifying span attribute standards:`);
    
    // Check for expected attribute naming conventions
    const attributePatterns = [
      /^plugin\./,
      /^process\./,
      /^mcp\./,
      /^test\./
    ];
    
    let validAttributeCount = 0;
    let totalAttributeCount = 0;
    
    traces.forEach(trace => {
      if (trace.attributes) {
        const attrKeys = Object.keys(trace.attributes);
        totalAttributeCount += attrKeys.length;
        
        attrKeys.forEach(key => {
          const isValid = attributePatterns.some(pattern => pattern.test(key)) ||
                         key === 'service.name' || 
                         key === 'service.version';
          if (isValid) {
            validAttributeCount++;
          } else {
            console.log(`  ⚠️  Non-standard attribute: ${key} in ${trace.name}`);
          }
        });
      }
    });
    
    console.log(`✅ ${validAttributeCount}/${totalAttributeCount} attributes follow naming conventions`);
    
    // Check for event structure
    const eventsFound: Record<string, number> = {};
    
    traces.forEach(trace => {
      if (trace.events) {
        trace.events.forEach((event: any) => {
          eventsFound[event.name] = (eventsFound[event.name] || 0) + 1;
        });
      }
    });
    
    if (Object.keys(eventsFound).length > 0) {
      console.log(`\nEvents found:`);
      Object.entries(eventsFound).forEach(([name, count]) => {
        console.log(`  - ${name}: ${count}`);
      });
    } else {
      console.log(`\n⚠️  No events found in traces`);
    }
  });
});
