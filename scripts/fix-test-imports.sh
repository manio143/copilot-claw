#!/bin/bash
# Fix remaining directory imports in test files that reference top-level src directories

echo "Fixing test file imports..."

# Fix imports from src/tools.js -> src/tools/index.js
find tests -type f -name "*.ts" -exec perl -i -pe "s{from '(\\.\\./)+src/tools\\.js'}{from '\${1}src/tools/index.js'}g" {} \;

# Fix imports from src/plugins.js -> src/plugins/index.js
find tests -type f -name "*.ts" -exec perl -i -pe "s{from '(\\.\\./)+src/plugins\\.js'}{from '\${1}src/plugins/index.js'}g" {} \;

# Fix imports from src/core.js -> src/core/index.js
find tests -type f -name "*.ts" -exec perl -i -pe "s{from '(\\.\\./)+src/core\\.js'}{from '\${1}src/core/index.js'}g" {} \;

# Fix imports from src/agent.js -> src/agent/index.js
find tests -type f -name "*.ts" -exec perl -i -pe "s{from '(\\.\\./)+src/agent\\.js'}{from '\${1}src/agent/index.js'}g" {} \;

# Fix imports from src/composition.js -> src/composition/index.js
find tests -type f -name "*.ts" -exec perl -i -pe "s{from '(\\.\\./)+src/composition\\.js'}{from '\${1}src/composition/index.js'}g" {} \;

# Fix imports from helpers.js -> helpers/index.js
find tests -type f -name "*.ts" -exec perl -i -pe "s{from '(\\.\\./)+helpers\\.js'}{from '\${1}helpers/index.js'}g" {} \;

echo "✅ Test imports fixed!"
