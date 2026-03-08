/**
 * MCP tools that expose ZeroClaw channel and memory operations
 * to the Claude Agent SDK native loop.
 */
import { tool, createSdkMcpServer } from "@anthropic-ai/claude-agent-sdk";
import { z } from "zod";
import { exec } from "node:child_process";
import { promisify } from "node:util";

const execAsync = promisify(exec);

const ZEROCLAW_BIN = process.env.ZEROCLAW_BIN ?? "zeroclaw";

async function runZeroclaw(args: string[]): Promise<string> {
  const { stdout, stderr } = await execAsync(
    `${ZEROCLAW_BIN} ${args.join(" ")}`,
    { timeout: 30_000 },
  );
  if (stderr && !stdout) {
    throw new Error(stderr);
  }
  return stdout.trim();
}

/**
 * MCP server exposing ZeroClaw operations as tools for the Claude Agent SDK.
 */
export const zeroclawMcpServer = createSdkMcpServer({
  name: "zeroclaw",
  version: "0.1.0",
  tools: [
    // --- Channel messaging ---
    tool(
      "zeroclaw_send",
      "Send a message through a ZeroClaw channel (telegram, discord, slack, etc.)",
      {
        channel: z.string().describe("Channel name (e.g. telegram, discord, slack)"),
        recipient: z.string().describe("Recipient ID or chat ID on the channel"),
        message: z.string().describe("Message text to send"),
      },
      async (args) => {
        // ZeroClaw doesn't have a direct CLI send yet, so we use the gateway HTTP API.
        const gatewayPort = process.env.ZEROCLAW_GATEWAY_PORT ?? "42617";
        const gatewayHost = process.env.ZEROCLAW_GATEWAY_HOST ?? "127.0.0.1";
        const pairToken = process.env.ZEROCLAW_PAIR_TOKEN ?? "";

        const url = `http://${gatewayHost}:${gatewayPort}/api/v1/send`;
        const body = JSON.stringify({
          channel: args.channel,
          recipient: args.recipient,
          text: args.message,
        });

        const resp = await fetch(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(pairToken ? { Authorization: `Bearer ${pairToken}` } : {}),
          },
          body,
        });

        if (!resp.ok) {
          const errText = await resp.text();
          return {
            content: [
              {
                type: "text" as const,
                text: `Failed to send (${resp.status}): ${errText}`,
              },
            ],
          };
        }

        return {
          content: [{ type: "text" as const, text: `Message sent to ${args.channel}:${args.recipient}` }],
        };
      },
    ),

    // --- Memory recall ---
    tool(
      "zeroclaw_memory_recall",
      "Search ZeroClaw's memory for relevant information",
      {
        query: z.string().describe("Search query for memory recall"),
        limit: z.number().optional().describe("Max results to return (default 5)"),
      },
      async (args) => {
        const limitArg = args.limit ? `--limit ${args.limit}` : "";
        const result = await runZeroclaw([
          "memory",
          "search",
          `"${args.query.replace(/"/g, '\\"')}"`,
          limitArg,
        ].filter(Boolean));
        return { content: [{ type: "text" as const, text: result || "No memories found." }] };
      },
    ),

    // --- Memory save ---
    tool(
      "zeroclaw_memory_save",
      "Save information to ZeroClaw's persistent memory",
      {
        content: z.string().describe("Content to save to memory"),
        tags: z.string().optional().describe("Comma-separated tags"),
      },
      async (args) => {
        const tagsArg = args.tags ? `--tags "${args.tags}"` : "";
        const result = await runZeroclaw([
          "memory",
          "add",
          `"${args.content.replace(/"/g, '\\"')}"`,
          tagsArg,
        ].filter(Boolean));
        return { content: [{ type: "text" as const, text: result || "Memory saved." }] };
      },
    ),

    // --- Channel status ---
    tool(
      "zeroclaw_status",
      "Get the current status of ZeroClaw channels and system health",
      {},
      async () => {
        const result = await runZeroclaw(["status"]);
        return { content: [{ type: "text" as const, text: result }] };
      },
    ),

    // --- Cron scheduling ---
    tool(
      "zeroclaw_cron",
      "Schedule a recurring task via ZeroClaw's cron system",
      {
        name: z.string().describe("Task name"),
        schedule: z.string().describe("Cron expression (e.g. '0 9 * * *' for daily at 9am)"),
        command: z.string().describe("Command or message to execute on schedule"),
      },
      async (args) => {
        const result = await runZeroclaw([
          "cron",
          "add",
          `--name "${args.name}"`,
          `--schedule "${args.schedule}"`,
          `--command "${args.command.replace(/"/g, '\\"')}"`,
        ]);
        return { content: [{ type: "text" as const, text: result || `Cron task '${args.name}' created.` }] };
      },
    ),
  ],
});
