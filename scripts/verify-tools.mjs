#!/usr/bin/env node
/**
 * Quick verification script for tool registration
 * Checks if tools are registered and can be invoked
 */

import 'reflect-metadata';
import { bootstrap, Container, Tokens } from '../dist/composition/index.js';

async function main() {
  console.log('🔍 Verifying tool registration...\n');
  
  // Bootstrap the application
  await bootstrap();
  
  // Get tool registry
  const toolRegistry = Container.resolve(Tokens.ToolRegistry);
  
  // Check if all 4 tools are registered
  const tools = ['sessions_spawn', 'sessions_fork', 'sessions_list', 'sessions_send'];
  console.log('📋 Checking tool registration:');
  for (const toolName of tools) {
    const isRegistered = toolRegistry.hasTool(toolName);
    console.log(`   ${isRegistered ? '✅' : '❌'} ${toolName}: ${isRegistered ? 'registered' : 'NOT FOUND'}`);
  }
  
  // Get all registered tools
  const allTools = toolRegistry.listTools();
  console.log(`\n📊 Total tools registered: ${allTools.length}`);
  console.log('   Tool names:', allTools.map(t => t.name).join(', '));
  
  // Try to invoke sessions_list (safest test - no side effects)
  console.log('\n🧪 Testing tool invocation (sessions_list):');
  try {
    const result = await toolRegistry.invokeTool('sessions_list', {});
    console.log(`   ✅ Tool invoked successfully`);
    console.log(`   Result:`, JSON.stringify(result, null, 2));
  } catch (error) {
    console.log(`   ❌ Tool invocation failed:`, error.message);
  }
  
  // Check system prompt includes tools
  console.log('\n📝 Checking system prompt builder:');
  try {
    const SystemPromptBuilder = await import('../dist/agent/infrastructure/SystemPromptBuilder.js');
    const builder = Container.resolve(Tokens.SystemPromptBuilder);
    const prompt = await builder.build();
    
    const includesTools = tools.every(t => prompt.includes(t));
    console.log(`   ${includesTools ? '✅' : '❌'} System prompt includes all tool names: ${includesTools}`);
    
    if (prompt.includes('sessions_spawn')) {
      // Show a snippet
      const idx = prompt.indexOf('sessions_spawn');
      const snippet = prompt.substring(idx, idx + 100);
      console.log(`   Preview: "${snippet}..."`);
    }
  } catch (error) {
    console.log(`   ⚠️  Could not check system prompt:`, error.message);
  }
  
  console.log('\n✨ Verification complete!');
  process.exit(0);
}

main().catch(error => {
  console.error('❌ Verification failed:', error);
  process.exit(1);
});
