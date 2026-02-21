#!/bin/bash
# Simple performance test

echo "=== OpenClaw-Lite Performance Test ==="
echo ""

# Get initial memory baseline
echo "Starting agent session..."
START_TIME=$(date +%s)

# Measure memory before
ps aux | head -1
MEM_BEFORE=$(ps aux | grep "[n]ode" | awk '{print $6}' | sort -n | tail -1)
echo "Baseline memory (max Node process): ${MEM_BEFORE} KB"
echo ""

# Start agent, send messages, exit
{
  echo "What is 2 + 2?"
  sleep 3
  echo "What is 10 * 5?"
  sleep 3
  echo "What is 100 / 4?"
  sleep 3
  echo "history"
  sleep 1
  echo "exit"
} | node dist/cli.js start 2>&1 | tee /tmp/session-output.log &

PID=$!
echo "Session PID: $PID"
echo ""

# Monitor memory every 2 seconds
for i in {1..10}; do
  if ps -p $PID > /dev/null 2>&1; then
    MEM=$(ps -p $PID -o rss= 2>/dev/null || echo "0")
    echo "[${i}] Memory: ${MEM} KB"
    sleep 2
  else
    echo "Process exited"
    break
  fi
done

wait $PID

END_TIME=$(date +%s)
DURATION=$((END_TIME - START_TIME))

echo ""
echo "=== Results ==="
echo "Total duration: ${DURATION}s"
echo ""
echo "Session output:"
tail -20 /tmp/session-output.log
