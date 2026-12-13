import { spawn, type ChildProcess } from "node:child_process";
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
    "GITHUB_CLIENT_ID",
    "GITHUB_CLIENT_SECRET",
];

function createSanitizedBuildEnv(): NodeJS.ProcessEnv {
    const env: NodeJS.ProcessEnv = { ...process.env };
    for (const key of SENSITIVE_ENV_KEYS) {
        delete env[key];
    }
    return env;
}

function resolveSafeProjectDir(baseRoot: string, rootDir: string): {
    projectPath: string;
    containerWorkdir: string;
} {
    const cleanRoot = rootDir.trim().replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
    const projectPath = cleanRoot ? path.resolve(baseRoot, cleanRoot) : baseRoot;

    if (projectPath !== baseRoot && !projectPath.startsWith(baseRoot + path.sep)) {
        throw new Error(`Invalid project directory path: "${rootDir}".`);
    }

    const containerWorkdir = cleanRoot ? path.posix.join("/workspace", cleanRoot) : "/workspace";
    return { projectPath, containerWorkdir };
}

function streamChildProcess(
    child: ChildProcess,
    options: {
        label: string;
        onLog?: LogCallback | undefined;
        onTimeout?: (() => void) | undefined;
        onEnoent?: (() => Error) | undefined;
    }
): Promise<void> {
    return new Promise((resolve, reject) => {
        let stderrTail = "";
        let timedOut = false;

        const timer = setTimeout(() => {
            timedOut = true;
            child.kill("SIGKILL");
            options.onTimeout?.();
        }, BUILD_TIMEOUT_MS);

        child.stdout?.on("data", (data) => {
            const text = String(data);
            console.log(`stdout: ${text}`);
            options.onLog?.("stdout", text);
        });

        child.stderr?.on("data", (data) => {
            const text = String(data);
            console.log(`stderr: ${text}`);
            stderrTail = (stderrTail + text).slice(-1500);
            options.onLog?.("stderr", text);
        });

        child.on("error", (err) => {
            clearTimeout(timer);
            const code = (err as NodeJS.ErrnoException).code;
            if (code === "ENOENT" && options.onEnoent) {
                reject(options.onEnoent());
                return;
            }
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
                        `${options.label} exited with code ${code ?? "unknown"}.${
                            stderrTail ? ` Details: ${stderrTail.trim()}` : ""
                        }`
                    )
                );
            }
        });
    });
}

function runDockerBuild(
    id: string,
    baseRoot: string,
    containerWorkdir: string,
    onLog?: LogCallback,
    envVars: Record<string, string> = {}
): Promise<void> {
    const dockerImage = process.env.DOCKER_BUILD_IMAGE?.trim() || "node:22-slim";
    const safeContainerName = `pushport-build-${id.replace(/[^a-zA-Z0-9_-]/g, "")}`;

    const args = [
        "run",
        "--rm",
        "--init",
        "--name",
        safeContainerName,
        "--cap-drop=ALL",
        "--security-opt=no-new-privileges",
        "--pids-limit=256",
        "--memory=1536m",
        "--memory-swap=2048m",
        "--cpus=1.0",
    ];

    if (typeof process.getuid === "function" && typeof process.getgid === "function") {
        args.push("--user", `${process.getuid()}:${process.getgid()}`);
    }

    args.push(
        "-v",
        `${baseRoot}:/workspace`,
        "-w",
        containerWorkdir,
        "-e",
        "HOME=/tmp",
        "-e",
        "npm_config_cache=/tmp/.npm",
        "-e",
        "NODE_OPTIONS=--max-old-space-size=1280"
    );

    for (const [key, value] of Object.entries(envVars)) {
        args.push("-e", `${key}=${value}`);
    }

    args.push(
        dockerImage,
        "sh",
        "-lc",
        "npm install && npm run build"
    );

    const child = spawn("docker", args, {
        cwd: baseRoot,
        shell: false,
    });

    return streamChildProcess(child, {
        label: "Sandboxed build",
        onLog,
        onTimeout: () => {
            spawn("docker", ["rm", "-f", safeContainerName], { stdio: "ignore", shell: false });
        },
        onEnoent: () =>
            new Error(
                "Docker is required for sandboxed builds (docker CLI not found on host)."
            ),
    });
}

function runHostCommand(
    command: string,
    cwd: string,
    onLog?: LogCallback,
    envVars: Record<string, string> = {}
): Promise<void> {
    const child = spawn(command, {
        cwd,
        shell: true,
        env: { ...createSanitizedBuildEnv(), ...envVars },
    });

    return streamChildProcess(child, {
        label: "Build command",
        onLog,
    });
}

export async function buildProject(
    id: string,
    rootDir = "",
    onLog?: LogCallback,
    envVars: Record<string, string> = {}
): Promise<void> {
    const baseRoot = path.resolve(process.cwd(), "dist", "output", id);
    const { projectPath, containerWorkdir } = resolveSafeProjectDir(baseRoot, rootDir);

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

    const envKeys = Object.keys(envVars);
    if (envKeys.length > 0) {
        onLog?.(
            "stdout",
            `Loaded ${envKeys.length} build environment variable(s): ${envKeys.join(", ")}`
        );
    }

    const sandboxMode = (process.env.BUILD_SANDBOX || "docker").trim().toLowerCase();
    if (sandboxMode === "host") {
        onLog?.("stdout", `Running "npm install && npm run build" in ${rootDir || "."}...`);
        await runHostCommand("npm install && npm run build", projectPath, onLog, envVars);
        return;
    }

    onLog?.(
        "stdout",
        `Running isolated Docker build ("npm install && npm run build") in ${rootDir || "."}...`
    );
    await runDockerBuild(id, baseRoot, containerWorkdir, onLog, envVars);
}
