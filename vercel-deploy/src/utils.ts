import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

interface PackageJsonScripts {
    scripts?: Record<string, string>;
}

export type LogCallback = (stream: "stdout" | "stderr", chunk: string) => void;

const BUILD_TIMEOUT_MS = 5 * 60 * 1000; // 5 minutes max per build
const SENSITIVE_ENV_KEYS = [
    "AWS_ACCESS_KEY_ID",
    "AWS_SECRET_ACCESS_KEY",
    "AWS_ENDPOINT",
    "REDIS_URL",
    "SUPABASE_URL",
    "SUPABASE_SERVICE_ROLE_KEY",
];

function createSanitizedBuildEnv(): NodeJS.ProcessEnv {
    const env: NodeJS.ProcessEnv = { ...process.env };
    for (const key of SENSITIVE_ENV_KEYS) {
        delete env[key];
    }
    return env;
}

function runCommand(command: string, cwd: string, onLog?: LogCallback): Promise<void> {
    return new Promise((resolve, reject) => {
        const child = spawn(command, {
            cwd,
            shell: true,
            env: createSanitizedBuildEnv(),
        });

        let stderrTail = "";
        let timedOut = false;

        const timer = setTimeout(() => {
            timedOut = true;
            child.kill("SIGKILL");
        }, BUILD_TIMEOUT_MS);

        child.stdout?.on("data", (data) => {
            const text = String(data);
            console.log(`stdout: ${text}`);
            onLog?.("stdout", text);
        });

        child.stderr?.on("data", (data) => {
            const text = String(data);
            console.log(`stderr: ${text}`);
            stderrTail = (stderrTail + text).slice(-1500);
            onLog?.("stderr", text);
        });

        child.on("error", (err) => {
            clearTimeout(timer);
            reject(err);
        });

        child.on("close", (code) => {
            clearTimeout(timer);
            if (timedOut) {
                reject(new Error("Build timed out after 5 minutes."));
                return;
            }
            if (code === 0) {
                resolve();
            } else {
                reject(
                    new Error(
                        `Build command exited with code ${code ?? "unknown"}.${
                            stderrTail ? ` Details: ${stderrTail.trim()}` : ""
                        }`
                    )
                );
            }
        });
    });
}

export async function buildProject(
    id: string,
    rootDir = "",
    onLog?: LogCallback
): Promise<void> {
    const projectPath = rootDir
        ? path.join(process.cwd(), "dist", "output", id, rootDir)
        : path.join(process.cwd(), "dist", "output", id);

    if (!fs.existsSync(projectPath)) {
        throw new Error(`Project directory not found: ${rootDir || "."}`);
    }

    const pkgJsonPath = path.join(projectPath, "package.json");
    if (!fs.existsSync(pkgJsonPath)) {
        const indexHtmlPath = path.join(projectPath, "index.html");
        if (fs.existsSync(indexHtmlPath)) {
            onLog?.("stdout", `Plain static site detected in ${rootDir || "."}; skipping npm build.`);
            return;
        }
        throw new Error(`No package.json or index.html found in ${rootDir || "."}.`);
    }

    const pkg = JSON.parse(fs.readFileSync(pkgJsonPath, "utf-8")) as PackageJsonScripts;
    if (!pkg.scripts?.build) {
        const indexHtmlPath = path.join(projectPath, "index.html");
        if (fs.existsSync(indexHtmlPath)) {
            onLog?.("stdout", `No build script in ${rootDir || "."}; serving static files.`);
            return;
        }
        throw new Error(`No "build" script found in ${rootDir ? `${rootDir}/package.json` : "package.json"}.`);
    }

    onLog?.("stdout", `Running "npm install && npm run build" in ${rootDir || "."}...`);
    await runCommand("npm install && npm run build", projectPath, onLog);
}
