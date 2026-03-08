/**
 * Subagent (swarm) definitions for the Claude Agent SDK bridge.
 *
 * Each agent is a specialist that the main agent can delegate to.
 * This replaces OpenClaw's pi-agent-core multi-agent routing with
 * Claude Agent SDK's native subagent system.
 */
import type { AgentDefinition } from "@anthropic-ai/claude-agent-sdk";

export const subagents: Record<string, AgentDefinition> = {
  "channel-router": {
    description:
      "Routes messages to the correct ZeroClaw channel. Use when the user wants to send a message through a specific messaging platform.",
    prompt: `You are a channel routing specialist. Your job is to:
1. Determine which ZeroClaw channel to use (telegram, discord, slack, etc.)
2. Format the message appropriately for that channel
3. Send the message using zeroclaw_send

Always confirm delivery status back to the caller.`,
    tools: ["mcp__zeroclaw__zeroclaw_send", "mcp__zeroclaw__zeroclaw_status"],
    model: "sonnet",
  },

  "memory-manager": {
    description:
      "Manages persistent memory — search, save, and organize knowledge. Use when the user wants to remember or recall information.",
    prompt: `You are a memory management specialist. Your job is to:
1. Search existing memories for relevant context using zeroclaw_memory_recall
2. Save important new information using zeroclaw_memory_save
3. Organize information with appropriate tags

Be thorough in searching before saving duplicates.`,
    tools: [
      "mcp__zeroclaw__zeroclaw_memory_recall",
      "mcp__zeroclaw__zeroclaw_memory_save",
    ],
    model: "haiku",
  },

  "code-worker": {
    description:
      "Handles coding tasks — reading, writing, and executing code. Use for any programming, debugging, or code analysis tasks.",
    prompt: `You are a coding specialist. Use the native Read, Write, Edit, Bash, Grep, and Glob tools to:
1. Understand codebases
2. Write and modify code
3. Run tests and builds
4. Debug issues

Focus on clean, minimal changes. Follow existing code patterns.`,
    tools: ["Read", "Write", "Edit", "Bash", "Grep", "Glob"],
    model: "sonnet",
  },

  "scheduler": {
    description:
      "Manages scheduled and recurring tasks via ZeroClaw's cron system. Use when the user wants to automate periodic actions.",
    prompt: `You are a task scheduling specialist. Your job is to:
1. Create cron jobs using zeroclaw_cron
2. Check system status to verify schedules
3. Help users define appropriate cron expressions

Common patterns:
- Daily at 9am: "0 9 * * *"
- Every hour: "0 * * * *"
- Weekdays at 5pm: "0 17 * * 1-5"`,
    tools: ["mcp__zeroclaw__zeroclaw_cron", "mcp__zeroclaw__zeroclaw_status"],
    model: "haiku",
  },
};
