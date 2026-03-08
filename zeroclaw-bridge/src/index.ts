#!/usr/bin/env npx tsx
/**
 * ZeroClaw + Claude Agent SDK Bridge
 *
 * Replaces ZeroClaw's built-in agent loop with Claude Agent SDK's native loop,
 * giving access to subagents (swarms), native tools (Read, Write, Edit, Bash,
 * Grep, Glob, WebSearch, WebFetch), and custom MCP tools for ZeroClaw
 * channel/memory operations.
 *
 * Architecture:
 *   Messaging Apps → ZeroClaw daemon (channels) → Gateway webhook → Bridge → Claude Agent SDK
 *                                                                              ↓
 *                                                                         MCP tools
 *                                                                    (zeroclaw_send, memory, etc.)
 *                                                                              ↓
 *                                                                         Subagents
 *                                                                    (channel-router, code-worker, etc.)
 */

import { query } from "@anthropic-ai/claude-agent-sdk";
import { zeroclawMcpServer } from "./zeroclaw-tools.js";
import { subagents } from "./agents.js";
import http from "node:http";

// --- Configuration ---

const BRIDGE_PORT = parseInt(process.env.BRIDGE_PORT ?? "9876", 10);
const ZEROCLAW_GATEWAY = `http://${process.env.ZEROCLAW_GATEWAY_HOST ?? "127.0.0.1"}:${process.env.ZEROCLAW_GATEWAY_PORT ?? "42617"}`;

const SYSTEM_PROMPT = `You are an AI assistant connected to multiple messaging channels via ZeroClaw.
You have access to native coding tools (Read, Write, Edit, Bash, Grep, Glob) and
ZeroClaw-specific tools for sending messages across channels, managing memory,
and scheduling tasks.

You can delegate tasks to specialized subagents:
- channel-router: for sending messages through specific channels
- memory-manager: for storing and retrieving persistent knowledge
- code-worker: for coding, debugging, and code analysis
- scheduler: for setting up recurring automated tasks

When a message arrives from a channel, respond thoughtfully and use the
appropriate tools. Always send your response back through the originating channel.`;

// --- Agent SDK query runner ---

interface IncomingMessage {
  channel: string;
  sender: string;
  chat_id: string;
  text: string;
  attachments?: Array<{ url: string; mime: string }>;
}

async function handleMessage(msg: IncomingMessage): Promise<string> {
  const contextPrefix = `[From ${msg.channel}, sender: ${msg.sender}, chat: ${msg.chat_id}]\n\n`;
  const fullPrompt = contextPrefix + msg.text;

  let result = "";

  for await (const event of query({
    prompt: fullPrompt,
    options: {
      systemPrompt: SYSTEM_PROMPT,

      // Native Claude Agent SDK tools
      allowedTools: [
        "Read",
        "Write",
        "Edit",
        "Bash",
        "Grep",
        "Glob",
        "WebSearch",
        "WebFetch",
        "Agent", // enables subagents (swarms)
        // ZeroClaw MCP tools
        "mcp__zeroclaw__zeroclaw_send",
        "mcp__zeroclaw__zeroclaw_memory_recall",
        "mcp__zeroclaw__zeroclaw_memory_save",
        "mcp__zeroclaw__zeroclaw_status",
        "mcp__zeroclaw__zeroclaw_cron",
      ],

      // Custom MCP tools for ZeroClaw operations
      mcpServers: {
        zeroclaw: zeroclawMcpServer,
      },

      // Subagent definitions (swarms)
      agents: subagents,

      // Limits
      maxTurns: 30,
      maxBudgetUsd: 2.0,

      // Model configuration
      model: "sonnet",
      effort: "high",

      // Permission mode — the bridge is trusted
      permissionMode: "acceptEdits",
    },
  })) {
    if (event.type === "assistant") {
      // Accumulate assistant text from each turn
      const content = event.message?.content;
      if (Array.isArray(content)) {
        for (const block of content) {
          if (block.type === "text") {
            result = block.text;
          }
        }
      }
    }

    if (event.type === "result" && event.subtype === "success") {
      result = event.result ?? result;
    }
  }

  return result;
}

