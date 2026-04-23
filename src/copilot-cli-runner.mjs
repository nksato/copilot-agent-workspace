#!/usr/bin/env node
// =============================================================
// Copilot CLI Runner
// =============================================================
// GitHub Copilot CLI をラップし、実行ごとのログを output/documents 配下へ保存する。
//
// 環境変数:
//   COPILOT_PROMPT        - 実行するプロンプト
//   COPILOT_MAX_RETRIES   - 最大試行回数（デフォルト: 2 = 初回 + リトライ1回）
//   COPILOT_RETRY_DELAY   - リトライ待機秒数（デフォルト: 10）
//   COPILOT_LOG_ENABLED   - ログ出力有効/無効（デフォルト: true）
//   COPILOT_LOG_DIR       - ログ出力先（未指定時は自動生成）
//   COPILOT_CLI_BIN       - 実行する Copilot CLI コマンド名（デフォルト: copilot）
//   COPILOT_ALLOW_ALL     - --allow-all を付与するか（デフォルト: true）
//   COPILOT_CLI_ARGS      - 追加 CLI 引数（任意）
//
// 使い方:
//   COPILOT_PROMPT="..." node src/copilot-cli-runner.mjs
// =============================================================

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { execFileSync, spawn } from "node:child_process";

const prompt = process.env.COPILOT_PROMPT;
const maxRetries = parseInt(process.env.COPILOT_MAX_RETRIES || "2", 10);
const retryDelaySec = parseInt(process.env.COPILOT_RETRY_DELAY || "10", 10);
const logEnabled = (process.env.COPILOT_LOG_ENABLED || "true").toLowerCase() !== "false";
const cliBin = process.env.COPILOT_CLI_BIN || "copilot";
const allowAll = (process.env.COPILOT_ALLOW_ALL || "true").toLowerCase() !== "false";
const extraArgsRaw = process.env.COPILOT_CLI_ARGS || "";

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

function truncate(text, max = 12000) {
  if (!text) return "";
  return text.length > max ? `${text.slice(0, max)}\n... (truncated)` : text;
}

function extractOutputPaths(text) {
  if (!text) return [];
  return [...new Set((text.match(/output\/[\w\-./\u3040-\u30ff\u3400-\u9fff]+/g) || []))];
}

