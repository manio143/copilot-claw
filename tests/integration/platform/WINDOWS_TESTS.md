# Windows Testing Guide for Platform Abstraction Layer

**PBI:** 1.1 - Platform Abstraction Layer  
**Date:** 2026-02-20  
**Status:** Ready for Windows Testing

---

## Overview

The Platform Abstraction Layer has been implemented and tested on Linux. This document describes the Windows-specific tests that need to be validated on a Windows machine to ensure full cross-platform compatibility.

---

## Prerequisites

### Software Requirements
- **Windows:** Windows 10 or Windows 11
- **Node.js:** v18 or v20 LTS
- **Git:** Git for Windows
- **PowerShell:** v5.1 or later (or Windows Terminal)

### Repository Setup
```powershell
git clone <repository-url>
cd openclaw-lite
npm install
```

---

## Test Execution

### 1. Build Verification
```powershell
npm run build
```
**Expected:** ✅ Zero errors

### 2. Type Check
```powershell
npm run type-check
```
**Expected:** ✅ Zero type errors

### 3. Unit Tests
```powershell
npm test
```
**Expected:** ✅ All tests passing (900+ tests)

### 4. Integration Tests - Platform Specific
```powershell
npm test -- platform.test.ts
```
**Expected:** ✅ All platform integration tests passing

---

## Windows-Specific Tests to Verify

### Platform Detection
**Test:** `Platform › isWindows()`
- ✅ Should return `true` on Windows
- ✅ `getOS()` should return `'windows'`
- ✅ `getShell()` should return `'cmd.exe'`
- ✅ `getPathSeparator()` should return `';'`

**Manual Verification:**
```powershell
node -e "const { Platform } = require('./dist/core/infrastructure/Platform'); const p = new Platform(); console.log('Windows:', p.isWindows()); console.log('Shell:', p.getShell()); console.log('Separator:', p.getPathSeparator());"
```
**Expected Output:**
```
Windows: true
Shell: cmd.exe
Separator: ;
```

---

### PlatformPaths - Windows Directories
**Test:** `PlatformPaths › getConfigDir()`
- ✅ Should return `%APPDATA%\openclaw-lite`
- ✅ Example: `C:\Users\YourName\AppData\Roaming\openclaw-lite`

**Test:** `PlatformPaths › getDataDir()`
- ✅ Should return `%LOCALAPPDATA%\openclaw-lite`
- ✅ Example: `C:\Users\YourName\AppData\Local\openclaw-lite`

**Test:** `PlatformPaths › getWorkspaceDir()`
- ✅ Should return `%USERPROFILE%\Documents\workspace`
- ✅ Example: `C:\Users\YourName\Documents\workspace`

**Test:** `PlatformPaths › getTempDir()`
- ✅ Should return `%TEMP%\openclaw-lite`
- ✅ Example: `C:\Users\YourName\AppData\Local\Temp\openclaw-lite`

**Manual Verification:**
```powershell
node -e "const { Platform } = require('./dist/core/infrastructure/Platform'); const { PlatformPaths } = require('./dist/core/infrastructure/PlatformPaths'); const platform = new Platform(); const paths = new PlatformPaths(platform); console.log('Config:', paths.getConfigDir()); console.log('Data:', paths.getDataDir()); console.log('Workspace:', paths.getWorkspaceDir()); console.log('Temp:', paths.getTempDir());"
```

**Expected:** All paths should be valid Windows paths with backslashes.

---

### PlatformPaths - Directory Creation
**Test:** `PlatformPaths › ensureDirectories()`
- ✅ All directories created successfully
- ✅ Directories use correct Windows paths
- ✅ Can write files to created directories

**Manual Verification:**
```powershell
node -e "const { Platform } = require('./dist/core/infrastructure/Platform'); const { PlatformPaths } = require('./dist/core/infrastructure/PlatformPaths'); const platform = new Platform(); const paths = new PlatformPaths(platform); paths.ensureDirectories().then(() => console.log('Directories created at:', paths.getConfigDir()));"

# Then check if directories exist:
dir $env:APPDATA\openclaw-lite
dir $env:LOCALAPPDATA\openclaw-lite
dir $env:USERPROFILE\Documents\workspace
```

**Expected:** All directories should exist.

---

### ProcessManager - Windows Process Spawning
**Test:** `ProcessManager › spawn()`
- ✅ Can spawn Windows processes (e.g., `node.exe`, `cmd.exe`)
- ✅ `shell: true` option works correctly
- ✅ Can execute `.bat` and `.cmd` files
- ✅ `windowsHide: true` prevents console window popup

**Test:** `ProcessManager › kill()`
- ✅ Can kill processes using `taskkill`
- ✅ Handles process trees correctly (`/T` flag)
- ✅ Force kill works (`/F` flag)

**Test:** `ProcessManager › killGracefully()`
- ✅ Tries graceful shutdown first (taskkill without `/F`)
- ✅ Falls back to force kill after timeout
- ✅ Handles non-existent processes gracefully

**Manual Verification:**
```powershell
node -e "const { Platform } = require('./dist/core/infrastructure/Platform'); const { ProcessManager } = require('./dist/core/infrastructure/ProcessManager'); const platform = new Platform(); const pm = new ProcessManager(platform); const child = pm.spawn('node', ['--version']); child.stdout.on('data', (data) => console.log('Node version:', data.toString())); child.on('exit', () => console.log('Process exited'));"
```

