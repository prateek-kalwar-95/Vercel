import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import fs from "fs";
import path from "path";
import { simpleGit } from "simple-git";
import { createClient } from "redis";
import { uploadFile } from "./aws.js";
import { getAllFiles } from "./file.js";
import { DeploymentLogger, type LogPayload, type StatusPayload } from "./logs.js";
import {
    classifyPackageJson,
    findPackageJsonDirs,
    generateRandomId,
    normalizeRootDir,
    parseRepoUrl,
    type DetectedProject,
} from "./utils.js";

dotenv.config();

const redisUrl = process.env.REDIS_URL || "redis://127.0.0.1:6379";

const publisher = createClient({ url: redisUrl });
publisher.on("error", (err) => console.error("[Redis Publisher Error]", err));
await publisher.connect();

const subscriber = createClient({ url: redisUrl });
subscriber.on("error", (err) => console.error("[Redis Subscriber Error]", err));
await subscriber.connect();

const pubsub = publisher.duplicate();
pubsub.on("error", (err) => console.error("[Redis PubSub Error]", err));
await pubsub.connect();

const corsOrigins = process.env.CORS_ORIGIN
    ? process.env.CORS_ORIGIN.split(",").map((origin) => origin.trim()).filter(Boolean)
    : "*";

const app = express();
app.use(cors({ origin: corsOrigins }));
app.use(express.json());

interface SseClientEntry {
    res: express.Response;
    ready: boolean;
    lastSeq: number;
    buffer: string[];
}

const sseClients = new Map<string, Set<SseClientEntry>>();

