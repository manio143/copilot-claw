# Deployment Guide

## Overview

This guide covers deploying OpenClaw Lite to production environments, including installation, configuration, monitoring, and troubleshooting.

**Target Audience:** DevOps engineers, system administrators, production deployment teams

---

## System Requirements

### Minimum Requirements

| Component | Requirement |
|-----------|-------------|
| **OS** | Linux (Ubuntu 20.04+, Debian 11+, RHEL 8+) or Windows Server 2019+ |
| **Node.js** | v18.0.0 or higher (v20+ recommended) |
| **Memory** | 512MB RAM minimum, 2GB+ recommended |
| **CPU** | 1 core minimum, 2+ cores recommended |
| **Disk** | 1GB for application + logs/traces |
| **Network** | Outbound HTTPS (443) for GitHub Copilot SDK |

### Recommended Production Specs

| Component | Recommendation |
|-----------|----------------|
| **OS** | Ubuntu 22.04 LTS or RHEL 9 |
| **Node.js** | v20 LTS |
| **Memory** | 4GB RAM |
| **CPU** | 4 cores |
| **Disk** | 10GB SSD (application + logs + traces + plugins) |
| **Network** | Low-latency connection to GitHub Copilot API |

### Dependencies

**Required:**
- Node.js (18+)
- npm (8+)

**Optional:**
- PM2 (for process management)
- systemd (for service management on Linux)
- Docker (for containerized deployment)

---

## Installation

### 1. Clone Repository

```bash
# Clone the repository
git clone https://github.com/your-org/openclaw-lite.git
cd openclaw-lite

# Checkout stable release
git checkout v0.1.0
```

### 2. Install Dependencies

```bash
# Install npm dependencies
npm ci --production

# Or for development:
npm install
```

### 3. Build Application

```bash
# Build TypeScript to JavaScript
npm run build

# Verify build succeeded
ls -la dist/
```

### 4. Run Initial Health Check

```bash
# Test basic functionality
npm start -- --version

# Test configuration loading
npm start -- config validate
```

---

## Configuration

### 1. Create Configuration Directory

```bash
# Linux
mkdir -p ~/.openclaw-lite
cp config/default.config.json ~/.openclaw-lite/config.json

# Windows (PowerShell)
New-Item -ItemType Directory -Force -Path $env:APPDATA\openclaw-lite
Copy-Item config\default.config.json $env:APPDATA\openclaw-lite\config.json
```

### 2. Production Configuration

**Recommended Production Settings:**

```json
{
  "logging": {
    "level": "info",
    "file": "{DATA_DIR}/logs/openclaw-production.log"
  },
  
  "agent": {
    "model": {
      "defaultModel": "gpt-5",
      "temperature": 0.7,
      "maxTokens": 4096
    }
  },
  
  "plugins": {
    "searchPaths": ["{SKILLS_DIR}"],
    "autoDiscover": true,
    "hotReload": {
      "enabled": false
    }
  },
  
  "tracing": {
    "enabled": true,
    "outputDir": "{TRACES_DIR}",
    "serviceName": "openclaw-lite-production",
    "samplingRate": 0.1
  }
}
```

**⚠️ Key Production Settings:**
- `logging.level`: `"info"` (not debug - reduces log volume)
- `logging.file`: Specify log file path for persistence
- `plugins.hotReload.enabled`: `false` (stability over convenience)
- `tracing.samplingRate`: `0.1` (10% sampling reduces overhead from 43% to ~4%)

### 3. Environment Variables

**Configuration via Environment Variables:**

```bash
# Override log level
export OPENCLAW_LOGGING_LEVEL=info

# Override tracing sampling
export OPENCLAW_TRACING_SAMPLING_RATE=0.1

# Override default model
export OPENCLAW_AGENT_MODEL_DEFAULT_MODEL=claude-sonnet-4.5

# Disable tracing entirely
export OPENCLAW_TRACING_ENABLED=false
```

**Environment Variable Naming Convention:**
- Prefix: `OPENCLAW_`
- Nested paths: Use underscores (e.g., `AGENT_MODEL_DEFAULT_MODEL`)
- camelCase → SNAKE_CASE (e.g., `defaultModel` → `DEFAULT_MODEL`)

### 4. Secrets Management

**⚠️ Never commit secrets to config files!**

