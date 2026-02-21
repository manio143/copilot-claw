#!/usr/bin/env node
/**
 * Script to add .js extensions to relative imports in TypeScript files
 * Required for ESM compatibility
 */

import { readFile, writeFile } from 'fs/promises';
import { readdir } from 'fs/promises';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Regex patterns to match import/export statements with relative paths
const patterns = [
  // import { X } from './path'
  /from\s+['"](\.\.[\/\\].*?|\.\/.*?)['"](?!\.js['"]\s*;)/g,
  // export { X } from './path'
  /export\s+{[^}]+}\s+from\s+['"](\.\.[\/\\].*?|\.\/.*?)['"](?!\.js['"]\s*;)/g,
  // export * from './path'
  /export\s+\*\s+from\s+['"](\.\.[\/\\].*?|\.\/.*?)['"](?!\.js['"]\s*;)/g,
];

async function getAllTsFiles(dir, fileList = []) {
  const files = await readdir(dir, { withFileTypes: true });
  
  for (const file of files) {
    const filePath = join(dir, file.name);
    
    if (file.isDirectory()) {
      if (file.name !== 'node_modules' && file.name !== 'dist' && file.name !== 'dist-tests') {
        await getAllTsFiles(filePath, fileList);
      }
    } else if (file.name.endsWith('.ts')) {
      fileList.push(filePath);
    }
  }
  
  return fileList;
}

function addJsExtension(content) {
  let modified = content;
  let changes = 0;
  
  // Replace import/export statements
  modified = modified.replace(
    /from\s+['"](\.\.[\/\\][^'"]+|\.\/[^'"]+)['"]/g,
    (match, path) => {
      // Skip if already has .js extension
      if (path.endsWith('.js')) return match;
      // Skip if it's importing a directory (will have index)
      // Add .js extension
      changes++;
      return match.replace(path, path + '.js');
    }
  );
  
  modified = modified.replace(
    /export\s+\*\s+from\s+['"](\.\.[\/\\][^'"]+|\.\/[^'"]+)['"]/g,
    (match, path) => {
      if (path.endsWith('.js')) return match;
      changes++;
      return match.replace(path, path + '.js');
    }
  );
  
  return { modified, changes };
}

async function processFile(filePath) {
  const content = await readFile(filePath, 'utf-8');
  const { modified, changes } = addJsExtension(content);
  
  if (changes > 0) {
    await writeFile(filePath, modified, 'utf-8');
    console.log(`✓ ${filePath} (${changes} imports updated)`);
    return changes;
  }
  
  return 0;
}

async function main() {
  const srcDir = join(__dirname, '../src');
  const testsDir = join(__dirname, '../tests');
  
  console.log('Finding TypeScript files...');
  const srcFiles = await getAllTsFiles(srcDir);
  const testFiles = await getAllTsFiles(testsDir);
  const allFiles = [...srcFiles, ...testFiles];
  
  console.log(`Found ${allFiles.length} TypeScript files\n`);
  
  let totalChanges = 0;
  for (const file of allFiles) {
    totalChanges += await processFile(file);
  }
  
  console.log(`\n✅ Complete! Updated ${totalChanges} import statements in ${allFiles.length} files.`);
}

main().catch(err => {
  console.error('Error:', err);
  process.exit(1);
});
