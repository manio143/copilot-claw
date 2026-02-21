#!/bin/bash
# Script to add .js extensions to relative imports in TypeScript files

echo "Adding .js extensions to imports..."

# Find all .ts files in src/ and tests/, excluding node_modules and dist
find src tests -type f -name "*.ts" 2>/dev/null | while read -r file; do
  # Check if file exists and is readable
  if [ ! -r "$file" ]; then
    continue
  fi
  
  # Use perl to add .js extensions to relative imports
  # This handles:
  # - import { X } from './path' -> import { X } from './path.js'
  # - import X from '../path' -> import X from '../path.js'
  # - export { X } from './path' -> export { X } from './path.js'
  # - export * from './path' -> export * from './path.js'
  
  perl -i -pe 's{from\s+(["'\''])(\.\./[^"'\'']+|\.\/[^"'\'']+)\1}{from $1$2.js$1}g unless /\.js["'\'']/' "$file"
  
  # Count changes
  if [ $? -eq 0 ]; then
    echo "✓ $file"
  fi
done

echo ""
echo "✅ Done! All imports updated."