**Recommended:** Use environment variables for sensitive data:

```bash
# GitHub Copilot credentials (if required)
export GITHUB_TOKEN=ghp_xxxxxxxxxxxxx

# MCP server credentials
export MCP_SERVER_API_KEY=sk_xxxxxxxxxxxxx
```

**For Production:** Use secret management tools:
- **AWS:** AWS Secrets Manager
- **Azure:** Azure Key Vault
- **Kubernetes:** Kubernetes Secrets
- **HashiCorp:** Vault

---

## Running in Production

### Option 1: PM2 Process Manager (Recommended)

**Install PM2:**

```bash
npm install -g pm2
```

**Create PM2 Ecosystem File:**

`ecosystem.config.js`:

```javascript
module.exports = {
  apps: [{
    name: 'openclaw-lite',
    script: './dist/cli/index.js',
    args: 'start',
    instances: 1,
    autorestart: true,
    watch: false,
    max_memory_restart: '1G',
    env: {
      NODE_ENV: 'production',
      OPENCLAW_LOGGING_LEVEL: 'info',
      OPENCLAW_TRACING_SAMPLING_RATE: '0.1'
    },
    error_file: '/var/log/openclaw/error.log',
    out_file: '/var/log/openclaw/out.log',
    log_date_format: 'YYYY-MM-DD HH:mm:ss Z'
  }]
};
```

**Start with PM2:**

```bash
# Start application
pm2 start ecosystem.config.js

# Check status
pm2 status

# View logs
pm2 logs openclaw-lite

# Monitor resources
pm2 monit

# Auto-start on reboot
pm2 startup
pm2 save
```

**PM2 Management Commands:**

```bash
# Restart application
pm2 restart openclaw-lite

# Stop application
pm2 stop openclaw-lite

# Delete from PM2
pm2 delete openclaw-lite

# Reload configuration
pm2 reload ecosystem.config.js
```

### Option 2: systemd Service (Linux)

**Create systemd Service File:**

`/etc/systemd/system/openclaw-lite.service`:

```ini
[Unit]
Description=OpenClaw Lite AI Agent
After=network.target

[Service]
Type=simple
User=openclaw
Group=openclaw
WorkingDirectory=/opt/openclaw-lite
ExecStart=/usr/bin/node /opt/openclaw-lite/dist/cli/index.js start
Restart=on-failure
RestartSec=10
StandardOutput=append:/var/log/openclaw/output.log
StandardError=append:/var/log/openclaw/error.log

# Environment variables
Environment=NODE_ENV=production
Environment=OPENCLAW_LOGGING_LEVEL=info
Environment=OPENCLAW_TRACING_SAMPLING_RATE=0.1

# Security hardening
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=/var/lib/openclaw /var/log/openclaw

[Install]
WantedBy=multi-user.target
```

**Enable and Start Service:**

```bash
# Create user for service
sudo useradd -r -s /bin/false openclaw

# Create directories
sudo mkdir -p /opt/openclaw-lite /var/lib/openclaw /var/log/openclaw
sudo chown -R openclaw:openclaw /var/lib/openclaw /var/log/openclaw

# Reload systemd
sudo systemctl daemon-reload

# Enable service (start on boot)
sudo systemctl enable openclaw-lite

# Start service
sudo systemctl start openclaw-lite

# Check status
sudo systemctl status openclaw-lite

# View logs
sudo journalctl -u openclaw-lite -f
```

**systemd Management Commands:**

```bash
# Start service
sudo systemctl start openclaw-lite

# Stop service
sudo systemctl stop openclaw-lite

# Restart service
sudo systemctl restart openclaw-lite

# Reload configuration
sudo systemctl daemon-reload
sudo systemctl restart openclaw-lite

# Check logs
sudo journalctl -u openclaw-lite --since "1 hour ago"
```

### Option 3: Docker Container

**Dockerfile:**

```dockerfile
FROM node:20-alpine

# Install dependencies
RUN apk add --no-cache git

# Create app directory
WORKDIR /app

# Copy package files
COPY package*.json ./

# Install dependencies
RUN npm ci --production

# Copy source code
COPY . .

# Build application
RUN npm run build

# Create non-root user
RUN addgroup -g 1001 openclaw && \
    adduser -D -u 1001 -G openclaw openclaw && \
    chown -R openclaw:openclaw /app

# Switch to non-root user
USER openclaw

# Expose ports (if needed)
# EXPOSE 3000

# Start application
CMD ["node", "dist/cli/index.js", "start"]
```