function parseExtraArgs(raw) {
  if (!raw.trim()) return [];
  const tokens = raw.match(/(?:[^\s"]+|"[^"]*")+/g) || [];
  return tokens.map((token) => token.replace(/^"(.*)"$/, "$1"));
}

const extraArgs = parseExtraArgs(extraArgsRaw);
const jstNow = getJstTimestampParts();
const logDir = process.env.COPILOT_LOG_DIR || path.join(process.cwd(), "output", "documents", `${jstNow.timestamp}_copilot-cli-run-log`);

const runLog = {
  startedAt: new Date().toISOString(),
  startedAtJst: jstNow.timestamp,
  runner: "copilot-cli",
  command: cliBin,
  args: [],
  prompt: prompt || "",
  maxRetries,
  retryDelaySec,
  status: "initialized",
  attempts: [],
  responsePreview: "",
  stderrPreview: "",
  outputPaths: [],
  error: "",
};

async function writeRunArtifacts() {
  if (!logEnabled) return;

  await mkdir(logDir, { recursive: true });

  const summary = [
    "# Copilot CLI Run Log",
    "",
    `- Status: ${runLog.status}`,
    `- StartedAtUtc: ${runLog.startedAt}`,
    `- StartedAtJst: ${runLog.startedAtJst}`,
    `- Runner: ${runLog.runner}`,
    `- Command: ${runLog.command}`,
    `- Args: ${runLog.args.join(" ")}`,
    `- MaxRetries: ${runLog.maxRetries}`,
    `- RetryDelaySec: ${runLog.retryDelaySec}`,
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
    "## Stderr Preview",
    "",
    runLog.stderrPreview || "(none)",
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
    writeFile(path.join(logDir, "stderr.txt"), `${runLog.stderrPreview || ""}\n`, "utf8"),
  ]);
}

function resolveCliInvocation(promptText) {
  const args = ["-p", promptText, ...(allowAll ? ["--allow-all"] : []), ...extraArgs];

  if (process.platform !== "win32") {
    return { command: cliBin, args };
  }

  let cliPath = cliBin;
  if (!/[\\/]/.test(cliBin) && !/\.(ps1|cmd|exe|bat)$/i.test(cliBin)) {
    try {
      cliPath = execFileSync(
        "powershell.exe",
        ["-NoProfile", "-Command", `(Get-Command '${cliBin}').Path`],
        { encoding: "utf8" }
      ).trim() || cliBin;
    } catch {
      cliPath = cliBin;
    }
  }

  if (/\.ps1$/i.test(cliPath)) {
    return {
      command: "powershell.exe",
      args: ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", cliPath, ...args],
    };
  }

  return { command: cliPath, args };
}

function runCli(promptText) {
  const invocation = resolveCliInvocation(promptText);
  runLog.command = invocation.command;
  runLog.args = invocation.args;

  return new Promise((resolve, reject) => {
    const child = spawn(invocation.command, invocation.args, {
      cwd: process.cwd(),
      env: process.env,
      shell: false,
      windowsHide: true,
    });

    let stdout = "";
    let stderr = "";

    child.stdout.on("data", (data) => {
      const text = data.toString();
      stdout += text;
      process.stdout.write(text);
    });

    child.stderr.on("data", (data) => {
      const text = data.toString();
      stderr += text;
      process.stderr.write(text);
    });

    child.on("error", (error) => {
      reject(error);
    });

    child.on("close", (code) => {
      const combined = `${stdout}\n${stderr}`;
      if (code === 0 && !/^error:/mi.test(combined)) {
        resolve({ code, stdout, stderr });
      } else {
        reject(new Error(`Copilot CLI exited with code ${code}${combined.trim() ? `: ${combined.trim()}` : ""}`));
      }
    });
  });
}

await writeRunArtifacts();

if (!prompt) {
  runLog.status = "failed";
  runLog.error = "COPILOT_PROMPT 環境変数が設定されていません";
  await writeRunArtifacts();
  console.error("❌ COPILOT_PROMPT 環境変数が設定されていません");
  process.exit(1);
}

console.log("🤖 Copilot CLI Runner");
console.log(`📝 Prompt: ${prompt}`);
console.log(`🔄 Max retries: ${maxRetries}（初回含む）`);
console.log(`🗂️  Log dir: ${logDir}`);
console.log("");

let processExitCode = 0;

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
      console.log(`🚀 [${attempt}/${maxRetries}] Copilot CLI 実行中...`);
      const result = await runCli(prompt);
      response = result;

      attemptLog.status = "succeeded";
      attemptLog.completedAt = new Date().toISOString();
      runLog.status = "succeeded";
      runLog.responsePreview = truncate(result.stdout);
      runLog.stderrPreview = truncate(result.stderr);
      runLog.outputPaths = extractOutputPaths(`${result.stdout}\n${result.stderr}`);
      await writeRunArtifacts();

      console.log(`\n✅ CLI 実行完了（attempt ${attempt}/${maxRetries} で成功）`);
      break;
    } catch (error) {
      lastError = error;
      attemptLog.status = "failed";
      attemptLog.completedAt = new Date().toISOString();
      attemptLog.error = error.message;
      runLog.status = "retrying";
      runLog.error = error.message;
      runLog.stderrPreview = truncate(error.message);
      await writeRunArtifacts();

      console.error(`⚠️ [${attempt}/${maxRetries}] 失敗: ${error.message}`);
      if (attempt < maxRetries) {
        console.log(`⏳ ${retryDelaySec}秒後にリトライします...`);
        await sleep(retryDelaySec * 1000);
      }
    }
  }

  if (!response) {
    runLog.status = "failed";
    runLog.error = lastError?.message || "Copilot CLI の実行に失敗しました";
    await writeRunArtifacts();
    processExitCode = 1;
  }
} catch (error) {
  runLog.status = "failed";
  runLog.error = error.message;
  runLog.stderrPreview = truncate(error.stack || error.message);
  await writeRunArtifacts();
  console.error("❌ 予期しないエラー:", error.message);
  processExitCode = 1;
}

await writeRunArtifacts();
process.exit(processExitCode);
