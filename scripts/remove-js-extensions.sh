#!/bin/bash
# Remove .js extensions from imports for bundler moduleResolution

set -e

echo "🔧 Removing .js extensions from imports..."

# Find all .ts files and remove .js extensions from imports
find src -name "*.ts" -type f | while read -r file; do
  # Remove .js from import/export statements
  sed -i "s/from '\(\.\.\/[^']*\)\.js'/from '\1'/g" "$file"
  sed -i 's/from "\(\.\.\/[^"]*\)\.js"/from "\1"/g' "$file"
  sed -i "s/from '\(\.\/[^']*\)\.js'/from '\1'/g" "$file"
  sed -i 's/from "\(\.\/[^"]*\)\.js"/from "\1"/g' "$file"
  
  # Remove /index.js from directory imports
  sed -i "s/from '\(\.\.\/[^']*\)\/index\.js'/from '\1'/g" "$file"
  sed -i 's/from "\(\.\.\/[^"]*\)\/index\.js"/from "\1"/g' "$file"
  sed -i "s/from '\(\.\/[^']*\)\/index\.js'/from '\1'/g" "$file"
  sed -i 's/from "\(\.\/[^"]*\)\/index\.js"/from "\1"/g' "$file"
done

# Do the same for test files
find tests -name "*.ts" -type f 2>/dev/null | while read -r file; do
  sed -i "s/from '\(\.\.\/[^']*\)\.js'/from '\1'/g" "$file"
  sed -i 's/from "\(\.\.\/[^"]*\)\.js"/from "\1"/g' "$file"
  sed -i "s/from '\(\.\/[^']*\)\.js'/from '\1'/g" "$file"
  sed -i 's/from "\(\.\/[^"]*\)\.js"/from "\1"/g' "$file"
  
  sed -i "s/from '\(\.\.\/[^']*\)\/index\.js'/from '\1'/g" "$file"
  sed -i 's/from "\(\.\.\/[^"]*\)\/index\.js"/from "\1"/g' "$file"
  sed -i "s/from '\(\.\/[^']*\)\/index\.js'/from '\1'/g" "$file"
  sed -i 's/from "\(\.\/[^"]*\)\/index\.js"/from "\1"/g' "$file"
done

echo "✅ .js extensions removed!"
echo "   Files processed: $(find src tests -name "*.ts" -type f 2>/dev/null | wc -l)"
