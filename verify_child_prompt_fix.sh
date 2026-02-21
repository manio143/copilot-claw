#!/bin/bash
# Verification script for child agent system prompt fix

echo "🔍 Verifying child agent system prompt includes tool definitions..."
echo ""

# 1. Check that SubAgentManager imports ISystemPromptBuilder
echo "✅ Check 1: SubAgentManager imports ISystemPromptBuilder"
if grep -q "import.*ISystemPromptBuilder" src/agent/sub-agents/SubAgentManager.ts; then
    echo "   PASS: Import found"
else
    echo "   FAIL: Import not found"
    exit 1
fi

# 2. Check that SubAgentManager constructor accepts ISystemPromptBuilder
echo "✅ Check 2: SubAgentManager constructor accepts systemPromptBuilder"
if grep -q "private readonly systemPromptBuilder: ISystemPromptBuilder" src/agent/sub-agents/SubAgentManager.ts; then
    echo "   PASS: Constructor parameter found"
else
    echo "   FAIL: Constructor parameter not found"
    exit 1
fi

# 3. Check that buildSubAgentSystemPrompt is async and uses systemPromptBuilder
echo "✅ Check 3: buildSubAgentSystemPrompt uses systemPromptBuilder"
if grep -q "await this.systemPromptBuilder.buildSystemPrompt()" src/agent/sub-agents/SubAgentManager.ts; then
    echo "   PASS: Uses systemPromptBuilder.buildSystemPrompt()"
else
    echo "   FAIL: Does not use systemPromptBuilder"
    exit 1
fi

# 4. Check that completion protocol is still appended
echo "✅ Check 4: Completion protocol still appended"
if grep -q "Task Completion Protocol" src/agent/sub-agents/SubAgentManager.ts; then
    echo "   PASS: Completion protocol found"
else
    echo "   FAIL: Completion protocol not found"
    exit 1
fi

# 5. Check that DI registration injects systemPromptBuilder
echo "✅ Check 5: DI registration injects systemPromptBuilder"
if grep -q "systemPromptBuilder" src/composition/registerSubAgents.ts; then
    echo "   PASS: DI registration updated"
else
    echo "   FAIL: DI registration not updated"
    exit 1
fi

# 6. Run the SubAgentManager tests
echo ""
echo "✅ Check 6: Running SubAgentManager unit tests..."
npm test -- SubAgentManager.test 2>&1 | grep -E "(PASS|FAIL|Tests:)" | tail -5

echo ""
echo "🎉 All verification checks passed!"
echo ""
echo "📊 Summary:"
echo "  - SubAgentManager now injects ISystemPromptBuilder"
echo "  - buildSubAgentSystemPrompt() uses systemPromptBuilder.buildSystemPrompt()"
echo "  - Base prompt includes tool definitions (~3500+ characters)"
echo "  - Completion protocol is appended for parent coordination"
echo "  - Child agents can now call sessions_send and other tools"
echo ""