**Build and Run:**

```bash
# Build image
docker build -t openclaw-lite:0.1.0 .

# Run container
docker run -d \
  --name openclaw-lite \
  --restart unless-stopped \
  -v /var/lib/openclaw:/app/.openclaw-lite \
  -e OPENCLAW_LOGGING_LEVEL=info \
  -e OPENCLAW_TRACING_SAMPLING_RATE=0.1 \
  openclaw-lite:0.1.0

# Check logs
docker logs -f openclaw-lite

# Stop container
docker stop openclaw-lite

# Remove container
docker rm openclaw-lite
```

**Docker Compose:**

`docker-compose.yml`:

```yaml
version: '3.8'

services:
  openclaw-lite:
    build: .
    image: openclaw-lite:0.1.0
    container_name: openclaw-lite
    restart: unless-stopped
    volumes:
      - openclaw-data:/app/.openclaw-lite
    environment:
      - NODE_ENV=production
      - OPENCLAW_LOGGING_LEVEL=info
      - OPENCLAW_TRACING_SAMPLING_RATE=0.1
    # ports:
    #   - "3000:3000"
    healthcheck:
      test: ["CMD", "node", "dist/cli/index.js", "--version"]
      interval: 30s
      timeout: 10s
      retries: 3

volumes:
  openclaw-data:
```

**Start with Docker Compose:**

```bash
docker-compose up -d
docker-compose logs -f
docker-compose down
```

---

## Health Checks and Monitoring

### Health Check Endpoints

**CLI Health Check:**

```bash
# Version check (verifies Node.js + application)
npm start -- --version

# Configuration validation
npm start -- config validate

# Plugin discovery test
npm start -- plugins list
```

### Monitoring Metrics

**Key Metrics to Monitor:**

| Metric | Description | Alert Threshold |
|--------|-------------|-----------------|
| **Process Uptime** | Application running time | < 5 minutes (frequent restarts) |
| **Memory Usage** | RSS memory | > 80% of allocated memory |
| **CPU Usage** | CPU utilization | > 80% sustained |
| **Error Rate** | Errors per minute | > 5 errors/min |
| **Plugin Load Time** | Plugin initialization | > 5 seconds |
| **Tool Execution Time** | Tool call latency | > 10 seconds (p95) |
| **Disk Space** | Traces + logs | > 90% full |

### Log Monitoring

**Structured Log Format:**

```json
{
  "level": "info",
  "message": "Plugin loaded successfully",
  "timestamp": "2026-02-21T10:30:00.000Z",
  "context": {
    "pluginId": "weather@1.0.0",
    "duration": 125
  }
}
```

**Key Log Patterns to Monitor:**

```bash
# Errors
grep '"level":"error"' /var/log/openclaw/openclaw-production.log

# Slow operations (>1 second)
jq 'select(.context.duration > 1000)' /var/log/openclaw/openclaw-production.log

# Plugin failures
jq 'select(.message | contains("Plugin") and contains("failed"))' /var/log/openclaw/openclaw-production.log
```

### Trace Monitoring

**Analyze Traces:**

```bash
# Find slow operations
jq 'select(.duration > 1000)' ~/.openclaw-lite/traces/traces-*.jsonl

# Error spans
jq 'select(.status.code == "ERROR")' ~/.openclaw-lite/traces/traces-*.jsonl

# Plugin loading times
jq 'select(.name == "plugin.load") | {plugin: .attributes["plugin.id"], duration: .duration}' \
  ~/.openclaw-lite/traces/traces-*.jsonl
```

---

## Backup and Recovery

### What to Backup

**Critical Data:**
- Configuration files (`~/.openclaw-lite/config.json`)
- Custom plugins (`~/.openclaw-lite/skills/`)
- Logs (optional, for audit trail)
- Traces (optional, for debugging)

**Not Needed:**
- Application code (version controlled)
- Node modules (reinstallable)
- Build artifacts (`dist/`)

### Backup Strategy

**Daily Backup Script:**

