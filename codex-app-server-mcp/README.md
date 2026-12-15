# Codex App Server MCP Bridge

Local configuration bundle that mounts an MCP stdio bridge over the installed OpenAI Codex `app-server --stdio` protocol.

## Tools

- `ping`: Verify `codex.exe app-server` initialization handshake.
- `start_thread`: Create a persistent (`ephemeral: false`) Codex conversation bound to a project `cwd` (defaults to `E:\something`, visible in Codex Desktop under the matching project) and optionally run its initial turn.
- `send_turn`: Send a follow-up prompt or review feedback to an existing `thread_id`.
- `wait_job`: Wait for, inspect, or interrupt an in-flight turn by `job_id`.
- `read_thread_log`: Inspect the persisted rollout JSONL summary for a `thread_id`.