// --- HTTP webhook server ---
// ZeroClaw can forward incoming channel messages here via webhook.

function startBridgeServer() {
  const server = http.createServer(async (req, res) => {
    // Health check
    if (req.method === "GET" && req.url === "/health") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ status: "ok", gateway: ZEROCLAW_GATEWAY }));
      return;
    }

    // Incoming message webhook
    if (req.method === "POST" && req.url === "/webhook/message") {
      let body = "";
      for await (const chunk of req) {
        body += chunk;
      }

      try {
        const msg: IncomingMessage = JSON.parse(body);
        console.log(
          `[bridge] Incoming from ${msg.channel}:${msg.sender}: ${msg.text.substring(0, 80)}...`,
        );

        const response = await handleMessage(msg);

        // Send response back through ZeroClaw channel
        const sendUrl = `${ZEROCLAW_GATEWAY}/api/v1/send`;
        const pairToken = process.env.ZEROCLAW_PAIR_TOKEN ?? "";

        await fetch(sendUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(pairToken ? { Authorization: `Bearer ${pairToken}` } : {}),
          },
          body: JSON.stringify({
            channel: msg.channel,
            recipient: msg.chat_id,
            text: response,
          }),
        }).catch((err) => {
          console.error(`[bridge] Failed to send response via ZeroClaw: ${err}`);
        });

        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true, response }));
      } catch (err) {
        console.error(`[bridge] Error processing message:`, err);
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: false, error: String(err) }));
      }
      return;
    }

    // Interactive single-shot query (for testing)
    if (req.method === "POST" && req.url === "/query") {
      let body = "";
      for await (const chunk of req) {
        body += chunk;
      }

      try {
        const { message } = JSON.parse(body);
        const response = await handleMessage({
          channel: "api",
          sender: "api-user",
          chat_id: "api",
          text: message,
        });

        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true, response }));
      } catch (err) {
        console.error(`[bridge] Error:`, err);
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: false, error: String(err) }));
      }
      return;
    }

    res.writeHead(404);
    res.end("Not found");
  });

  server.listen(BRIDGE_PORT, "127.0.0.1", () => {
    console.log(`[bridge] ZeroClaw ↔ Claude Agent SDK bridge listening on http://127.0.0.1:${BRIDGE_PORT}`);
    console.log(`[bridge] ZeroClaw gateway: ${ZEROCLAW_GATEWAY}`);
    console.log(`[bridge] Endpoints:`);
    console.log(`  POST /webhook/message  — receive channel messages from ZeroClaw`);
    console.log(`  POST /query            — direct query (testing)`);
    console.log(`  GET  /health           — health check`);
    console.log();
    console.log(`[bridge] Native tools: Read, Write, Edit, Bash, Grep, Glob, WebSearch, WebFetch`);
    console.log(`[bridge] ZeroClaw MCP tools: zeroclaw_send, zeroclaw_memory_*, zeroclaw_status, zeroclaw_cron`);
    console.log(`[bridge] Subagents: ${Object.keys(subagents).join(", ")}`);
  });

  return server;
}

// --- CLI mode ---

async function cliMode() {
  const readline = await import("node:readline");
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  console.log("ZeroClaw + Claude Agent SDK Bridge (interactive mode)");
  console.log('Type your message and press Enter. Type "exit" to quit.\n');

  const askQuestion = () => {
    rl.question("> ", async (input) => {
      if (input.trim().toLowerCase() === "exit") {
        rl.close();
        return;
      }

      try {
        const response = await handleMessage({
          channel: "cli",
          sender: "local",
          chat_id: "cli",
          text: input,
        });
        console.log(`\n${response}\n`);
      } catch (err) {
        console.error("Error:", err);
      }

      askQuestion();
    });
  };

  askQuestion();
}

// --- Entry point ---

const mode = process.argv[2] ?? "server";

if (mode === "cli") {
  cliMode();
} else {
  startBridgeServer();
}
