# Monitoring Guide

## Overview

This guide covers monitoring OpenClaw Lite in production, including Prometheus metrics setup, Grafana dashboards, alert rules, and log aggregation.

**Target Audience:** DevOps engineers, SREs, system administrators

---

## Monitoring Architecture

```
┌─────────────────┐
│  OpenClaw Lite  │
│                 │
│  - Structured   │──────┐
│    Logs         │      │
│  - Trace Files  │──────┤
│  - Metrics      │──────┤
│    (Future)     │      │
└─────────────────┘      │
                         │
              ┌──────────▼──────────┐
              │  Log Aggregation    │
              │  - Filebeat/Fluent  │
              │  - ELK/Loki         │
              └──────────┬──────────┘
                         │
              ┌──────────▼──────────┐
              │  Metrics Backend    │
              │  - Prometheus       │
              │  - Node Exporter    │
              └──────────┬──────────┘
                         │
              ┌──────────▼──────────┐
              │  Visualization      │
              │  - Grafana          │
              │  - Alerts           │
              └─────────────────────┘
```

---

## Prometheus Metrics Setup

### Phase 2 Feature (Planned)

**Note:** Native Prometheus metrics export is planned for Phase 2. Current workarounds use log parsing and trace analysis.

### Interim Solution: Node Exporter + Custom Metrics

**1. Install Prometheus Node Exporter:**

```bash
# Download Node Exporter
wget https://github.com/prometheus/node_exporter/releases/download/v1.7.0/node_exporter-1.7.0.linux-amd64.tar.gz

# Extract and install
tar xvfz node_exporter-1.7.0.linux-amd64.tar.gz
sudo mv node_exporter-1.7.0.linux-amd64/node_exporter /usr/local/bin/

# Create systemd service
sudo tee /etc/systemd/system/node_exporter.service > /dev/null <<EOF
[Unit]
Description=Node Exporter
After=network.target

[Service]
Type=simple
ExecStart=/usr/local/bin/node_exporter
Restart=on-failure

[Install]
WantedBy=multi-user.target
EOF

# Start service
sudo systemctl daemon-reload
sudo systemctl enable node_exporter
sudo systemctl start node_exporter
```

**2. Configure Prometheus Scraping:**

`/etc/prometheus/prometheus.yml`:

```yaml
global:
  scrape_interval: 15s
  evaluation_interval: 15s

scrape_configs:
  # Node Exporter (system metrics)
  - job_name: 'node'
    static_configs:
      - targets: ['localhost:9100']
        labels:
          instance: 'openclaw-host'
          environment: 'production'
  
  # PM2 Metrics (via pm2-prometheus-exporter)
  - job_name: 'pm2'
    static_configs:
      - targets: ['localhost:9209']
        labels:
          instance: 'openclaw-pm2'
          environment: 'production'
```

**3. Install PM2 Prometheus Exporter:**

```bash
# Install PM2 metrics exporter
npm install -g pm2-prometheus-exporter

# Start exporter
pm2-prometheus-exporter --port 9209
```

---

## Grafana Dashboards

### 1. Install Grafana

```bash
# Ubuntu/Debian
sudo apt-get install -y software-properties-common
sudo add-apt-repository "deb https://packages.grafana.com/oss/deb stable main"
wget -q -O - https://packages.grafana.com/gpg.key | sudo apt-key add -
sudo apt-get update
sudo apt-get install grafana

# Start Grafana
sudo systemctl enable grafana-server
sudo systemctl start grafana-server

# Access: http://localhost:3000 (admin/admin)
```

### 2. Add Prometheus Data Source

**In Grafana UI:**
1. Configuration → Data Sources → Add data source
2. Select "Prometheus"
3. URL: `http://localhost:9090`
4. Save & Test

### 3. OpenClaw Lite Dashboard JSON

**Dashboard Configuration:**

```json
{
  "dashboard": {
    "title": "OpenClaw Lite - Production Monitoring",
    "panels": [
      {
        "title": "Application Uptime",
        "targets": [{
          "expr": "time() - process_start_time_seconds{job=\"pm2\",name=\"openclaw-lite\"}",
          "legendFormat": "Uptime (seconds)"
        }],
        "type": "stat"
      },
      {
        "title": "Memory Usage",
        "targets": [{
          "expr": "process_resident_memory_bytes{job=\"pm2\",name=\"openclaw-lite\"} / 1024 / 1024",
          "legendFormat": "RSS Memory (MB)"
        }],
        "type": "graph"
      },
      {
        "title": "CPU Usage",
        "targets": [{
          "expr": "rate(process_cpu_seconds_total{job=\"pm2\",name=\"openclaw-lite\"}[1m]) * 100",
          "legendFormat": "CPU %"
        }],
        "type": "graph"
      },
      {
        "title": "Restart Count",
        "targets": [{
          "expr": "pm2_restarts{name=\"openclaw-lite\"}",
          "legendFormat": "Restarts"
        }],
        "type": "stat"
      }
    ]
  }
}
```

