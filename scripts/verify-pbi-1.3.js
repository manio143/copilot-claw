#!/usr/bin/env node
/**
 * Verification script for PBI-1.3 MCP Integration
 * Run this after fixing TypeScript compilation issues
 */

const fs = require('fs');
const path = require('path');

console.log('🔍 Verifying PBI-1.3: MCP Integration Layer\n');

let allChecks = true;

function check(name, condition, details = '') {
  const status = condition ? '✅' : '❌';
  console.log(`${status} ${name}`);
  if (details && !condition) {
    console.log(`   ${details}`);
  }
  if (!condition) allChecks = false;
  return condition;
}

// 1. Check files exist
console.log('\n📁 File Structure:');
const requiredFiles = [
  'src/mcp/domain/IMCPManager.ts',
  'src/mcp/domain/IMCPServerConnection.ts',
  'src/mcp/domain/MCPServer.ts',
  'src/mcp/domain/MCPTool.ts',
  'src/mcp/domain/MCPServerConfig.ts',
  'src/mcp/domain/ConnectionStatus.ts',
  'src/mcp/application/MCPManager.ts',
  'src/mcp/application/MCPServerConnection.ts',
  'src/mcp/application/MCPToolRegistry.ts',
  'src/mcp/application/MCPToolAdapter.ts',
  'src/mcp/index.ts',
  'src/composition/registerMCP.ts',
  'tests/unit/mcp/MCPDomain.test.ts',
  'tests/unit/mcp/MCPToolRegistry.test.ts',
  'tests/integration/mcp/MCPManager.test.ts',
  'config/mcp.example.json',
  'docs/implementation/PBI-1.3-handoff-summary.md',
];

requiredFiles.forEach((file) => {
  const exists = fs.existsSync(path.join(__dirname, '..', file));
  check(file, exists, `File not found: ${file}`);
});

// 2. Check dependencies
console.log('\n📦 Dependencies:');
const packageJson = require('../package.json');
check(
  '@modelcontextprotocol/sdk',
  packageJson.dependencies['@modelcontextprotocol/sdk'] !== undefined,
  'MCP SDK not in dependencies'
);

// 3. Check Container tokens
console.log('\n🔧 DI Container:');
try {
  const containerFile = fs.readFileSync(
    path.join(__dirname, '..', 'src/composition/Container.ts'),
    'utf-8'
  );
  check(
    'IMCPManager token',
    containerFile.includes("IMCPManager: Symbol.for('IMCPManager')"),
    'IMCPManager token not found'
  );
  check(
    'IMCPToolRegistry token',
    containerFile.includes("IMCPToolRegistry: Symbol.for('IMCPToolRegistry')"),
    'IMCPToolRegistry token not found'
  );
} catch (e) {
  check('Container.ts readable', false, e.message);
}

// 4. Check bootstrap integration
console.log('\n🚀 Bootstrap Integration:');
try {
  const bootstrapFile = fs.readFileSync(
    path.join(__dirname, '..', 'src/composition/bootstrap.ts'),
    'utf-8'
  );
  check(
    'registerMCP import',
    bootstrapFile.includes("import { registerMCP }"),
    'registerMCP not imported in bootstrap'
  );
  check(
    'registerMCP call',
    bootstrapFile.includes('registerMCP()'),
    'registerMCP not called in bootstrap'
  );
} catch (e) {
  check('bootstrap.ts readable', false, e.message);
}

// 5. Check AppConfig updated
console.log('\n⚙️ Configuration:');
try {
  const appConfigFile = fs.readFileSync(
    path.join(__dirname, '..', 'src/core/config/AppConfig.ts'),
    'utf-8'
  );
  check(
    'MCPConfigSchema',
    appConfigFile.includes('MCPConfigSchema'),
    'MCPConfigSchema not found in AppConfig'
  );
  check(
    'mcp in AppConfig',
    appConfigFile.includes('mcp: MCPConfigSchema'),
    'mcp field not in AppConfigSchema'
  );
} catch (e) {
  check('AppConfig.ts readable', false, e.message);
}

// Final summary
console.log('\n' + '='.repeat(50));
if (allChecks) {
  console.log('✅ All checks passed!');
  console.log('\n📋 Next Steps:');
  console.log('1. Run: npm run build');
  console.log('2. Run: npm test');
  console.log('3. Install filesystem server: npm i -g @modelcontextprotocol/server-filesystem');
  console.log('4. Test MCP integration manually');
  console.log('5. Integrate with AgentSession (PBI-1.6)');
  process.exit(0);
} else {
  console.log('❌ Some checks failed. Review output above.');
  process.exit(1);
}
