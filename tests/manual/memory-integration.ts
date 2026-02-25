/**
 * Manual integration test: Memory system end-to-end
 * 
 * Tests indexing → search → access tracking → GC promotion/collection
 * without needing Copilot SDK (runs directly against DuckDB + local embeddings).
 * 
 * Run: npx tsx tests/manual/memory-integration.ts
 */

/* eslint-disable no-console, @typescript-eslint/explicit-function-return-type */

import * as path from 'path';
import * as fs from 'fs/promises';
import * as os from 'os';
import { DuckDBConnection } from '../../src/memory/database/DuckDBConnection.js';
import { DatabasePath } from '../../src/memory/database/DatabasePath.js';
import { SchemaManager } from '../../src/memory/database/SchemaManager.js';
import { MemoryIndexer } from '../../src/memory/indexing/MemoryIndexer.js';
import { MemorySearch } from '../../src/memory/search/MemorySearch.js';
import { MemoryGC, TierStats } from '../../src/memory/gc/MemoryGC.js';
import { ILogger } from '../../src/core/interfaces/ILogger.js';

const logger: ILogger = {
  debug: () => {},
  info: (msg: string, meta?: unknown) => console.log(`  [INFO] ${msg}`, meta ? JSON.stringify(meta) : ''),
  warn: (msg: string, meta?: unknown) => console.log(`  [WARN] ${msg}`, meta ? JSON.stringify(meta) : ''),
  error: (msg: string, err?: unknown) => console.error(`  [ERROR] ${msg}`, err),
};

// Helpers
function banner(text: string) {
  console.log(`\n${'='.repeat(60)}`);
  console.log(`  ${text}`);
  console.log('='.repeat(60));
}

function check(label: string, condition: boolean) {
  console.log(`  ${condition ? '✅' : '❌'} ${label}`);
  if (!condition) process.exitCode = 1;
}