**Import Dashboard:**
1. Grafana → Dashboards → Import
2. Paste JSON above
3. Select Prometheus data source
4. Import

### 4. Key Metrics to Visualize

| Metric | Prometheus Query | Panel Type |
|--------|------------------|------------|
| **Application Uptime** | `time() - process_start_time_seconds` | Stat |
| **Memory Usage (MB)** | `process_resident_memory_bytes / 1024 / 1024` | Graph |
| **CPU Usage (%)** | `rate(process_cpu_seconds_total[1m]) * 100` | Graph |
| **Restart Count** | `pm2_restarts` | Stat |
| **Disk Usage (%)** | `(1 - node_filesystem_avail_bytes / node_filesystem_size_bytes) * 100` | Gauge |
| **Open File Descriptors** | `process_open_fds` | Graph |

---

## Alert Rules

### Prometheus Alerting Rules

**Create Alert Rules File:**

`/etc/prometheus/alerts/openclaw.yml`:

```yaml
groups:
  - name: openclaw_alerts
    interval: 30s
    rules:
      # High Memory Usage
      - alert: HighMemoryUsage
        expr: process_resident_memory_bytes{job="pm2",name="openclaw-lite"} / 1024 / 1024 / 1024 > 0.8
        for: 5m
        labels:
          severity: warning
          component: openclaw-lite
        annotations:
          summary: "High memory usage detected"
          description: "Memory usage is {{ $value }}GB (>80% of limit)"

      # High CPU Usage
      - alert: HighCPUUsage
        expr: rate(process_cpu_seconds_total{job="pm2",name="openclaw-lite"}[1m]) * 100 > 80
        for: 10m
        labels:
          severity: warning
          component: openclaw-lite
        annotations:
          summary: "High CPU usage detected"
          description: "CPU usage is {{ $value }}% for >10 minutes"

      # Frequent Restarts
      - alert: FrequentRestarts
        expr: increase(pm2_restarts{name="openclaw-lite"}[1h]) > 3
        labels:
          severity: critical
          component: openclaw-lite
        annotations:
          summary: "Application restarting frequently"
          description: "{{ $value }} restarts in the last hour"

      # Application Down
      - alert: ApplicationDown
        expr: up{job="pm2",name="openclaw-lite"} == 0
        for: 2m
        labels:
          severity: critical
          component: openclaw-lite
        annotations:
          summary: "OpenClaw Lite is down"
          description: "Application has been down for >2 minutes"

      # Disk Space Low
      - alert: DiskSpaceLow
        expr: (node_filesystem_avail_bytes{mountpoint="/var/lib/openclaw"} / node_filesystem_size_bytes{mountpoint="/var/lib/openclaw"}) * 100 < 10
        for: 5m
        labels:
          severity: warning
          component: openclaw-lite
        annotations:
          summary: "Low disk space"
          description: "Only {{ $value }}% disk space remaining"
```

**Load Alert Rules in Prometheus:**

`/etc/prometheus/prometheus.yml`:

```yaml
rule_files:
  - "/etc/prometheus/alerts/openclaw.yml"

alerting:
  alertmanagers:
    - static_configs:
        - targets:
            - localhost:9093  # Alertmanager
```

### Alertmanager Configuration

**Install Alertmanager:**

```bash
# Download Alertmanager
wget https://github.com/prometheus/alertmanager/releases/download/v0.26.0/alertmanager-0.26.0.linux-amd64.tar.gz

# Extract and install
tar xvfz alertmanager-0.26.0.linux-amd64.tar.gz
sudo mv alertmanager-0.26.0.linux-amd64/alertmanager /usr/local/bin/
```

**Configure Alertmanager:**

`/etc/alertmanager/alertmanager.yml`:

```yaml
global:
  resolve_timeout: 5m

route:
  receiver: 'default'
  group_by: ['alertname', 'severity']
  group_wait: 30s
  group_interval: 5m
  repeat_interval: 4h
  
  routes:
    - match:
        severity: critical
      receiver: 'pagerduty'
      continue: true
    
    - match:
        severity: warning
      receiver: 'slack'

receivers:
  - name: 'default'
    email_configs:
      - to: 'devops@example.com'
        from: 'alertmanager@example.com'
        smarthost: 'smtp.example.com:587'
        auth_username: 'alerts@example.com'
        auth_password: 'password'

  - name: 'slack'
    slack_configs:
      - api_url: 'https://hooks.slack.com/services/YOUR/WEBHOOK/URL'
        channel: '#openclaw-alerts'
        title: '{{ .CommonAnnotations.summary }}'
        text: '{{ .CommonAnnotations.description }}'

  - name: 'pagerduty'
    pagerduty_configs:
      - service_key: 'YOUR_PAGERDUTY_SERVICE_KEY'
```

