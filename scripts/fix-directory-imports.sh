#!/bin/bash
# Fix directory imports to use explicit /index.js

echo "Fixing directory imports..."

# List of directories that have index.ts files
DIRS=(
  "composition"
  "interfaces"
  "types"
  "errors"
  "config"
  "infrastructure"
  "core"
  "tracing"
  "plugins"
  "agent"
  "tools"
  "mcp"
)

for dir in "${DIRS[@]}"; do
  echo "Fixing imports for: $dir"
  
  # Fix single-quoted imports: from './dir.js' -> from './dir/index.js'
  find src tests -type f -name "*.ts" -exec perl -i -pe "s{from '\./${dir}\.js'}{from './${dir}/index.js'}g" {} \;
  find src tests -type f -name "*.ts" -exec perl -i -pe "s{from '\.\./\.\./${dir}\.js'}{from '../../${dir}/index.js'}g" {} \;
  find src tests -type f -name "*.ts" -exec perl -i -pe "s{from '\.\./\.\./\.\./${dir}\.js'}{from '../../../${dir}/index.js'}g" {} \;
  find src tests -type f -name "*.ts" -exec perl -i -pe "s{from '\.\./\.\.\./${dir}\.js'}{from '../../../${dir}/index.js'}g" {} \;
  find src tests -type f -name "*.ts" -exec perl -i -pe "s{from '\.\./\.\./../${dir}\.js'}{from '../../../../${dir}/index.js'}g" {} \;
  
  # Also fix any remaining relative path patterns
  find src tests -type f -name "*.ts" -exec perl -i -pe "s{from '(\.\./)+${dir}\.js'}{from '\$1${dir}/index.js'}g" {} \;
  find src tests -type f -name "*.ts" -exec perl -i -pe "s{from '\./${dir}\.js'}{from './${dir}/index.js'}g" {} \;
done

echo "✅ Done!"