async function main() {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ocl-mem-test-'));
  const dbDir = path.join(tempDir, 'data');
  await fs.mkdir(dbDir, { recursive: true });

  // Create mock platform paths
  const mockPaths = {
    getDataDir: () => dbDir,
    getConfigDir: () => dbDir,
    getWorkspaceDir: () => tempDir,
    getCacheDir: () => dbDir,
    getLogsDir: () => dbDir,
  };

  const dbPath = new DatabasePath(mockPaths);
  const db = new DuckDBConnection(dbPath, logger);

  try {
    // ── 1. Database Setup ──
    banner('1. Database & Schema Setup');
    await db.open();
    const schema = new SchemaManager(db, logger);
    await schema.initialize();
    const version = await schema.getSchemaVersion();
    check(`Schema version is 2`, version === 2);
    const integrity = await schema.verifyIntegrity();
    check(`Schema integrity valid`, integrity.valid);

    // ── 2. Create test memory files ──
    banner('2. Creating Test Memory Files');
    
    const memoryMd = path.join(tempDir, 'MEMORY.md');
    await fs.writeFile(memoryMd, `# Memory

## Key Decisions
- We chose DuckDB for embedded vector storage
- TypeScript for the agent framework
- Generational GC model for memory management

## Architecture
- Vertical Slice + DIP pattern
- Functional Core / Imperative Shell
- Result type for error handling

## People
- Marian is the project lead
- Uses GitHub Copilot Enterprise
`);

    const dailyMd = path.join(tempDir, '2026-02-23.md');
    await fs.writeFile(dailyMd, `# 2026-02-23

## Session 7 — Generational Memory
- Implemented three-tier memory system
- Schema migration v1 to v2
- Added MemoryGC with minor and major collection
- DuckDB gotcha: BigInt from COUNT needs Number() wrapping
- RelevanceScorer now tier-aware

## Bug Fixes
- Fixed NULL comparison in SQL (COALESCE needed)
- Fixed EXTRACT vs DATEDIFF for date arithmetic in DuckDB
`);

    const oldDailyMd = path.join(tempDir, '2026-02-20.md');
    await fs.writeFile(oldDailyMd, `# 2026-02-20

## Session 1 — Initial Setup
- Set up project scaffolding
- Installed DuckDB and configured schema
- This is old content that should eventually be collected
`);
    console.log('  Created: MEMORY.md, 2026-02-23.md, 2026-02-20.md');

    // ── 3. Indexing ──
    banner('3. File Indexing (without embeddings — testing storage path)');
    const indexer = new MemoryIndexer(db, null, logger);

    const r1 = await indexer.indexFile(memoryMd, { generateEmbeddings: false });
    check(`MEMORY.md indexed: ${r1.chunksCreated} chunks`, r1.chunksCreated > 0);

    const r2 = await indexer.indexFile(dailyMd, { generateEmbeddings: false });
    check(`2026-02-23.md indexed: ${r2.chunksCreated} chunks`, r2.chunksCreated > 0);

    const r3 = await indexer.indexFile(oldDailyMd, { generateEmbeddings: false });
    check(`2026-02-20.md indexed: ${r3.chunksCreated} chunks`, r3.chunksCreated > 0);

    const totalChunks = await indexer.getChunkCount();
    console.log(`  Total chunks in DB: ${totalChunks}`);

    // ── 4. Verify tier assignment on fresh index ──
    banner('4. Tier Assignment Check');
    const tiers = await db.all<{ source: string; tier: number }>(
      'SELECT DISTINCT source, tier FROM memory_chunks ORDER BY source'
    );
    for (const t of tiers) {
      console.log(`  ${t.source}: tier ${t.tier}`);
    }
    // Fresh indexed chunks should all be tier 0 (indexer doesn't set tier)
    // Only migration auto-classifies existing data
    check(`All freshly indexed chunks start at tier 0`, tiers.every(t => t.tier === 0));

    // ── 5. Semantic Search ──
    banner('5. Search (keyword — no embeddings available)');
    const search = new MemorySearch(db, null, logger);

    const resp1 = await search.search({ query: 'DuckDB', minScore: 0.0 });
    console.log(`  Query "DuckDB": ${resp1.results.length} results (method: ${resp1.method})`);
    if (resp1.results.length > 0) {
      console.log(`    Top result: score=${resp1.results[0].score}, source=${resp1.results[0].sourceRef}`);
      console.log(`    Content preview: ${resp1.results[0].content.substring(0, 80)}...`);
    }
    check(`Found results for "DuckDB"`, resp1.results.length > 0);

    const resp2 = await search.search({ query: 'generational memory', minScore: 0.0 });
    console.log(`  Query "generational memory": ${resp2.results.length} results`);
    if (resp2.results.length > 0) {
      console.log(`    Top result: score=${resp2.results[0].score}, source=${resp2.results[0].sourceRef}`);
    }
    check(`Found results for "generational memory"`, resp2.results.length > 0);

    const resp3 = await search.search({ query: 'xyznonexistent', minScore: 0.0 });
    console.log(`  Query "xyznonexistent": ${resp3.results.length} results`);
    check(`No results for nonsense query`, resp3.results.length === 0);

    // ── 6. Access Tracking ──
    banner('6. Access Tracking');
    
    // Search again to increment access counts
    await search.search({ query: 'DuckDB', minScore: 0.0 });
    await search.search({ query: 'DuckDB', minScore: 0.0 });
    
    // Small delay for fire-and-forget updates
    await new Promise(r => setTimeout(r, 200));
    
    const accessed = await db.all<{ id: string; access_count: number; source: string }>(
      'SELECT id, access_count, source FROM memory_chunks WHERE access_count > 0 ORDER BY access_count DESC LIMIT 5'
    );
    console.log(`  Chunks with access_count > 0: ${accessed.length}`);
    for (const a of accessed) {
      console.log(`    ${a.source}: access_count=${a.access_count}`);
    }
    check(`Some chunks have been accessed`, accessed.length > 0);

    // ── 7. GC Operations ──
    banner('7. Generational GC');
    const gc = new MemoryGC(db, logger);

    // Stats before GC
    const statsBefore = await gc.getStats();
    console.log('  Stats before GC:');
    for (const s of statsBefore) {
      console.log(`    Gen ${s.tier}: ${s.count} chunks, avg access=${s.avgAccessCount}, avg importance=${s.avgImportance}`);
    }

    // Minor GC — nothing should be collected (too recent)
    const minorResult = await gc.minorGC();
    console.log(`  Minor GC: promoted=${minorResult.promoted}, removed=${minorResult.removed}`);
    check(`Minor GC ran without errors`, true);

    // Major GC — nothing should happen (all Gen 0)
    const majorResult = await gc.majorGC();
    console.log(`  Major GC: promoted=${majorResult.promoted}, demoted=${majorResult.demoted}, removed=${majorResult.removed}`);
    check(`Major GC ran without errors`, true);

    // ── 8. Simulate promotion scenario ──
    banner('8. Simulated Promotion');
    
    // Manually set a chunk to have many accesses (simulating heavy use)
    const hotChunk = await db.get<{ id: string }>('SELECT id FROM memory_chunks LIMIT 1');
    if (hotChunk) {
      await db.run(
        `UPDATE memory_chunks 
         SET access_count = 5, last_accessed_at = CURRENT_TIMESTAMP 
         WHERE id = ?`,
        hotChunk.id
      );
      
      const minor2 = await gc.minorGC();
      console.log(`  After setting access_count=5: promoted=${minor2.promoted}`);
      
      const promoted = await db.get<{ tier: number }>(
        'SELECT tier FROM memory_chunks WHERE id = ?', hotChunk.id
      );
      check(`Hot chunk promoted to Gen 1`, promoted?.tier === 1);
      
      // Now set it to 10+ accesses and run major GC
      await db.run(
        `UPDATE memory_chunks SET access_count = 12 WHERE id = ?`,
        hotChunk.id
      );
      const major2 = await gc.majorGC();
      console.log(`  After setting access_count=12: promoted=${major2.promoted}`);
      
      const promoted2 = await db.get<{ tier: number }>(
        'SELECT tier FROM memory_chunks WHERE id = ?', hotChunk.id
      );
      check(`Veteran chunk promoted to Gen 2`, promoted2?.tier === 2);
    }

    // ── 9. Final stats ──
    banner('9. Final State');
    const statsAfter = await gc.getStats();
    for (const s of statsAfter) {
      console.log(`  Gen ${s.tier}: ${s.count} chunks, avg access=${s.avgAccessCount}`);
    }
    
    const finalCount = await indexer.getChunkCount();
    check(`Total chunks intact: ${finalCount}`, Number(finalCount) === Number(totalChunks));
    
    const indexed = await indexer.getIndexedFiles();
    console.log('  Indexed files:');
    for (const f of indexed) {
      console.log(`    ${f.source}: ${f.chunkCount} chunks`);
    }

    banner('Test Complete');

  } finally {
    await db.close();
    await fs.rm(tempDir, { recursive: true, force: true });
  }
}

main().catch(err => {
  console.error('Fatal error:', err);
  process.exit(1);
});
