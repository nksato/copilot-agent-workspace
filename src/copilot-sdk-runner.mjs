#!/usr/bin/env node
// =============================================================
// Copilot SDK Runner
// =============================================================
// Copilot CLI を SDK 経由でプログラマティックに呼び出すスクリプト。
// GitHub Actions ワークフローから実行される。
//
// 環境変数:
//   COPILOT_GITHUB_TOKEN   - GitHub PAT（Copilot 権限付き）
//   COPILOT_PROMPT         - 実行するプロンプト
//   COPILOT_MODEL          - 使用するモデル（デフォルト: claude-opus-4.6）
//   COPILOT_MAX_RETRIES    - 最大試行回数（デフォルト: 2 = 初回 + リトライ1回）
//   COPILOT_RETRY_DELAY    - リトライ待機秒数（デフォルト: 10）
//   COPILOT_TIMEOUT_MS     - sendAndWait タイムアウト ms（デフォルト: 1200000 = 20分）
//
// 使い方:
//   COPILOT_GITHUB_TOKEN=xxx COPILOT_PROMPT="..." node src/copilot-sdk-runner.mjs
// =============================================================

import { CopilotClient } from "@github/copilot-sdk";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

// --- 設定 ---
const prompt = process.env.COPILOT_PROMPT;
const model = process.env.COPILOT_MODEL || "claude-opus-4.6";
const maxRetries = parseInt(process.env.COPILOT_MAX_RETRIES || "2", 10); // 最大試行回数（デフォルト2 = 初回 + リトライ1回）
const retryDelaySec = parseInt(process.env.COPILOT_RETRY_DELAY || "10", 10); // リトライ待機秒数
const timeoutMs = parseInt(process.env.COPILOT_TIMEOUT_MS || "1200000", 10); // タイムアウト（デフォルト20分）
const logEnabled = (process.env.COPILOT_LOG_ENABLED || "true").toLowerCase() !== "false";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function getJstTimestampParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(date);

  const [day, time] = parts.split(" ");
  return {
    day,
    timestamp: `${day}_${time.replaceAll(":", "")}`,
  };
}

function truncate(text, max = 4000) {
  if (!text) return "";
  return text.length > max ? `${text.slice(0, max)}\n... (truncated)` : text;
}

function extractOutputPaths(text) {
  if (!text) return [];
  return [...new Set((text.match(/output\/[\w\-./\u3040-\u30ff\u3400-\u9fff]+/g) || []))];
}

const jstNow = getJstTimestampParts();
const logDir = process.env.COPILOT_LOG_DIR || path.join(process.cwd(), "output", "documents", `${jstNow.timestamp}_copilot-sdk-run-log`);
const runLog = {
  startedAt: new Date().toISOString(),
  startedAtJst: jstNow.timestamp,
  model,
  prompt: prompt || "",
  maxRetries,
  retryDelaySec,
  timeoutMs,
  status: "initialized",
  attempts: [],
  responsePreview: "",
  outputPaths: [],
  error: "",
};

async function writeRunArtifacts() {
  if (!logEnabled) return;

  await mkdir(logDir, { recursive: true });

  const summary = [
    "# Copilot SDK Run Log",
    "",
    `- Status: ${runLog.status}`,
    `- StartedAtUtc: ${runLog.startedAt}`,
    `- StartedAtJst: ${runLog.startedAtJst}`,
    `- Model: ${runLog.model}`,
    `- MaxRetries: ${runLog.maxRetries}`,
    `- RetryDelaySec: ${runLog.retryDelaySec}`,
    `- TimeoutMs: ${runLog.timeoutMs}`,
    `- OutputPaths: ${runLog.outputPaths.join(", ") || "(none)"}`,
    "",
    "## Prompt",
    "",
    runLog.prompt || "(not set)",
    "",
    "## Response Preview",
    "",
    runLog.responsePreview || "(none)",
    "",
    "## Attempts",
    "",
    ...runLog.attempts.map((attempt) => `- Attempt ${attempt.attempt}: ${attempt.status}${attempt.error ? ` / ${attempt.error}` : ""}`),
  ].join("\n");

  await Promise.all([
    writeFile(path.join(logDir, "run.json"), `${JSON.stringify(runLog, null, 2)}\n`, "utf8"),
    writeFile(path.join(logDir, "document.md"), summary, "utf8"),
    writeFile(path.join(logDir, "prompt.txt"), `${runLog.prompt || ""}\n`, "utf8"),
    writeFile(path.join(logDir, "response.txt"), `${runLog.responsePreview || ""}\n`, "utf8"),
  ]);
}