```bash
#!/bin/bash
# backup-openclaw.sh

BACKUP_DIR="/backups/openclaw"
TIMESTAMP=$(date +%Y%m%d_%H%M%S)
BACKUP_FILE="openclaw-backup-$TIMESTAMP.tar.gz"

# Create backup
tar -czf "$BACKUP_DIR/$BACKUP_FILE" \
  ~/.openclaw-lite/config.json \
  ~/.openclaw-lite/skills/ \
  ~/.openclaw-lite/data/

# Keep only last 30 days of backups
find "$BACKUP_DIR" -name "openclaw-backup-*.tar.gz" -mtime +30 -delete

echo "Backup completed: $BACKUP_FILE"
```

**Schedule with cron:**

```bash
# Run daily at 2 AM
0 2 * * * /usr/local/bin/backup-openclaw.sh >> /var/log/openclaw/backup.log 2>&1
```

### Recovery Procedure

**Restore from Backup:**

```bash
# Stop application
pm2 stop openclaw-lite  # or: sudo systemctl stop openclaw-lite

# Restore configuration and plugins
tar -xzf /backups/openclaw/openclaw-backup-20260221_020000.tar.gz -C ~/

# Verify configuration
cat ~/.openclaw-lite/config.json

# Restart application
pm2 restart openclaw-lite  # or: sudo systemctl start openclaw-lite

# Verify health
pm2 logs openclaw-lite
```

---

## Troubleshooting

### Issue: Application Won't Start

**Symptoms:**
- Process exits immediately
- PM2/systemd shows "failed" status

**Diagnosis:**

```bash
# Check logs
pm2 logs openclaw-lite --lines 50
# or
sudo journalctl -u openclaw-lite -n 50

# Check configuration
npm start -- config validate

# Check Node.js version
node --version  # Should be 18.0.0+
```

**Solutions:**
1. **Invalid configuration** → Run `config validate`, fix errors
2. **Missing dependencies** → Run `npm ci`
3. **Permission denied** → Check file permissions, user/group ownership
4. **Port already in use** → Change port or kill conflicting process

### Issue: High Memory Usage

**Symptoms:**
- Memory usage >1GB
- Out of memory errors

**Diagnosis:**

```bash
# Check memory usage
pm2 monit
# or
ps aux | grep openclaw

# Check trace file sizes
du -sh ~/.openclaw-lite/traces/
```

**Solutions:**
1. **Trace files growing** → Reduce sampling rate to 5% (`samplingRate: 0.05`)
2. **Too many plugins** → Disable unused plugins
3. **Memory leak** → Restart application, upgrade to latest version

### Issue: Slow Performance

**Symptoms:**
- Tool execution takes >5 seconds
- High CPU usage

**Diagnosis:**

```bash
# Check tracing overhead
jq 'select(.name == "tool.execute") | {tool: .attributes["tool.name"], duration: .duration}' \
  ~/.openclaw-lite/traces/traces-*.jsonl

# Check sampling rate
jq '.tracing.samplingRate' ~/.openclaw-lite/config.json
```

**Solutions:**
1. **Tracing overhead** → Reduce sampling to 10% or lower
2. **Slow plugin** → Profile plugin execution, optimize or disable
3. **Network latency** → Check GitHub Copilot API latency

### Issue: Plugins Not Loading

**Symptoms:**
- `openclaw plugins list` shows no plugins
- Errors: `PLUGIN_DISCOVERY_FAILED`

**Diagnosis:**

```bash
# Check plugin search paths
jq '.plugins.searchPaths' ~/.openclaw-lite/config.json

# Verify plugin directories exist
ls -la ~/.openclaw-lite/skills/

# Check plugin manifest validity
cat ~/.openclaw-lite/skills/weather/skill.json
```

**Solutions:**
1. **Missing search paths** → Add to `plugins.searchPaths` in config
2. **Invalid manifest** → Validate `skill.json` against schema
3. **Permission denied** → Check directory permissions

---

## Security Hardening

### Principle of Least Privilege

**Run as Non-Root User:**

```bash
# Create dedicated user
sudo useradd -r -m -s /bin/bash openclaw

# Set ownership
sudo chown -R openclaw:openclaw /opt/openclaw-lite

# Run as non-root
sudo -u openclaw npm start
```

### File Permissions

**Recommended Permissions:**

