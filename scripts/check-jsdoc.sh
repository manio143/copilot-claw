#!/bin/bash

# Script to check for missing JSDoc on public exports
# Looks for exports not preceded by /** comment

set -euo pipefail

TARGET_DIRS="src/plugins src/agent src/mcp src/tools src/composition src/tracing"
MISSING=0

echo "Checking JSDoc coverage in: $TARGET_DIRS"
echo ""

for dir in $TARGET_DIRS; do
  # Find all TypeScript files (not tests)
  while IFS= read -r file; do
    # Look for exports not preceded by JSDoc
    # Pattern: no /** on previous line, then export on current line
    if grep -Pzo '(?<!/\*\*[^*]*\*/)\n\s*export (class|interface|function|const|enum|type)' "$file" > /dev/null 2>&1; then
      echo "❌ Missing JSDoc: $file"
      # Show the lines
      grep -B1 -n "^\s*export \(class\|interface\|function\|const\|enum\|type\)" "$file" | grep -A1 -v "^\s*/\*\*" | head -20
      MISSING=$((MISSING + 1))
    fi
  done < <(find "$dir" -name "*.ts" -not -name "*.test.ts" -type f 2>/dev/null || true)
done

echo ""
if [ $MISSING -eq 0 ]; then
  echo "✅ All public exports have JSDoc!"
  exit 0
else
  echo "⚠️  Found $MISSING files with missing JSDoc"
  exit 1
fi