---

## Log Aggregation

### Option 1: ELK Stack (Elasticsearch + Logstash + Kibana)

**1. Install Filebeat:**

```bash
# Ubuntu/Debian
curl -L -O https://artifacts.elastic.co/downloads/beats/filebeat/filebeat-8.11.0-amd64.deb
sudo dpkg -i filebeat-8.11.0-amd64.deb
```

**2. Configure Filebeat:**

`/etc/filebeat/filebeat.yml`:

```yaml
filebeat.inputs:
  - type: log
    enabled: true
    paths:
      - /var/log/openclaw/*.log
    json.keys_under_root: true
    json.add_error_key: true
    fields:
      application: openclaw-lite
      environment: production

output.elasticsearch:
  hosts: ["localhost:9200"]
  index: "openclaw-%{+yyyy.MM.dd}"

setup.kibana:
  host: "localhost:5601"
```

**3. Start Filebeat:**

```bash
sudo systemctl enable filebeat
sudo systemctl start filebeat
```

**4. Create Kibana Index Pattern:**
1. Open Kibana (http://localhost:5601)
2. Management → Index Patterns
3. Create pattern: `openclaw-*`
4. Select `@timestamp` as time field

### Option 2: Grafana Loki + Promtail (Lightweight)

**1. Install Promtail:**

```bash
# Download Promtail
wget https://github.com/grafana/loki/releases/download/v2.9.3/promtail-linux-amd64.zip
unzip promtail-linux-amd64.zip
sudo mv promtail-linux-amd64 /usr/local/bin/promtail
```

**2. Configure Promtail:**

`/etc/promtail/config.yml`:

```yaml
server:
  http_listen_port: 9080
  grpc_listen_port: 0

positions:
  filename: /tmp/positions.yaml

clients:
  - url: http://localhost:3100/loki/api/v1/push

scrape_configs:
  - job_name: openclaw
    static_configs:
      - targets:
          - localhost
        labels:
          job: openclaw-lite
          __path__: /var/log/openclaw/*.log
    pipeline_stages:
      - json:
          expressions:
            level: level
            message: message
            timestamp: timestamp
      - labels:
          level:
```

**3. Install Loki:**

```bash
# Download Loki
wget https://github.com/grafana/loki/releases/download/v2.9.3/loki-linux-amd64.zip
unzip loki-linux-amd64.zip
sudo mv loki-linux-amd64 /usr/local/bin/loki
```

**4. Start Services:**

```bash
# Start Loki
loki -config.file=/etc/loki/config.yml

# Start Promtail
promtail -config.file=/etc/promtail/config.yml
```

**5. Add Loki to Grafana:**
1. Configuration → Data Sources → Add data source
2. Select "Loki"
3. URL: `http://localhost:3100`
4. Save & Test

---

## Custom Monitoring Scripts

### Health Check Script

`/usr/local/bin/openclaw-health-check.sh`:

```bash
#!/bin/bash
# Health check script for OpenClaw Lite

LOGFILE="/var/log/openclaw/health-check.log"
ALERT_EMAIL="devops@example.com"

# Check if process is running
if ! pm2 describe openclaw-lite > /dev/null 2>&1; then
    echo "$(date): ERROR - OpenClaw Lite is not running!" | tee -a "$LOGFILE"
    echo "OpenClaw Lite is down!" | mail -s "[CRITICAL] OpenClaw Lite Down" "$ALERT_EMAIL"
    exit 1
fi

# Check memory usage
MEMORY=$(pm2 jlist | jq '.[] | select(.name=="openclaw-lite") | .monit.memory / 1024 / 1024')
if (( $(echo "$MEMORY > 1024" | bc -l) )); then
    echo "$(date): WARNING - High memory usage: ${MEMORY}MB" | tee -a "$LOGFILE"
    echo "Memory usage: ${MEMORY}MB" | mail -s "[WARNING] High Memory Usage" "$ALERT_EMAIL"
fi

# Check disk space
DISK_USAGE=$(df /var/lib/openclaw | awk 'NR==2 {print $5}' | sed 's/%//')
if [ "$DISK_USAGE" -gt 80 ]; then
    echo "$(date): WARNING - Disk space usage: ${DISK_USAGE}%" | tee -a "$LOGFILE"
    echo "Disk usage: ${DISK_USAGE}%" | mail -s "[WARNING] Low Disk Space" "$ALERT_EMAIL"
fi

# Check recent errors in logs
ERROR_COUNT=$(grep -c '"level":"error"' /var/log/openclaw/openclaw-production.log 2>/dev/null || echo 0)
if [ "$ERROR_COUNT" -gt 10 ]; then
    echo "$(date): WARNING - High error count in last check: $ERROR_COUNT" | tee -a "$LOGFILE"
fi

echo "$(date): OK - Health check passed (Memory: ${MEMORY}MB, Disk: ${DISK_USAGE}%, Errors: $ERROR_COUNT)" >> "$LOGFILE"
exit 0
```

**Schedule Health Check:**

```bash
# Run every 5 minutes
*/5 * * * * /usr/local/bin/openclaw-health-check.sh
```

### Trace Analysis Script

`/usr/local/bin/analyze-traces.sh`:

```bash
#!/bin/bash
# Analyze OpenClaw traces for slow operations

TRACE_DIR=~/.openclaw-lite/traces
THRESHOLD_MS=1000  # 1 second

echo "=== Slow Operations (>${THRESHOLD_MS}ms) ==="
jq -r "select(.duration > $THRESHOLD_MS) | 
  \"\(.timestamp) | \(.name) | \(.duration)ms | \(.attributes[\"plugin.id\"] // .attributes[\"tool.name\"] // \"N/A\")\"" \
  "$TRACE_DIR"/traces-*.jsonl | tail -20

echo -e "\n=== Error Spans ==="
jq -r 'select(.status.code == "ERROR") | 
  "\(.timestamp) | \(.name) | \(.status.message)"' \
  "$TRACE_DIR"/traces-*.jsonl | tail -20

echo -e "\n=== Top 10 Slowest Operations ==="
jq -r '"\(.duration) \(.name)"' "$TRACE_DIR"/traces-*.jsonl | \
  sort -rn | head -10 | awk '{print $1"ms", $2}'
```

---

## Monitoring Best Practices

### ✅ Do

- **Set up alerts** for critical metrics (memory, CPU, restarts)
- **Monitor trends** over time (not just current values)
- **Aggregate logs** for searchability and analysis
- **Review traces** weekly for slow operations
- **Test alerts** regularly (ensure notifications work)
- **Document runbooks** for common alerts
- **Monitor disk space** (logs and traces can grow quickly)
- **Set retention policies** (7-30 days for traces, 90 days for logs)

### ❌ Don't

- **Alert on everything** → Alert fatigue
- **Ignore warning alerts** → They're warnings for a reason
- **Monitor without acting** → Monitoring is useless without response
- **Over-complicate** → Start simple, add complexity as needed
- **Forget to rotate logs** → Disk space fills up quickly
- **Skip testing** → Untested monitoring is unreliable

---

## Monitoring Checklist

### Initial Setup

- [ ] Prometheus + Node Exporter installed
- [ ] PM2 Prometheus Exporter configured
- [ ] Grafana installed and configured
- [ ] Prometheus data source added to Grafana
- [ ] OpenClaw dashboard imported
- [ ] Alert rules configured
- [ ] Alertmanager installed and configured
- [ ] Alert channels tested (email, Slack, PagerDuty)

### Log Aggregation

- [ ] Filebeat/Promtail installed
- [ ] Log paths configured
- [ ] Elasticsearch/Loki installed
- [ ] Kibana/Grafana Loki configured
- [ ] Index patterns/data sources created
- [ ] Log retention policies set

### Custom Scripts

- [ ] Health check script deployed
- [ ] Health check scheduled (cron)
- [ ] Trace analysis script deployed
- [ ] Alert email recipients configured

### Ongoing Maintenance

- [ ] Review alerts weekly
- [ ] Check dashboard daily
- [ ] Analyze slow traces weekly
- [ ] Verify log rotation monthly
- [ ] Update alert thresholds as needed
- [ ] Document incident responses

---

## Phase 2 Features (Planned)

**Coming Soon:**
- Native Prometheus metrics export (no Node Exporter needed)
- Built-in health check HTTP endpoint
- Trace export to Jaeger/Zipkin
- Automatic trace correlation with logs (trace_id in logs)
- Grafana dashboards shipped with application
- Pre-configured alert templates

---

## Getting Help

**Documentation:**
- [Deployment Guide](./DEPLOYMENT_GUIDE.md)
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
**Status:** Production-ready (Native metrics in Phase 2)
