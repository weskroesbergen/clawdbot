# ZeroClaw + Claude Agent SDK Bridge

Replaces ZeroClaw's built-in agent loop with Claude Agent SDK's native loop,
providing access to subagents (swarms), native tools, and custom MCP tools
for ZeroClaw channel operations.

## Architecture

```
Messaging Apps (Telegram, Discord, Slack, etc.)
         ↓
    [ZeroClaw daemon]     ← Rust binary: channels, routing, memory, security
         ↓ webhook
    [Bridge server]       ← This project: HTTP server on port 9876
         ↓
    [Claude Agent SDK]    ← Native agent loop with subagents
         ↓ MCP tools
    [ZeroClaw APIs]       ← Send messages, query memory, schedule tasks
```

## What Claude Agent SDK provides (native)

- **Agent loop**: Automatic tool → result → continue cycle
- **Subagents (swarms)**: Parallel specialized agents (channel-router, code-worker, memory-manager, scheduler)
- **Native tools**: Read, Write, Edit, Bash, Grep, Glob, WebSearch, WebFetch
- **Session management**: Context compaction, session resume
- **Cost controls**: Budget limits, turn limits

## What ZeroClaw provides

- **15+ channel adapters**: Telegram, Discord, Slack, Signal, iMessage, Matrix, etc.
- **Gateway server**: HTTP/WebSocket API for channel operations
- **Memory**: SQLite vector DB with hybrid search
- **Security**: Sandboxing, allowlists, rate limiting
- **Scheduling**: Cron-based task automation

## Setup

```bash
# 1. Install ZeroClaw
brew install zeroclaw
# or: download from https://github.com/zeroclaw-labs/zeroclaw/releases

# 2. Configure ZeroClaw channels
cp zeroclaw.example.toml ~/.zeroclaw/config.toml
# Edit config to add your channel tokens

# 3. Install bridge dependencies
cd zeroclaw-bridge
npm install

# 4. Set environment
export ANTHROPIC_API_KEY="sk-ant-..."
export ZEROCLAW_GATEWAY_PORT=42617
export ZEROCLAW_PAIR_TOKEN=""  # if gateway requires pairing

# 5. Start ZeroClaw daemon (channels only)
zeroclaw daemon &

# 6. Start the bridge
npm start          # server mode (webhook receiver)
npm start -- cli   # interactive CLI mode
```

## Endpoints

| Method | Path | Description |
|--------|------|-------------|
| POST | `/webhook/message` | Receive messages from ZeroClaw channels |
| POST | `/query` | Direct query (testing) |
| GET | `/health` | Health check |

## Subagents (Swarms)

| Agent | Purpose | Tools |
|-------|---------|-------|
| `channel-router` | Send messages through specific channels | zeroclaw_send, zeroclaw_status |
| `memory-manager` | Store and retrieve persistent knowledge | zeroclaw_memory_* |
| `code-worker` | Coding, debugging, code analysis | Read, Write, Edit, Bash, Grep, Glob |
| `scheduler` | Automate recurring tasks | zeroclaw_cron, zeroclaw_status |

## Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `ANTHROPIC_API_KEY` | — | Required. Anthropic API key |
| `BRIDGE_PORT` | `9876` | Bridge HTTP server port |
| `ZEROCLAW_GATEWAY_HOST` | `127.0.0.1` | ZeroClaw gateway host |
| `ZEROCLAW_GATEWAY_PORT` | `42617` | ZeroClaw gateway port |
| `ZEROCLAW_PAIR_TOKEN` | — | Gateway bearer token (if pairing enabled) |
| `ZEROCLAW_BIN` | `zeroclaw` | Path to zeroclaw binary |