```bash
# Application code (read-only)
chmod -R 755 /opt/openclaw-lite

# Configuration (read-only for app user)
chmod 640 ~/.openclaw-lite/config.json

# Logs and traces (writable)
chmod 750 ~/.openclaw-lite/logs
chmod 750 ~/.openclaw-lite/traces
```

### Network Security

**Firewall Rules:**

```bash
# Allow outbound HTTPS (GitHub Copilot API)
sudo ufw allow out 443/tcp

# Block inbound (if not needed)
sudo ufw default deny incoming
sudo ufw default allow outgoing

# Enable firewall
sudo ufw enable
```

### Secrets Management

**⚠️ Do Not:**
- Commit secrets to Git
- Store secrets in config files
- Log secrets

**✅ Do:**
- Use environment variables
- Use secret management tools (Vault, AWS Secrets Manager)
- Rotate secrets regularly
- Audit secret access

---

## Performance Tuning

### Optimize Tracing

**Recommended Settings:**

```json
{
  "tracing": {
    "enabled": true,
    "samplingRate": 0.1
  }
}
```

**Impact:**
- 100% sampling: ~43% overhead
- 10% sampling: ~4-5% overhead ✅ **Recommended**
- 5% sampling: ~2-3% overhead

### Disable Hot-Reload in Production

```json
{
  "plugins": {
    "hotReload": {
      "enabled": false
    }
  }
}
```

**Reason:** Hot-reload adds file watcher overhead and potential instability. Use deployment/restart for plugin updates.

### Log Rotation

**Configure Log Rotation:**

```bash
# /etc/logrotate.d/openclaw

/var/log/openclaw/*.log {
    daily
    rotate 30
    compress
    delaycompress
    missingok
    notifempty
    create 0640 openclaw openclaw
    sharedscripts
    postrotate
        pm2 reloadLogs
    endscript
}
```

**Test Log Rotation:**

```bash
sudo logrotate -f /etc/logrotate.d/openclaw
```

### Trace File Cleanup

**Auto-cleanup Old Traces:**

```bash
#!/bin/bash
# cleanup-traces.sh

# Delete traces older than 7 days
find ~/.openclaw-lite/traces/ -name "traces-*.jsonl" -mtime +7 -delete

echo "Trace cleanup completed"
```

**Schedule with cron:**

```bash
# Run daily at 3 AM
0 3 * * * /usr/local/bin/cleanup-traces.sh
```

---

## Deployment Checklist

### Pre-Deployment

- [ ] Node.js 18+ installed
- [ ] Dependencies installed (`npm ci --production`)
- [ ] Application built (`npm run build`)
- [ ] Configuration file created and validated
- [ ] Secrets configured (environment variables)
- [ ] Log directory created with correct permissions
- [ ] Trace directory created with correct permissions
- [ ] Firewall rules configured
- [ ] Backup strategy in place

### Production Configuration

- [ ] `logging.level` set to `"info"`
- [ ] `logging.file` configured for persistence
- [ ] `tracing.samplingRate` set to `0.1` (10%)
- [ ] `plugins.hotReload.enabled` set to `false`
- [ ] Secrets stored in environment variables (not config)

### Process Management

- [ ] PM2 or systemd service configured
- [ ] Auto-restart enabled
- [ ] Memory limits set
- [ ] Log rotation configured

### Monitoring

- [ ] Health check script scheduled
- [ ] Error rate monitoring configured
- [ ] Memory/CPU alerts configured
- [ ] Log aggregation set up (optional)

### Post-Deployment

- [ ] Verify application starts successfully
- [ ] Check logs for errors
- [ ] Test plugin loading
- [ ] Test tool execution
- [ ] Verify tracing is working
- [ ] Confirm backups are running

---

## Getting Help

**Documentation:**
- [Configuration Guide](../specs/CONFIGURATION_ARCHITECTURE.md)
- [Tracing Guide](../architecture/TRACING.md)
- [Error Codes](../specs/ERROR_CODES.md)
- [Logging Guidelines](../specs/LOGGING_GUIDELINES.md)

**Support Channels:**
- GitHub Issues: [github.com/your-org/openclaw-lite/issues](https://github.com/your-org/openclaw-lite/issues)
- Discord: [discord.gg/openclaw](https://discord.gg/openclaw)
- Email: support@openclaw.org

---

**Last Updated:** 2026-02-21  
**Version:** 0.1.0  
**Status:** Production-ready