function writeSseEvent(res: express.Response, event: string, data: unknown): void {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

async function addSseClient(deploymentId: string, entry: SseClientEntry): Promise<void> {
    let clients = sseClients.get(deploymentId);
    if (!clients) {
        clients = new Set<SseClientEntry>();
        sseClients.set(deploymentId, clients);

        await pubsub.subscribe(`logs-channel:${deploymentId}`, (rawMessage) => {
            const activeClients = sseClients.get(deploymentId);
            if (!activeClients) return;

            let parsed: LogPayload | StatusPayload;
            try {
                parsed = JSON.parse(rawMessage) as LogPayload | StatusPayload;
            } catch {
                return;
            }

            for (const client of activeClients) {
                if (!client.ready) {
                    client.buffer.push(rawMessage);
                    continue;
                }

                if (parsed.type === "log") {
                    if (parsed.seq <= client.lastSeq) continue;
                    client.lastSeq = parsed.seq;
                    writeSseEvent(client.res, "log", parsed);
                } else if (parsed.type === "status") {
                    writeSseEvent(client.res, "status", parsed);
                    if (parsed.status === "live" || parsed.status === "failed") {
                        writeSseEvent(client.res, "done", { status: parsed.status });
                        client.res.end();
                    }
                }
            }
        });
    }
    clients.add(entry);
}

async function removeSseClient(deploymentId: string, entry: SseClientEntry): Promise<void> {
    const clients = sseClients.get(deploymentId);
    if (!clients) return;
    clients.delete(entry);
    if (clients.size === 0) {
        sseClients.delete(deploymentId);
        await pubsub.unsubscribe(`logs-channel:${deploymentId}`);
    }
}

interface GitHubTreeItem {
    path: string;
    type: string;
}

async function inspectViaGitHubApi(
    owner: string,
    repo: string,
    branch?: string
): Promise<{ projects: DetectedProject[]; resolvedBranch: string } | null> {
    const ref = branch || "HEAD";
    const treeUrl = `https://api.github.com/repos/${owner}/${repo}/git/trees/${encodeURIComponent(ref)}?recursive=1`;

    const treeRes = await fetch(treeUrl, {
        headers: {
            Accept: "application/vnd.github+json",
            "User-Agent": "vercel-clone-inspector",
        },
    });

    if (!treeRes.ok) {
        return null;
    }

    const treeData = (await treeRes.json()) as { tree?: GitHubTreeItem[] };
    const treeItems = treeData.tree || [];

    const pkgPaths = treeItems
        .filter(
            (item) =>
                item.type === "blob" &&
                (item.path === "package.json" || item.path.endsWith("/package.json")) &&
                !item.path.includes("node_modules/") &&
                item.path.split("/").length <= 4
        )
        .map((item) => item.path);

    let resolvedBranch = branch || "";
    if (!resolvedBranch) {
        const repoRes = await fetch(`https://api.github.com/repos/${owner}/${repo}`, {
            headers: {
                Accept: "application/vnd.github+json",
                "User-Agent": "vercel-clone-inspector",
            },
        });
        if (repoRes.ok) {
            const repoMeta = (await repoRes.json()) as { default_branch?: string };
            resolvedBranch = repoMeta.default_branch || "main";
        } else {
            resolvedBranch = "main";
        }
    }

    const projects = await Promise.all(
        pkgPaths.map(async (pkgPath) => {
            const dir = pkgPath === "package.json" ? "" : pkgPath.slice(0, -"/package.json".length);
            const rawUrl = `https://raw.githubusercontent.com/${owner}/${repo}/${encodeURIComponent(resolvedBranch)}/${pkgPath}`;
            try {
                const rawRes = await fetch(rawUrl);
                if (!rawRes.ok) return null;
                const pkg = (await rawRes.json()) as Record<string, unknown>;
                return classifyPackageJson(dir, pkg);
            } catch {
                return null;
            }
        })
    );

    return {
        projects: projects.filter((p): p is DetectedProject => p !== null),
        resolvedBranch,
    };
}

function sortProjects(projects: DetectedProject[]): DetectedProject[] {
    const priority: Record<DetectedProject["kind"], number> = {
        frontend: 0,
        other: 1,
        backend: 2,
    };
    return [...projects].sort((a, b) => {
        const diff = priority[a.kind] - priority[b.kind];
        if (diff !== 0) return diff;
        if (a.dir === ".") return -1;
        if (b.dir === ".") return 1;
        return a.dir.localeCompare(b.dir);
    });
}

app.post("/inspect", async (req, res) => {
    try {
        const rawRepoUrl = req.body?.repoUrl;
        if (typeof rawRepoUrl !== "string" || !rawRepoUrl.trim()) {
            res.status(400).json({ error: "Repository URL is required." });
            return;
        }

        const parsed = parseRepoUrl(rawRepoUrl);
        let projects: DetectedProject[] = [];
        let resolvedBranch = parsed.branch || "";

        if (parsed.isGitHub && parsed.owner && parsed.repo) {
            try {
                const ghResult = await inspectViaGitHubApi(parsed.owner, parsed.repo, parsed.branch);
                if (ghResult) {
                    projects = ghResult.projects;
                    resolvedBranch = ghResult.resolvedBranch;
                }
            } catch {
                // Fall back to shallow git clone below
            }
        }

        if (projects.length === 0) {
            const inspectId = `inspect-${generateRandomId()}`;
            const tempPath = path.join(process.cwd(), "dist", "output", inspectId);
            try {
                const cloneArgs = ["--depth", "1"];
                if (parsed.branch) {
                    cloneArgs.push("--branch", parsed.branch);
                }
                await simpleGit().clone(parsed.cloneUrl, tempPath, cloneArgs);
                projects = findPackageJsonDirs(tempPath);
            } finally {
                fs.rmSync(tempPath, { recursive: true, force: true });
            }
        }

        const sortedProjects = sortProjects(projects);

        res.json({
            cloneUrl: parsed.cloneUrl,
            branch: resolvedBranch || undefined,
            suggestedDir: parsed.suggestedDir || undefined,
            projects: sortedProjects,
        });
    } catch (error) {
        const message = error instanceof Error ? error.message : "Failed to inspect repository.";
        res.status(400).json({ error: message });
    }
});

async function runIngestionPipeline(
    projectId: string,
    cloneUrl: string,
    rootDir: string,
    branch: string | undefined
): Promise<void> {
    const folderPath = path.join(process.cwd(), "dist", "output", projectId);
    const logger = new DeploymentLogger(publisher, projectId);

    try {
        logger.log(
            "system",
            `Cloning ${cloneUrl}${branch ? ` (branch: ${branch})` : ""}...`
        );

        const cloneArgs = ["--depth", "1"];
        if (branch) {
            cloneArgs.push("--branch", branch);
        }
        await simpleGit().clone(cloneUrl, folderPath, cloneArgs);

        const targetPath = rootDir ? path.join(folderPath, rootDir) : folderPath;
        if (!fs.existsSync(targetPath) || !fs.statSync(targetPath).isDirectory()) {
            const errMsg = `Selected directory "${rootDir || "."}" was not found in repository.`;
            logger.log("stderr", errMsg);
            await logger.setStatus("failed", { error: errMsg });
            return;
        }

        await logger.setStatus("uploading");
        const files = getAllFiles(folderPath);
        logger.log("system", `Clone complete. Uploading ${files.length} source files to S3...`);

        await Promise.all(
            files.map(async (file) => {
                const s3Key = `output/${projectId}/${path.relative(folderPath, file).replace(/\\/g, "/")}`;
                await uploadFile(s3Key, file);
            })
        );

        logger.log(
            "system",
            `Source uploaded. Queuing for build worker (target directory: ${rootDir || "."}).`
        );
        await logger.setStatus("queued");
        await publisher.lPush("build-queue", projectId);
    } catch (error) {
        const message = error instanceof Error ? error.message : "Deployment failed during ingestion.";
        console.error(`[Deploy Error] ${projectId}:`, message);
        logger.log("stderr", `Ingestion failed: ${message}`);
        await logger.setStatus("failed", { error: message });
    } finally {
        fs.rmSync(folderPath, { recursive: true, force: true });
    }
}

app.post("/deploy", async (req, res) => {
    const rawRepoUrl = req.body?.repoUrl;
    if (typeof rawRepoUrl !== "string" || !rawRepoUrl.trim()) {
        res.status(400).json({ error: "Repository URL is required." });
        return;
    }

    try {
        const parsed = parseRepoUrl(rawRepoUrl);
        const requestedDir = typeof req.body?.rootDir === "string" ? req.body.rootDir : parsed.suggestedDir;
        const rootDir = normalizeRootDir(requestedDir);
        const branch =
            typeof req.body?.branch === "string" && req.body.branch.trim()
                ? req.body.branch.trim()
                : parsed.branch;

        const projectId = generateRandomId();

        await publisher.hSet("status", projectId, "cloning");
        await publisher.hSet(`deployment:${projectId}`, {
            repoUrl: parsed.cloneUrl,
            rootDir,
            branch: branch || "",
            status: "cloning",
        });

        // Respond immediately so the frontend can open the SSE stream right away
        res.status(202).json({
            id: projectId,
            cloneUrl: parsed.cloneUrl,
            rootDir: rootDir || ".",
            branch: branch || undefined,
        });

        void runIngestionPipeline(projectId, parsed.cloneUrl, rootDir, branch);
    } catch (error) {
        const message = error instanceof Error ? error.message : "Invalid deployment request.";
        res.status(400).json({ error: message });
    }
});

app.get("/logs/:id/stream", async (req, res) => {
    const id = req.params.id;
    if (!id) {
        res.status(400).json({ error: "Missing deployment id." });
        return;
    }

    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders?.();

    const entry: SseClientEntry = {
        res,
        ready: false,
        lastSeq: 0,
        buffer: [],
    };

    const heartbeat = setInterval(() => {
        res.write(": heartbeat\n\n");
    }, 20000);

    let closed = false;
    req.on("close", () => {
        closed = true;
        clearInterval(heartbeat);
        void removeSseClient(id, entry);
    });

    await addSseClient(id, entry);
    if (closed) return;

    const [rawHistory, status, meta] = await Promise.all([
        subscriber.lRange(`logs:${id}`, 0, -1),
        subscriber.hGet("status", id),
        subscriber.hGetAll(`deployment:${id}`),
    ]);

    if (closed) return;

    const history: LogPayload[] = [];
    for (const item of rawHistory) {
        try {
            const parsed = JSON.parse(item) as LogPayload;
            history.push(parsed);
            if (parsed.seq > entry.lastSeq) {
                entry.lastSeq = parsed.seq;
            }
        } catch {
            // Skip malformed log line
        }
    }

    writeSseEvent(res, "init", {
        status: status || meta.status || "cloning",
        rootDir: meta.rootDir || "",
        branch: meta.branch || "",
        error: meta.error || null,
        url: meta.url || null,
        logs: history,
    });

    const currentStatus = status || meta.status;
    if (currentStatus === "live" || currentStatus === "failed") {
        writeSseEvent(res, "done", { status: currentStatus });
        clearInterval(heartbeat);
        await removeSseClient(id, entry);
        res.end();
        return;
    }

    entry.ready = true;
    for (const rawMsg of entry.buffer) {
        try {
            const parsed = JSON.parse(rawMsg) as LogPayload | StatusPayload;
            if (parsed.type === "log") {
                if (parsed.seq <= entry.lastSeq) continue;
                entry.lastSeq = parsed.seq;
                writeSseEvent(res, "log", parsed);
            } else if (parsed.type === "status") {
                writeSseEvent(res, "status", parsed);
                if (parsed.status === "live" || parsed.status === "failed") {
                    writeSseEvent(res, "done", { status: parsed.status });
                    clearInterval(heartbeat);
                    await removeSseClient(id, entry);
                    res.end();
                    return;
                }
            }
        } catch {
            // Ignore malformed buffered message
        }
    }
    entry.buffer = [];
});

app.get("/status", async (req, res) => {
    const id = req.query.id;
    if (typeof id !== "string" || !id) {
        res.status(400).json({ error: "Missing deployment id." });
        return;
    }

    const [status, meta] = await Promise.all([
        subscriber.hGet("status", id),
        subscriber.hGetAll(`deployment:${id}`),
    ]);

    res.json({
        status,
        rootDir: meta.rootDir || "",
        branch: meta.branch || "",
        error: meta.error || null,
        url: meta.url || null,
    });
});

const PORT = Number(process.env.PORT) || 3000;

app.listen(PORT, () => {
    console.log(`Server started on port ${PORT}`);
});