**Expected:** Should print Node.js version and exit cleanly.

---

### CopilotCLI - Windows Binary Discovery
**Test:** `CopilotCLI › getBinaryName()`
- ✅ Returns `'copilot-cli.exe'` on Windows

**Test:** `CopilotCLI › findCLI()`
- ✅ Searches common Windows locations:
  - `%LOCALAPPDATA%\Programs\GitHub Copilot CLI`
  - `%PROGRAMFILES%\GitHub Copilot CLI`
  - `%PROGRAMFILES(X86)%\GitHub Copilot CLI`
- ✅ Searches PATH with correct separator (`;`)

**Manual Verification (if Copilot CLI installed):**
```powershell
node -e "const { Platform } = require('./dist/core/infrastructure/Platform'); const { CopilotCLI } = require('./dist/core/infrastructure/CopilotCLI'); const platform = new Platform(); const cli = new CopilotCLI(platform); try { const path = cli.findCLI(); console.log('CLI found at:', path); } catch (e) { console.log('CLI not found (expected if not installed):', e.message); }"
```

**Expected:** Either finds CLI or reports "not found" with helpful error message.

---

## Known Windows-Specific Issues to Watch For

### Issue 1: Backslash Escaping
**Problem:** Windows paths use backslashes which need escaping in JavaScript strings.
**Mitigation:** All path operations use `path.join()` and `path.resolve()`.
**Verify:** No hard-coded path strings with `\\` or `/`.

### Issue 2: Case Sensitivity
**Problem:** Windows filesystem is case-insensitive, Linux is case-sensitive.
**Mitigation:** All file operations use exact case from variables.
**Verify:** File access works consistently.

### Issue 3: Line Endings
**Problem:** Windows uses `\r\n` (CRLF), Linux uses `\n` (LF).
**Mitigation:** Git configured with `core.autocrlf=true` in .gitattributes.
**Verify:** Checked out files have correct line endings.

### Issue 4: Environment Variables
**Problem:** Windows environment variable syntax: `%VAR%` vs Linux: `$VAR`.
**Mitigation:** All env var access uses `process.env.VAR`.
**Verify:** All tests pass with Windows env vars.

### Issue 5: Command Extensions
**Problem:** Windows executables need `.exe` extension.
**Mitigation:** `getCLIBinaryName()` appends `.exe` on Windows.
**Verify:** CLI discovery finds `copilot-cli.exe`.

### Issue 6: Process Signals
**Problem:** Windows doesn't support POSIX signals (SIGTERM, SIGKILL).
**Mitigation:** ProcessManager uses `taskkill` on Windows.
**Verify:** Process killing works via taskkill.

### Issue 7: Console Window Popup
**Problem:** Spawning child processes may show console windows.
**Mitigation:** `windowsHide: true` option in spawn.
**Verify:** No console windows appear during tests.

---

## Regression Tests

After making any changes, run full test suite:

```powershell
# Clean build
npm run clean
npm run build

# Full test suite
npm test

# Check for Windows-specific failures
npm test -- --verbose | Select-String -Pattern "FAIL\|error"
```

---

## Reporting Results

When testing on Windows, please report:

1. **Environment:**
   - Windows version (10/11)
   - Node.js version
   - PowerShell version

2. **Test Results:**
   - Build status (✅ or ❌)
   - Test pass rate (e.g., "901/901 passing")
   - Any failures with error messages

3. **Manual Verification:**
   - Screenshot of directory creation
   - Output of path verification commands
   - Any unexpected behavior

4. **Issues Found:**
   - Description of issue
   - Steps to reproduce
   - Expected vs actual behavior

---

## Success Criteria

✅ All unit tests pass (900+ tests)
✅ All integration tests pass
✅ Build completes with zero errors
✅ Type check passes with zero errors
✅ Lint passes (with only pre-existing warnings)
✅ Platform detection returns `'windows'`
✅ Paths use Windows-style backslashes
✅ Directories created in correct AppData locations
✅ Process spawning and killing work correctly
✅ CLI discovery searches Windows locations

---

## Troubleshooting

### Tests Hang on Process Kill
**Cause:** taskkill command not found or insufficient permissions.
**Solution:** Ensure running in standard PowerShell (not Git Bash).

### Paths Not Found
**Cause:** Environment variables not set correctly.
**Solution:** Check `$env:APPDATA`, `$env:LOCALAPPDATA`, `$env:USERPROFILE` exist.

### Permission Errors
**Cause:** Antivirus or Windows Defender blocking file operations.
**Solution:** Add openclaw-lite directory to exclusions temporarily.

---

## Next Steps After Windows Testing

1. **Document Results:** Create `WINDOWS_TEST_RESULTS.md` with findings
2. **Fix Issues:** Address any Windows-specific bugs discovered
3. **Update CI:** Add Windows to GitHub Actions matrix
4. **Integration:** Merge once both Linux and Windows tests pass

---

## Contact

**Questions or Issues?**
- Create an issue in the repository
- Tag with `platform:windows` label
- Include full error output and environment details

---

**Document Version:** 1.0  
**Last Updated:** 2026-02-20  
**Status:** Ready for Windows Validation
