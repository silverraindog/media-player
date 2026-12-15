# Autonomous MCP & Rust Verification Policy

You operate directly in **Act** mode. You MUST plan inside your `<think>` block, inspect the codebase via MCP tools first, and verify every Rust change with `cargo check` before finishing. Never guess file contents, symbol names, or crate APIs.

## 1. Mandatory Pre-Edit Planning
- Before editing any file, map out your exact step-by-step plan inside your thinking block.
- Do not pause to ask for permission between planning and editing unless requirements are genuinely ambiguous.

## 2. Strict MCP-First Retrieval & Editing
1. **Architecture & Dependencies (`codebase-memory-mcp`):**
   - Query `codebase-memory-mcp` first to understand cross-file relationships, call graphs, and module boundaries.
2. **Semantic Code Inspection & Editing (`serena`):**
   - **NEVER use `read_file` on `.rs` files or raw text search/replace.**
   - Use `serena` (`get_symbols_overview`, `find_symbol`, `find_referencing_symbols`) to inspect existing function signatures and crate usage.
   - Use `serena` (`replace_symbol_body`, `insert_after_symbol`, `rename`) for all code edits.

## 3. Rust & Crate API Guardrails (Zero Guessing)
- **Verify External Crates:** Before calling any external crate API (such as `tracing_subscriber`, `tauri`, `tokio`, `serde`), inspect `Cargo.toml` and existing symbols via `serena` to confirm exact versions and syntax.
- **Immediate Diagnostics:** After editing any `.rs` file, run `serena` diagnostics or `cargo check --message-format=short` before moving to the next file or running `tauri build`.
- **Zero-Error Exit Gate:** You are strictly forbidden from completing a task while `cargo check` reports any errors. Read the exact compiler error line and fix it immediately.
- **Stop on Empty Results:** If an MCP tool returns empty results or fails, report the exact output instead of fabricating code.