await writeRunArtifacts();

if (!prompt) {
  runLog.status = "failed";
  runLog.error = "COPILOT_PROMPT 環境変数が設定されていません";
  await writeRunArtifacts();
  console.error("❌ COPILOT_PROMPT 環境変数が設定されていません");
  process.exit(1);
}

if (!process.env.COPILOT_GITHUB_TOKEN) {
  runLog.status = "failed";
  runLog.error = "COPILOT_GITHUB_TOKEN 環境変数が設定されていません";
  await writeRunArtifacts();
  console.error("❌ COPILOT_GITHUB_TOKEN 環境変数が設定されていません");
  process.exit(1);
}

console.log("🤖 Copilot SDK Runner");
console.log(`📝 Prompt: ${prompt}`);
console.log(`🧠 Model: ${model}`);
console.log(`🔄 Max retries: ${maxRetries}（初回含む）`);
console.log(`⏱️  Timeout: ${timeoutMs / 1000}s`);
console.log(`🗂️  Log dir: ${logDir}`);
console.log("");

// --- SDK クライアント初期化 ---
// COPILOT_GITHUB_TOKEN は SDK が自動で読み取る
const client = new CopilotClient();

try {
  let response = null;
  let lastError = null;

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    const attemptLog = {
      attempt,
      startedAt: new Date().toISOString(),
      status: "running",
      error: "",
    };
    runLog.attempts.push(attemptLog);
    runLog.status = "running";
    await writeRunArtifacts();

    try {
      // --- セッション作成 ---
      console.log(`📡 [${attempt}/${maxRetries}] セッション作成中...`);
      const session = await client.createSession({
        model,
        // --allow-all 相当: すべてのツール実行を自動承認
        onPermissionRequest: async (request) => {
          console.log(`🔧 Tool permission: ${request.toolName ?? "unknown"} → approved`);
          return { kind: "approved" };
        },
      });
      console.log("✅ セッション作成完了");

      // --- プロンプト送信 & 完了待ち ---
      console.log("🚀 プロンプト送信中...");
      response = await session.sendAndWait(
        { prompt },
        timeoutMs
      );

      // --- クリーンアップ ---
      await session.destroy();

      if (response) {
        attemptLog.status = "succeeded";
        attemptLog.completedAt = new Date().toISOString();
        runLog.status = "succeeded";
        runLog.responsePreview = truncate(response.data.content, 12000);
        runLog.outputPaths = extractOutputPaths(response.data.content);
        await writeRunArtifacts();

        console.log("");
        console.log("=".repeat(60));
        console.log("📄 Response:");
        console.log("=".repeat(60));
        console.log(response.data.content);
        console.log(`✅ セッション終了（attempt ${attempt}/${maxRetries} で成功）`);
        break; // 成功 → ループ脱出
      } else {
        throw new Error("レスポンスが空でした");
      }
    } catch (err) {
      lastError = err;
      attemptLog.status = "failed";
      attemptLog.completedAt = new Date().toISOString();
      attemptLog.error = err.message;
      runLog.status = "retrying";
      runLog.error = err.message;
      await writeRunArtifacts();
      console.error(`⚠️ [${attempt}/${maxRetries}] 失敗: ${err.message}`);

      if (attempt < maxRetries) {
        console.log(`⏳ ${retryDelaySec}秒後にリトライします...`);
        await sleep(retryDelaySec * 1000);
      }
    }
  }

  // すべてリトライ失敗
  if (!response) {
    runLog.status = "failed";
    console.error(`❌ ${maxRetries}回すべて失敗しました`);
    if (lastError) {
      runLog.error = lastError.message;
      console.error("最後のエラー:", lastError.message);
      console.error(lastError.stack);
    }
    await writeRunArtifacts();
    process.exitCode = 1;
  }
} catch (error) {
  runLog.status = "failed";
  runLog.error = error.message;
  await writeRunArtifacts();
  console.error("❌ 予期しないエラー:", error.message);
  console.error(error.stack);
  process.exitCode = 1;
} finally {
  await writeRunArtifacts();
  await client.stop();
  process.exit(process.exitCode || 0);
}
