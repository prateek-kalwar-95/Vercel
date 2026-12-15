import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import fs from "fs";
import path from "path";
import { randomBytes } from "crypto";
import { fileURLToPath } from "url";
import { simpleGit } from "simple-git";
import { createClient } from "redis";
import { deleteS3Prefix, moveS3Prefix, uploadFile } from "./aws.js";
import { getAllFiles } from "./file.js";
import { DeploymentLogger, type LogPayload, type StatusPayload } from "./logs.js";
import {
    deleteActiveAliasRecord,
    deleteDeploymentRecord,
    fetchDeploymentById,
    fetchDeploymentEnvVars,
    fetchExpiredDeploymentIds,
    fetchUserDeployments,
    getActiveAliasOwner,
    insertDeploymentRecord,
    updateDeploymentRecord,
    upsertActiveAliasRecord,
    upsertDeploymentEnvVars,
    verifyAccessToken,
    type AuthenticatedUser,
} from "./supabase.js";
import {
    classifyPackageJson,
    createStaticHtmlProject,
    findPackageJsonDirs,
    generateRandomId,
    isIgnoredStaticHtmlDir,
    normalizeRootDir,
    normalizeSubdomain,
    parseRepoUrl,
    sanitizeEnvVars,
    type DetectedProject,
    type StoredEnvVarItem,
} from "./utils.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../.env") });
dotenv.config();

const MAX_GUEST_TTL_MINUTES = 3 * 60; // 3 hours max without sign-in
const MAX_USER_TTL_MINUTES = 48 * 60; // 2 days max for signed-in accounts
const MIN_TTL_MINUTES = 5;
const CLEANUP_INTERVAL_MS = 60 * 1000;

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

const rawCorsOrigin = process.env.CORS_ORIGIN?.trim();
const corsOrigins =
    !rawCorsOrigin || rawCorsOrigin === "*"
        ? "*"
        : rawCorsOrigin.split(",").map((origin) => origin.trim()).filter(Boolean);

const deployProtocol = process.env.DEPLOY_PROTOCOL || "http";
const deployBaseDomain = process.env.DEPLOY_BASE_DOMAIN || "localhost:3001";

function buildDeployUrl(subdomain: string): string {
    return `${deployProtocol}://${subdomain}.${deployBaseDomain}`;
}

function buildOwnerPrefixFromIdentity(userId?: string | null, userEmail?: string | null): string {
    if (!userId) return "guest";
    const raw = (userEmail || userId).trim().toLowerCase();
    const safe = raw.replace(/[^a-z0-9@._+-]/g, "_").replace(/\.{2,}/g, ".");
    return `users/${safe || userId}`;
}

function buildOwnerPrefix(user?: AuthenticatedUser | null): string {
    if (!user) return "guest";
    return buildOwnerPrefixFromIdentity(user.id, user.email || null);
}

async function getDeploymentMetaWithFallback(id: string): Promise<Record<string, string>> {
    const meta = await subscriber.hGetAll(`deployment:${id}`);
    if (meta.status) {
        return meta;
    }

    const row = await fetchDeploymentById(id);
    if (!row || row.status === "expired") {
        return {};
    }

    const s3Prefix =
        typeof row.s3_prefix === "string" && row.s3_prefix
            ? row.s3_prefix
            : buildOwnerPrefixFromIdentity(row.user_id, row.user_email ?? null);
    const hydrated: Record<string, string> = {
        repoUrl: row.repo_url || "",
        rootDir: row.root_dir || "",
        branch: row.branch || "",
        commitHash: row.commit_hash || "",
        commitMessage: row.commit_message || "",
        aliasId: row.alias_id || id,
        redeployOf: row.redeploy_of || "",
        userId: row.user_id || "",
        userEmail: row.user_email || "",
        s3Prefix,
        expiresAt: row.expires_at || "",
        status: row.status || "cloning",
        url: row.url || "",
        snapshotUrl: row.snapshot_url || "",
        duration:
            row.duration !== null && row.duration !== undefined ? String(row.duration) : "",
        error: row.error || "",
    };

    const tasks: Array<Promise<unknown>> = [
        publisher.hSet(`deployment:${id}`, hydrated),
        publisher.hSet("status", id, hydrated.status || "cloning"),
    ];
    if (row.dist_prefix) {
        tasks.push(publisher.set(`dist-prefix:${id}`, row.dist_prefix));
    } else if (hydrated.status === "live") {
        const computedDist = s3Prefix ? `${s3Prefix}/dist/${id}` : `dist/${id}`;
        tasks.push(publisher.set(`dist-prefix:${id}`, computedDist));
    }
    if (row.expires_at) {
        const expMs = new Date(row.expires_at).getTime();
        if (Number.isFinite(expMs)) {
            tasks.push(publisher.zAdd("expiring-deployments", { score: expMs, value: id }));
        }
    }
    await Promise.all(tasks);

    return hydrated;
}

async function getActiveAliasWithFallback(aliasId: string): Promise<string | null> {
    const cached = await subscriber.get(`alias:${aliasId}`);
    if (cached) return cached;

    const owner = await getActiveAliasOwner(aliasId);
    if (!owner?.deploymentId) return null;

    const targetMeta = await getDeploymentMetaWithFallback(owner.deploymentId);
    if (!targetMeta.status) return null;

    await publisher.set(`alias:${aliasId}`, owner.deploymentId);
    return owner.deploymentId;
}

async function getDeploymentEnvWithFallback(id: string): Promise<StoredEnvVarItem[]> {
    const rawEnv = await subscriber.get(`deployment-env:${id}`);
    if (rawEnv) {
        try {
            const parsed = JSON.parse(rawEnv) as { items?: StoredEnvVarItem[] };
            if (Array.isArray(parsed.items)) {
                return parsed.items;
            }
        } catch {
            return [];
        }
    }

    const dbItems = await fetchDeploymentEnvVars(id);
    if (dbItems && dbItems.length > 0) {
        await publisher.set(`deployment-env:${id}`, JSON.stringify({ items: dbItems }));
        return dbItems;
    }

    return [];
}

function normalizeRepoKey(raw?: string | null): string {
    return (raw || "").replace(/\.git$/i, "").trim().toLowerCase();
}

function normalizeDirKey(raw?: string | null): string {
    return (raw || "").trim().toLowerCase();
}

class AliasConflictError extends Error {
    constructor(subdomain: string, reason?: string) {
        super(
            reason ||
                `"${subdomain}.${deployBaseDomain}" is already taken. Please choose a different subdomain.`
        );
        this.name = "AliasConflictError";
    }
}

async function assertAliasAvailable(
    aliasId: string,
    requesterUserId: string | null,
    options: {
        currentDeploymentId?: string | undefined;
        allowGuestRedeployId?: string | undefined;
        repoUrl?: string | undefined;
        rootDir?: string | undefined;
    } = {}
): Promise<void> {
    const [redisTargetId, directDeploymentMeta, dbOwner] = await Promise.all([
        subscriber.get(`alias:${aliasId}`),
        subscriber.hGetAll(`deployment:${aliasId}`),
        getActiveAliasOwner(aliasId),
    ]);

    const existingTargetId =
        redisTargetId ||
        dbOwner?.deploymentId ||
        (directDeploymentMeta.status ? aliasId : null);

    if (!existingTargetId) {
        return;
    }

    if (options.currentDeploymentId && existingTargetId === options.currentDeploymentId) {
        return;
    }

    const targetMeta =
        existingTargetId === aliasId && directDeploymentMeta.status
            ? directDeploymentMeta
            : await getDeploymentMetaWithFallback(existingTargetId);

    // If the previously pointed deployment no longer exists or expired, the alias is free
    if (!targetMeta.status) {
        return;
    }

    const ownerUserId = targetMeta.userId || dbOwner?.userId || null;

    if (ownerUserId) {
        if (!requesterUserId || ownerUserId !== requesterUserId) {
            throw new AliasConflictError(aliasId);
        }

        if (options.repoUrl) {
            const sameRepo =
                normalizeRepoKey(targetMeta.repoUrl) === normalizeRepoKey(options.repoUrl);
            const sameDir =
                normalizeDirKey(targetMeta.rootDir) === normalizeDirKey(options.rootDir);
            if (!sameRepo || !sameDir) {
                throw new AliasConflictError(aliasId);
            }
        }
        return;
    }

    // Active guest deployment holds this alias: allow only when redeploying that same guest build
    if (
        options.allowGuestRedeployId &&
        (existingTargetId === options.allowGuestRedeployId || aliasId === options.allowGuestRedeployId)
    ) {
        return;
    }

    throw new AliasConflictError(aliasId);
}

function getClientIp(req: express.Request): string {
    const forwarded = req.headers["x-forwarded-for"];
    if (typeof forwarded === "string" && forwarded.length > 0) {
        return forwarded.split(",")[0]?.trim() || "unknown";
    }
    return req.ip || req.socket.remoteAddress || "unknown";
}

function extractToken(req: express.Request): string | null {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith("Bearer ")) {
        return authHeader.slice(7).trim();
    }
    if (typeof req.query.token === "string" && req.query.token.trim()) {
        return req.query.token.trim();
    }
    return null;
}

async function authorizeDeploymentAccess(
    req: express.Request,
    meta: Record<string, string>
): Promise<{ allowed: boolean; statusCode: number; error: string }> {
    if (!meta.userId) {
        return { allowed: true, statusCode: 200, error: "" };
    }
    const user = await verifyAccessToken(extractToken(req));
    if (!user) {
        return {
            allowed: false,
            statusCode: 401,
            error: "Sign in required to access this deployment.",
        };
    }
    if (meta.userId !== user.id) {
        return {
            allowed: false,
            statusCode: 403,
            error: "You do not own this deployment.",
        };
    }
    return { allowed: true, statusCode: 200, error: "" };
}

async function checkRateLimit(
    key: string,
    maxRequests: number,
    windowSeconds: number
): Promise<boolean> {
    const count = await publisher.incr(key);
    if (count === 1) {
        await publisher.expire(key, windowSeconds);
    }
    return count <= maxRequests;
}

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

async function purgeDeployment(
    id: string,
    options: { markExpiredInDb?: boolean } = {}
): Promise<{ deletedObjects: number; clearedAlias: string | null }> {
    const meta = await getDeploymentMetaWithFallback(id);
    const aliasId = meta.aliasId || id;
    const s3Prefix = meta.s3Prefix || "";
    const outputPrefix = s3Prefix ? `${s3Prefix}/output/${id}/` : `output/${id}/`;
    const distPrefix = s3Prefix ? `${s3Prefix}/dist/${id}/` : `dist/${id}/`;

    const [deletedOutput, deletedDist, currentAliasTarget] = await Promise.all([
        deleteS3Prefix(outputPrefix),
        deleteS3Prefix(distPrefix),
        getActiveAliasWithFallback(aliasId),
    ]);

    let clearedAlias: string | null = null;
    if (currentAliasTarget === id) {
        await publisher.del(`alias:${aliasId}`);
        await deleteActiveAliasRecord(aliasId);
        clearedAlias = aliasId;
    }

    await Promise.all([
        publisher.hDel("status", id),
        publisher.del(`deployment:${id}`),
        publisher.del(`deployment-env:${id}`),
        publisher.del(`logs:${id}`),
        publisher.del(`dist-prefix:${id}`),
        publisher.zRem("expiring-deployments", id),
    ]);

    if (options.markExpiredInDb) {
        await updateDeploymentRecord(id, { status: "expired" });
    } else {
        await deleteDeploymentRecord(id);
    }

    const activeClients = sseClients.get(id);
    if (activeClients) {
        for (const client of activeClients) {
            writeSseEvent(client.res, "done", {
                status: options.markExpiredInDb ? "expired" : "deleted",
            });
            client.res.end();
        }
        sseClients.delete(id);
        await pubsub.unsubscribe(`logs-channel:${id}`);
    }

    return {
        deletedObjects: deletedOutput + deletedDist,
        clearedAlias,
    };
}

async function cleanupExpiredDeployments(): Promise<void> {
    try {
        const now = Date.now();
        const [redisExpiredIds, dbExpiredIds] = await Promise.all([
            subscriber.zRangeByScore("expiring-deployments", 0, now),
            fetchExpiredDeploymentIds(),
        ]);
        const expiredIds = new Set([...redisExpiredIds, ...dbExpiredIds]);
        for (const id of expiredIds) {
            console.log(`[TTL Cleanup] Expiring deployment ${id}`);
            await purgeDeployment(id, { markExpiredInDb: true });
        }
    } catch (error) {
        console.error("[TTL Cleanup Error]", error);
    }
}

void cleanupExpiredDeployments();

setInterval(() => {
    void cleanupExpiredDeployments();
}, CLEANUP_INTERVAL_MS);

interface GitHubTreeItem {
    path: string;
    type: string;
}

interface StoredGitHubConnection {
    token: string;
    username: string;
    avatarUrl?: string;
    connectedAt: string;
}

const GITHUB_TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60;

async function getUserGitHubConnection(userId?: string | null): Promise<StoredGitHubConnection | null> {
    if (!userId) return null;
    const raw = await subscriber.get(`github-token:${userId}`);
    if (!raw) return null;
    try {
        return JSON.parse(raw) as StoredGitHubConnection;
    } catch {
        return null;
    }
}

function buildAuthenticatedCloneUrl(cloneUrl: string, githubToken?: string | null): string {
    if (!githubToken) return cloneUrl;
    try {
        const url = new URL(cloneUrl);
        if (url.hostname.toLowerCase() === "github.com") {
            return `https://x-access-token:${githubToken}@github.com${url.pathname}`;
        }
    } catch {
        // Fallback to unauthenticated URL
    }
    return cloneUrl;
}

function sanitizeGitMessage(message: string): string {
    const cleaned = message.replace(/x-access-token:[^@]+@/gi, "x-access-token:***@");
    if (/could not read Username|Authentication failed|terminal prompts disabled/i.test(cleaned)) {
        return "Repository not found or private. Connect your GitHub account to access private repositories.";
    }
    return cleaned;
}

function createNonInteractiveGit(baseDir?: string) {
    const git = baseDir ? simpleGit(baseDir) : simpleGit();
    return git.env({ ...process.env, GIT_TERMINAL_PROMPT: "0" });
}

async function inspectViaGitHubApi(
    owner: string,
    repo: string,
    branch?: string,
    githubToken?: string | null
): Promise<{ projects: DetectedProject[]; resolvedBranch: string } | null> {
    const ref = branch || "HEAD";
    const treeUrl = `https://api.github.com/repos/${owner}/${repo}/git/trees/${encodeURIComponent(ref)}?recursive=1`;

    const apiHeaders: Record<string, string> = {
        Accept: "application/vnd.github+json",
        "User-Agent": "pushport-inspector",
    };
    if (githubToken) {
        apiHeaders.Authorization = `Bearer ${githubToken}`;
    }

    const treeRes = await fetch(treeUrl, { headers: apiHeaders });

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
                item.path.split("/").length <= 6
        )
        .map((item) => item.path);

    const pkgDirs = new Set(
        pkgPaths.map((pkgPath) =>
            pkgPath === "package.json" ? "" : pkgPath.slice(0, -"/package.json".length)
        )
    );

    const ignoredHtmlSegment = /(^|\/)(node_modules|dist|build|out|\.git)\//;
    const allHtmlDirs = new Set(
        treeItems
            .filter(
                (item) =>
                    item.type === "blob" &&
                    (item.path === "index.html" || item.path.endsWith("/index.html")) &&
                    !ignoredHtmlSegment.test(item.path) &&
                    item.path.split("/").length <= 6
            )
            .map((item) =>
                item.path === "index.html" ? "" : item.path.slice(0, -"/index.html".length)
            )
    );

    const staticHtmlProjects = Array.from(allHtmlDirs)
        .filter((dir) => !isIgnoredStaticHtmlDir(dir, pkgDirs))
        .map((dir) => createStaticHtmlProject(dir));

    let resolvedBranch = branch || "";
    if (!resolvedBranch) {
        const repoRes = await fetch(`https://api.github.com/repos/${owner}/${repo}`, {
            headers: apiHeaders,
        });
        if (repoRes.ok) {
            const repoMeta = (await repoRes.json()) as { default_branch?: string };
            resolvedBranch = repoMeta.default_branch || "main";
        } else {
            resolvedBranch = "main";
        }
    }

    const rawHeaders: Record<string, string> = {};
    if (githubToken) {
        rawHeaders.Authorization = `Bearer ${githubToken}`;
    }

    const projects = await Promise.all(
        pkgPaths.map(async (pkgPath) => {
            const dir = pkgPath === "package.json" ? "" : pkgPath.slice(0, -"/package.json".length);
            const rawUrl = `https://raw.githubusercontent.com/${owner}/${repo}/${encodeURIComponent(resolvedBranch)}/${pkgPath}`;
            try {
                const rawRes = await fetch(rawUrl, { headers: rawHeaders });
                if (!rawRes.ok) return null;
                const pkg = (await rawRes.json()) as Record<string, unknown>;
                const publicSubdir = dir ? `${dir}/public` : "public";
                const hasIndexHtml = allHtmlDirs.has(dir) || allHtmlDirs.has(publicSubdir);
                return classifyPackageJson(dir, pkg, hasIndexHtml);
            } catch {
                return null;
            }
        })
    );

    const validProjects = projects.filter((p): p is DetectedProject => p !== null);
    for (const staticProject of staticHtmlProjects) {
        if (!validProjects.some((p) => p.dir === staticProject.dir)) {
            validProjects.push(staticProject);
        }
    }

    return {
        projects: validProjects,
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

async function getEnrichedUserDeployments(userId: string) {
    const result = await fetchUserDeployments(userId);
    const rows = result.deployments as Array<Record<string, any>>;

    const enrichedRows = await Promise.all(
        rows.map(async (row) => {
            const id = typeof row.id === "string" ? row.id : "";
            if (!id) return row;

            const [redisStatus, meta] = await Promise.all([
                subscriber.hGet("status", id),
                subscriber.hGetAll(`deployment:${id}`),
            ]);

            const liveStatus = redisStatus || meta.status || row.status;
            const aliasId = meta.aliasId || row.alias_id || id;
            const activeTarget = aliasId ? await subscriber.get(`alias:${aliasId}`) : null;
            if (activeTarget) {
                result.activeByAlias[aliasId] = activeTarget;
            } else if (aliasId && result.activeByAlias[aliasId]) {
                void publisher.set(`alias:${aliasId}`, result.activeByAlias[aliasId]);
            }

            const mergedRow: Record<string, any> = {
                ...row,
                status: liveStatus,
                branch: meta.branch || row.branch || null,
                commit_hash: meta.commitHash || row.commit_hash || null,
                commit_message: meta.commitMessage || row.commit_message || null,
                alias_id: aliasId,
                url: meta.url || row.url || null,
                snapshot_url: meta.snapshotUrl || row.snapshot_url || null,
                duration: meta.duration ? Number(meta.duration) : row.duration ?? null,
                error: meta.error || row.error || null,
                user_email: meta.userEmail || row.user_email || null,
                expires_at: meta.expiresAt || row.expires_at || null,
            };

            if (
                (liveStatus === "live" || liveStatus === "failed") &&
                row.status !== liveStatus
            ) {
                void updateDeploymentRecord(id, {
                    status: liveStatus,
                    url: mergedRow.url,
                    snapshot_url: mergedRow.snapshot_url,
                    alias_id: aliasId,
                    duration: mergedRow.duration,
                    error: mergedRow.error,
                });
            }

            return mergedRow;
        })
    );

    return {
        deployments: enrichedRows,
        activeByAlias: result.activeByAlias,
    };
}

app.get("/deployments", async (req, res) => {
    const user = await verifyAccessToken(extractToken(req));
    if (!user) {
        res.status(401).json({ error: "Sign in to load your saved deployments." });
        return;
    }

    const enriched = await getEnrichedUserDeployments(user.id);
    res.json(enriched);
});

app.post("/deployments/migrate", async (req, res) => {
    const user = await verifyAccessToken(extractToken(req));
    if (!user) {
        res.status(401).json({ error: "Sign in to migrate guest deployments." });
        return;
    }

    const rawMigrate: unknown[] = Array.isArray(req.body?.migrateIds) ? req.body.migrateIds : [];
    const rawDelete: unknown[] = Array.isArray(req.body?.deleteIds) ? req.body.deleteIds : [];

    const migrateIds: string[] = Array.from(
        new Set<string>(
            rawMigrate
                .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
                .map((v) => v.trim())
        )
    ).slice(0, 50);

    const migrateSet = new Set(migrateIds);
    const deleteIds: string[] = Array.from(
        new Set<string>(
            rawDelete
                .filter(
                    (v): v is string =>
                        typeof v === "string" && v.trim().length > 0 && !migrateSet.has(v.trim())
                )
                .map((v) => v.trim())
        )
    ).slice(0, 50);

    const migratedIds: string[] = [];
    const deletedIds: string[] = [];
    const missingIds: string[] = [];

    const targetPrefix = buildOwnerPrefix(user);

    for (const id of migrateIds) {
        const [redisStatus, meta] = await Promise.all([
            subscriber.hGet("status", id),
            getDeploymentMetaWithFallback(id),
        ]);

        if (!meta.status && !redisStatus) {
            missingIds.push(id);
            continue;
        }

        // Security guard: never allow claiming another user's deployment
        if (meta.userId && meta.userId !== user.id) {
            continue;
        }

        if (meta.userId === user.id) {
            migratedIds.push(id);
            continue;
        }

        const currentStatus = redisStatus || meta.status || "cloning";
        const isTerminal = currentStatus === "live" || currentStatus === "failed";
        const oldPrefix = meta.s3Prefix || "";
        let finalPrefix = oldPrefix;

        await publisher.zRem("expiring-deployments", id);

        if (isTerminal && oldPrefix !== targetPrefix) {
            const oldOutput = oldPrefix ? `${oldPrefix}/output/${id}/` : `output/${id}/`;
            const newOutput = `${targetPrefix}/output/${id}/`;
            const oldDist = oldPrefix ? `${oldPrefix}/dist/${id}/` : `dist/${id}/`;
            const newDist = `${targetPrefix}/dist/${id}/`;

            try {
                await moveS3Prefix(oldOutput, newOutput);
                await moveS3Prefix(oldDist, newDist);
                if (currentStatus === "live") {
                    await publisher.set(`dist-prefix:${id}`, `${targetPrefix}/dist/${id}`);
                }
                finalPrefix = targetPrefix;
            } catch (err) {
                console.error(`[Migrate R2 Move Error] ${id}:`, err);
            }
        }

        const aliasId = meta.aliasId || id;
        await publisher.hSet(`deployment:${id}`, {
            userId: user.id,
            userEmail: user.email || "",
            s3Prefix: finalPrefix,
            expiresAt: "",
        });

        const updatePatch: Record<string, unknown> = {
            user_id: user.id,
            user_email: user.email || null,
            s3_prefix: finalPrefix,
            expires_at: null,
        };
        if (currentStatus === "live") {
            updatePatch.dist_prefix = finalPrefix ? `${finalPrefix}/dist/${id}` : `dist/${id}`;
        }
        await updateDeploymentRecord(id, updatePatch);

        const currentAliasTarget = await getActiveAliasWithFallback(aliasId);
        if (currentAliasTarget === id) {
            await upsertActiveAliasRecord(aliasId, id, user.id);
        }

        migratedIds.push(id);
    }

    for (const id of deleteIds) {
        const meta = await getDeploymentMetaWithFallback(id);
        if (!meta.status) {
            missingIds.push(id);
            continue;
        }
        // Only purge unowned guest deployments via migration cleanup
        if (meta.userId) {
            continue;
        }
        await purgeDeployment(id);
        deletedIds.push(id);
    }

    const enriched = await getEnrichedUserDeployments(user.id);
    res.json({
        migratedIds,
        deletedIds,
        missingIds,
        deployments: enriched.deployments,
        activeByAlias: enriched.activeByAlias,
    });
});

app.post("/github/connect", async (req, res) => {
    const user = await verifyAccessToken(extractToken(req));
    if (!user) {
        res.status(401).json({ error: "Sign in required to connect GitHub." });
        return;
    }

    const providerToken = req.body?.providerToken;
    if (typeof providerToken !== "string" || !providerToken.trim()) {
        res.status(400).json({ error: "Missing GitHub access token." });
        return;
    }

    try {
        const ghRes = await fetch("https://api.github.com/user", {
            headers: {
                Accept: "application/vnd.github+json",
                Authorization: `Bearer ${providerToken.trim()}`,
                "User-Agent": "pushport-github-auth",
            },
        });

        if (!ghRes.ok) {
            res.status(401).json({ error: "Invalid or expired GitHub token." });
            return;
        }

        const ghUser = (await ghRes.json()) as { login?: string; avatar_url?: string };
        const connection: StoredGitHubConnection = {
            token: providerToken.trim(),
            username: ghUser.login || user.name || "github-user",
            connectedAt: new Date().toISOString(),
        };
        if (ghUser.avatar_url) {
            connection.avatarUrl = ghUser.avatar_url;
        }

        await publisher.set(`github-token:${user.id}`, JSON.stringify(connection), {
            EX: GITHUB_TOKEN_TTL_SECONDS,
        });

        res.json({
            connected: true,
            username: connection.username,
            avatarUrl: connection.avatarUrl || null,
        });
    } catch {
        res.status(500).json({ error: "Failed to verify GitHub connection." });
    }
});

app.get("/github/oauth/start", async (req, res) => {
    const user = await verifyAccessToken(extractToken(req));
    if (!user) {
        res.status(401).json({ error: "Sign in required to connect GitHub." });
        return;
    }

    const clientId = process.env.GITHUB_CLIENT_ID?.trim();
    const clientSecret = process.env.GITHUB_CLIENT_SECRET?.trim();
    if (!clientId || !clientSecret) {
        res.status(503).json({
            error: "GitHub OAuth is not configured on the backend yet (missing GITHUB_CLIENT_ID / GITHUB_CLIENT_SECRET).",
            code: "GITHUB_OAUTH_UNCONFIGURED",
        });
        return;
    }

    const rawRedirect = typeof req.query.redirect === "string" ? req.query.redirect : "/new";
    const redirectPath = rawRedirect.startsWith("/") && !rawRedirect.startsWith("//")
        ? rawRedirect
        : "/new";

    let frontendOrigin = `${deployProtocol}://${deployBaseDomain}`;
    if (typeof req.query.origin === "string") {
        try {
            const parsedOrigin = new URL(req.query.origin);
            if (parsedOrigin.protocol === "http:" || parsedOrigin.protocol === "https:") {
                frontendOrigin = parsedOrigin.origin;
            }
        } catch {
            // Keep default frontendOrigin
        }
    }

    const forwardedProto = req.headers["x-forwarded-proto"];
    const proto = typeof forwardedProto === "string"
        ? forwardedProto.split(",")[0]?.trim() || req.protocol
        : req.protocol;
    const host = (req.headers["x-forwarded-host"] as string | undefined) || req.get("host") || "localhost:3000";
    const callbackUrl = process.env.GITHUB_OAUTH_REDIRECT_URI?.trim() || `${proto}://${host}/github/oauth/callback`;

    const state = randomBytes(24).toString("hex");
    await publisher.set(
        `github-oauth-state:${state}`,
        JSON.stringify({
            userId: user.id,
            frontendOrigin,
            redirectPath,
            callbackUrl,
        }),
        { EX: 600 }
    );

    const authorizeUrl = new URL("https://github.com/login/oauth/authorize");
    authorizeUrl.searchParams.set("client_id", clientId);
    authorizeUrl.searchParams.set("redirect_uri", callbackUrl);
    authorizeUrl.searchParams.set("scope", "repo read:user");
    authorizeUrl.searchParams.set("state", state);

    res.json({ url: authorizeUrl.toString() });
});

app.get("/github/oauth/callback", async (req, res) => {
    const code = typeof req.query.code === "string" ? req.query.code : "";
    const state = typeof req.query.state === "string" ? req.query.state : "";
    const oauthError = typeof req.query.error === "string" ? req.query.error : "";
    const oauthErrorDesc = typeof req.query.error_description === "string" ? req.query.error_description : "";

    const defaultFrontend = `${deployProtocol}://${deployBaseDomain}`;
    if (!state) {
        res.redirect(`${defaultFrontend}/new?github_error=${encodeURIComponent("Missing OAuth state.")}`);
        return;
    }

    const stateKey = `github-oauth-state:${state}`;
    const rawState = await subscriber.get(stateKey);
    await publisher.del(stateKey);

    if (!rawState) {
        res.redirect(`${defaultFrontend}/new?github_error=${encodeURIComponent("GitHub connection session expired. Please try again.")}`);
        return;
    }

    let stateData: { userId: string; frontendOrigin: string; redirectPath: string; callbackUrl: string };
    try {
        stateData = JSON.parse(rawState);
    } catch {
        res.redirect(`${defaultFrontend}/new?github_error=${encodeURIComponent("Invalid OAuth state.")}`);
        return;
    }

    const redirectBase = `${stateData.frontendOrigin}${stateData.redirectPath}`;

    if (oauthError) {
        res.redirect(`${redirectBase}?github_error=${encodeURIComponent(oauthErrorDesc || oauthError)}`);
        return;
    }

    if (!code) {
        res.redirect(`${redirectBase}?github_error=${encodeURIComponent("Missing authorization code from GitHub.")}`);
        return;
    }

    const clientId = process.env.GITHUB_CLIENT_ID?.trim();
    const clientSecret = process.env.GITHUB_CLIENT_SECRET?.trim();
    if (!clientId || !clientSecret) {
        res.redirect(`${redirectBase}?github_error=${encodeURIComponent("Backend GitHub OAuth credentials are not configured.")}`);
        return;
    }

    try {
        const tokenRes = await fetch("https://github.com/login/oauth/access_token", {
            method: "POST",
            headers: {
                Accept: "application/json",
                "Content-Type": "application/json",
            },
            body: JSON.stringify({
                client_id: clientId,
                client_secret: clientSecret,
                code,
                redirect_uri: stateData.callbackUrl,
            }),
        });

        const tokenData = (await tokenRes.json()) as {
            access_token?: string;
            error?: string;
            error_description?: string;
        };

        if (!tokenRes.ok || !tokenData.access_token) {
            const msg = tokenData.error_description || tokenData.error || "Failed to exchange GitHub authorization code.";
            res.redirect(`${redirectBase}?github_error=${encodeURIComponent(msg)}`);
            return;
        }

        const ghRes = await fetch("https://api.github.com/user", {
            headers: {
                Accept: "application/vnd.github+json",
                Authorization: `Bearer ${tokenData.access_token}`,
                "User-Agent": "pushport-github-auth",
            },
        });

        if (!ghRes.ok) {
            res.redirect(`${redirectBase}?github_error=${encodeURIComponent("Failed to read GitHub user profile.")}`);
            return;
        }

        const ghUser = (await ghRes.json()) as { login?: string; avatar_url?: string };
        const connection: StoredGitHubConnection = {
            token: tokenData.access_token,
            username: ghUser.login || "github-user",
            connectedAt: new Date().toISOString(),
        };
        if (ghUser.avatar_url) {
            connection.avatarUrl = ghUser.avatar_url;
        }

        await publisher.set(`github-token:${stateData.userId}`, JSON.stringify(connection), {
            EX: GITHUB_TOKEN_TTL_SECONDS,
        });

        res.redirect(`${redirectBase}?github=connected`);
    } catch {
        res.redirect(`${redirectBase}?github_error=${encodeURIComponent("GitHub connection failed.")}`);
    }
});

app.get("/github/status", async (req, res) => {
    const user = await verifyAccessToken(extractToken(req));
    if (!user) {
        res.json({ connected: false });
        return;
    }

    const conn = await getUserGitHubConnection(user.id);
    if (!conn) {
        res.json({ connected: false });
        return;
    }

    res.json({
        connected: true,
        username: conn.username,
        avatarUrl: conn.avatarUrl || null,
    });
});

app.delete("/github/disconnect", async (req, res) => {
    const user = await verifyAccessToken(extractToken(req));
    if (!user) {
        res.status(401).json({ error: "Sign in required." });
        return;
    }

    await publisher.del(`github-token:${user.id}`);
    res.json({ connected: false });
});

app.get("/github/repos", async (req, res) => {
    const user = await verifyAccessToken(extractToken(req));
    if (!user) {
        res.status(401).json({ error: "Sign in required to list your repositories." });
        return;
    }

    const conn = await getUserGitHubConnection(user.id);
    if (!conn) {
        res.status(404).json({ error: "GitHub is not connected.", code: "GITHUB_NOT_CONNECTED" });
        return;
    }

    try {
        const ghRes = await fetch(
            "https://api.github.com/user/repos?sort=updated&per_page=100&affiliation=owner,collaborator,organization_member",
            {
                headers: {
                    Accept: "application/vnd.github+json",
                    Authorization: `Bearer ${conn.token}`,
                    "User-Agent": "pushport-repo-list",
                },
            }
        );

        if (ghRes.status === 401) {
            await publisher.del(`github-token:${user.id}`);
            res.status(401).json({
                error: "GitHub session expired. Please reconnect GitHub.",
                code: "GITHUB_REAUTH",
            });
            return;
        }

        if (!ghRes.ok) {
            res.status(502).json({ error: "Failed to fetch repositories from GitHub." });
            return;
        }

        const repos = (await ghRes.json()) as Array<{
            id: number;
            name: string;
            full_name: string;
            html_url: string;
            private: boolean;
            default_branch: string;
            updated_at: string;
            language: string | null;
            description: string | null;
        }>;

        res.json({
            username: conn.username,
            repos: repos.map((r) => ({
                id: r.id,
                name: r.name,
                fullName: r.full_name,
                url: r.html_url,
                private: r.private,
                defaultBranch: r.default_branch,
                updatedAt: r.updated_at,
                language: r.language,
                description: r.description,
            })),
        });
    } catch {
        res.status(500).json({ error: "Failed to fetch GitHub repositories." });
    }
});

app.post("/inspect", async (req, res) => {
    try {
        const allowed = await checkRateLimit(`ratelimit:inspect:${getClientIp(req)}`, 30, 60);
        if (!allowed) {
            res.status(429).json({ error: "Too many inspection requests. Try again in a minute." });
            return;
        }

        const rawRepoUrl = req.body?.repoUrl;
        if (typeof rawRepoUrl !== "string" || !rawRepoUrl.trim()) {
            res.status(400).json({ error: "Repository URL is required." });
            return;
        }

        const user = await verifyAccessToken(extractToken(req));
        const ghConn = await getUserGitHubConnection(user?.id);

        const parsed = parseRepoUrl(rawRepoUrl);
        let projects: DetectedProject[] = [];
        let resolvedBranch = parsed.branch || "";

        if (parsed.isGitHub && parsed.owner && parsed.repo) {
            try {
                const ghResult = await inspectViaGitHubApi(
                    parsed.owner,
                    parsed.repo,
                    parsed.branch,
                    ghConn?.token
                );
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
                const authCloneUrl = buildAuthenticatedCloneUrl(parsed.cloneUrl, ghConn?.token);
                await createNonInteractiveGit().clone(authCloneUrl, tempPath, cloneArgs);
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
        const rawMessage = error instanceof Error ? error.message : "Failed to inspect repository.";
        res.status(400).json({ error: sanitizeGitMessage(rawMessage) });
    }
});

async function runIngestionPipeline(
    projectId: string,
    cloneUrl: string,
    rootDir: string,
    branch: string | undefined,
    s3Prefix: string,
    githubToken?: string | null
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
        const authCloneUrl = buildAuthenticatedCloneUrl(cloneUrl, githubToken);
        await createNonInteractiveGit().clone(authCloneUrl, folderPath, cloneArgs);

        let resolvedBranch = branch || "";
        let commitHash = "";
        let commitMessage = "";
        try {
            const clonedGit = simpleGit(folderPath);
            const [logRes, branchRes] = await Promise.all([
                clonedGit.log({ maxCount: 1 }),
                resolvedBranch ? Promise.resolve(null) : clonedGit.branchLocal(),
            ]);
            if (!resolvedBranch && branchRes?.current) {
                resolvedBranch = branchRes.current;
            }
            if (logRes.latest?.hash) {
                commitHash = logRes.latest.hash.slice(0, 7);
            }
            if (logRes.latest?.message) {
                commitMessage = logRes.latest.message.split(/\r?\n/)[0]?.trim() || "";
            }
        } catch (gitMetaErr) {
            console.warn(`[Git Meta Warning] ${projectId}:`, gitMetaErr);
        }

        const targetPath = rootDir ? path.join(folderPath, rootDir) : folderPath;
        if (!fs.existsSync(targetPath) || !fs.statSync(targetPath).isDirectory()) {
            const errMsg = `Selected directory "${rootDir || "."}" was not found in repository.`;
            logger.log("stderr", errMsg);
            await logger.setStatus("failed", { error: errMsg });
            await updateDeploymentRecord(projectId, { status: "failed", error: errMsg });
            return;
        }

        await logger.setStatus("uploading", {
            ...(resolvedBranch ? { branch: resolvedBranch } : {}),
            ...(commitHash ? { commitHash } : {}),
            ...(commitMessage ? { commitMessage } : {}),
        });
        await updateDeploymentRecord(projectId, {
            status: "uploading",
            branch: resolvedBranch || null,
            commit_hash: commitHash || null,
            commit_message: commitMessage || null,
        });
        const files = getAllFiles(folderPath);
        const outputBase = s3Prefix ? `${s3Prefix}/output/${projectId}` : `output/${projectId}`;
        logger.log("system", `Clone complete. Uploading ${files.length} source files to ${outputBase}...`);

        await Promise.all(
            files.map(async (file) => {
                const s3Key = `${outputBase}/${path.relative(folderPath, file).replace(/\\/g, "/")}`;
                await uploadFile(s3Key, file);
            })
        );

        logger.log(
            "system",
            `Source uploaded. Queuing for build worker (target directory: ${rootDir || "."}).`
        );
        await logger.setStatus("queued");
        await updateDeploymentRecord(projectId, { status: "queued" });
        await publisher.lPush("build-queue", projectId);
    } catch (error) {
        const rawMessage = error instanceof Error ? error.message : "Deployment failed during ingestion.";
        const message = sanitizeGitMessage(rawMessage);
        console.error(`[Deploy Error] ${projectId}:`, message);
        logger.log("stderr", `Ingestion failed: ${message}`);
        await logger.setStatus("failed", { error: message });
        await updateDeploymentRecord(projectId, { status: "failed", error: message });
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
        const user = await verifyAccessToken(extractToken(req));
        const isGuest = !user;

        if (isGuest) {
            const allowed = await checkRateLimit(
                `ratelimit:deploy:day:guest:${getClientIp(req)}`,
                2,
                24 * 60 * 60
            );
            if (!allowed) {
                res.status(429).json({
                    error: "Guest limit reached (2 deployments/day). Sign in for higher limits and permanent hosting.",
                });
                return;
            }
        } else {
            const allowed = await checkRateLimit(
                `ratelimit:deploy:day:user:${user.id}`,
                4,
                24 * 60 * 60
            );
            if (!allowed) {
                res.status(429).json({
                    error: "Account deployment limit reached (4 deployments/day). Try again tomorrow.",
                });
                return;
            }
        }

        const parsed = parseRepoUrl(rawRepoUrl);
        const requestedDir = typeof req.body?.rootDir === "string" ? req.body.rootDir : parsed.suggestedDir;
        const rootDir = normalizeRootDir(requestedDir);
        const branch =
            typeof req.body?.branch === "string" && req.body.branch.trim()
                ? req.body.branch.trim()
                : parsed.branch;

        const projectId = generateRandomId();
        const hasRequestedAlias =
            typeof req.body?.aliasId === "string" && req.body.aliasId.trim().length > 0;
        const rawAlias = hasRequestedAlias
            ? normalizeSubdomain(req.body.aliasId)
            : projectId;
        const redeployOf =
            typeof req.body?.redeployOf === "string" ? req.body.redeployOf.trim() : "";

        if (hasRequestedAlias) {
            await assertAliasAvailable(rawAlias, user?.id || null, {
                allowGuestRedeployId: redeployOf || undefined,
                repoUrl: parsed.cloneUrl,
                rootDir,
            });
        }

        const rawTtl =
            req.body?.ttlMinutes === null || req.body?.ttlMinutes === undefined || req.body?.ttlMinutes === ""
                ? null
                : Number(req.body.ttlMinutes);

        let expiresAtMs: number | null = null;
        if (isGuest) {
            const guestMinutes =
                rawTtl !== null && Number.isFinite(rawTtl) && rawTtl > 0
                    ? Math.min(MAX_GUEST_TTL_MINUTES, Math.max(MIN_TTL_MINUTES, Math.round(rawTtl)))
                    : MAX_GUEST_TTL_MINUTES;
            expiresAtMs = Date.now() + guestMinutes * 60 * 1000;
        } else if (rawTtl !== null && Number.isFinite(rawTtl) && rawTtl > 0) {
            const userMinutes = Math.min(
                MAX_USER_TTL_MINUTES,
                Math.max(MIN_TTL_MINUTES, Math.round(rawTtl))
            );
            expiresAtMs = Date.now() + userMinutes * 60 * 1000;
        }

        const expiresAtIso = expiresAtMs ? new Date(expiresAtMs).toISOString() : null;

        const cleanRepoName = parsed.cloneUrl
            .replace(/\.git$/i, "")
            .split("/")
            .pop() || "unknown-repo";
        const displayName = rootDir ? `${cleanRepoName}/${rootDir}` : cleanRepoName;

        const s3Prefix = buildOwnerPrefix(user);
        const userEmail = user?.email || null;

        let resolvedEnvItems: StoredEnvVarItem[] = [];
        if (req.body?.envVars !== undefined) {
            resolvedEnvItems = sanitizeEnvVars(req.body.envVars);
        } else if (redeployOf) {
            const parentMeta = await getDeploymentMetaWithFallback(redeployOf);
            const parentAccess = await authorizeDeploymentAccess(req, parentMeta);
            if (parentAccess.allowed) {
                resolvedEnvItems = await getDeploymentEnvWithFallback(redeployOf);
            }
        }

        await publisher.hSet("status", projectId, "cloning");
        await publisher.hSet(`deployment:${projectId}`, {
            repoUrl: parsed.cloneUrl,
            rootDir,
            branch: branch || "",
            aliasId: rawAlias,
            redeployOf,
            userId: user?.id || "",
            userEmail: userEmail || "",
            s3Prefix,
            expiresAt: expiresAtIso || "",
            status: "cloning",
        });

        if (resolvedEnvItems.length > 0) {
            await publisher.set(
                `deployment-env:${projectId}`,
                JSON.stringify({ items: resolvedEnvItems })
            );
        }

        if (expiresAtMs) {
            await publisher.zAdd("expiring-deployments", {
                score: expiresAtMs,
                value: projectId,
            });
        }

        await insertDeploymentRecord({
            id: projectId,
            user_id: user?.id || null,
            user_email: userEmail,
            repo_url: parsed.cloneUrl,
            repo_name: displayName,
            root_dir: rootDir,
            branch: branch || null,
            alias_id: rawAlias,
            redeploy_of: redeployOf || null,
            status: "cloning",
            s3_prefix: s3Prefix,
            expires_at: expiresAtIso,
        });

        if (resolvedEnvItems.length > 0) {
            await upsertDeploymentEnvVars(projectId, resolvedEnvItems);
        }

        // Respond immediately so the frontend can open the SSE stream right away
        res.status(202).json({
            id: projectId,
            aliasId: rawAlias,
            redeployOf: redeployOf || undefined,
            expiresAt: expiresAtIso,
            isGuest,
            userEmail,
            s3Prefix,
            cloneUrl: parsed.cloneUrl,
            rootDir: rootDir || ".",
            branch: branch || undefined,
        });

        const ghConn = await getUserGitHubConnection(user?.id);
        void runIngestionPipeline(
            projectId,
            parsed.cloneUrl,
            rootDir,
            branch,
            s3Prefix,
            ghConn?.token
        );
    } catch (error) {
        const message = error instanceof Error ? error.message : "Invalid deployment request.";
        res.status(error instanceof AliasConflictError ? 409 : 400).json({ error: message });
    }
});

app.get("/logs/:id/stream", async (req, res) => {
    const id = req.params.id;
    if (!id) {
        res.status(400).json({ error: "Missing deployment id." });
        return;
    }

    const initialMeta = await getDeploymentMetaWithFallback(id);
    const access = await authorizeDeploymentAccess(req, initialMeta);
    if (!access.allowed) {
        res.status(access.statusCode).json({ error: access.error });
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
        getDeploymentMetaWithFallback(id),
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

    const aliasId = meta.aliasId || id;
    const activeDeploymentId = (await getActiveAliasWithFallback(aliasId)) || undefined;

    writeSseEvent(res, "init", {
        status: status || meta.status || "cloning",
        rootDir: meta.rootDir || "",
        branch: meta.branch || "",
        commitHash: meta.commitHash || null,
        commitMessage: meta.commitMessage || null,
        aliasId,
        activeDeploymentId: activeDeploymentId || null,
        redeployOf: meta.redeployOf || null,
        expiresAt: meta.expiresAt || null,
        duration: meta.duration ? Number(meta.duration) : null,
        error: meta.error || null,
        url: meta.url || null,
        snapshotUrl: meta.snapshotUrl || null,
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
        getDeploymentMetaWithFallback(id),
    ]);

    const access = await authorizeDeploymentAccess(req, meta);
    if (!access.allowed) {
        res.status(access.statusCode).json({ error: access.error });
        return;
    }

    const aliasId = meta.aliasId || id;
    const activeDeploymentId = await getActiveAliasWithFallback(aliasId);

    res.json({
        status: status || meta.status || null,
        rootDir: meta.rootDir || "",
        branch: meta.branch || "",
        commitHash: meta.commitHash || null,
        commitMessage: meta.commitMessage || null,
        aliasId,
        activeDeploymentId: activeDeploymentId || null,
        redeployOf: meta.redeployOf || null,
        expiresAt: meta.expiresAt || null,
        duration: meta.duration ? Number(meta.duration) : null,
        error: meta.error || null,
        url: meta.url || null,
        snapshotUrl: meta.snapshotUrl || null,
    });
});

app.get("/alias/:aliasId", async (req, res) => {
    try {
        const aliasId = normalizeSubdomain(req.params.aliasId || "");
        const deploymentId =
            typeof req.query.deploymentId === "string" ? req.query.deploymentId.trim() : "";

        const [activeDeploymentId, user] = await Promise.all([
            getActiveAliasWithFallback(aliasId),
            deploymentId ? verifyAccessToken(extractToken(req)) : Promise.resolve(null),
        ]);

        let available = !activeDeploymentId;
        let reason: string | undefined;
        let isSameDeployment = false;

        if (deploymentId) {
            const depMeta = await getDeploymentMetaWithFallback(deploymentId);
            isSameDeployment = activeDeploymentId === deploymentId;
            try {
                await assertAliasAvailable(aliasId, user?.id || null, {
                    currentDeploymentId: deploymentId,
                    repoUrl: depMeta.repoUrl,
                    rootDir: depMeta.rootDir,
                });
                available = true;
            } catch (err) {
                available = false;
                reason =
                    err instanceof Error
                        ? err.message
                        : `"${aliasId}.${deployBaseDomain}" is already taken.`;
            }
        } else if (activeDeploymentId) {
            reason = `"${aliasId}.${deployBaseDomain}" is already taken.`;
        }

        res.json({
            aliasId,
            activeDeploymentId: activeDeploymentId || null,
            available,
            isSameDeployment,
            reason,
            url: buildDeployUrl(aliasId),
        });
    } catch (error) {
        const message = error instanceof Error ? error.message : "Invalid alias.";
        res.status(400).json({ error: message });
    }
});

app.post("/deployments/:id/promote", async (req, res) => {
    try {
        const user = await verifyAccessToken(extractToken(req));
        if (!user) {
            res.status(401).json({
                error: "Sign in to use Instant Rollback or Promote.",
            });
            return;
        }

        const id = req.params.id;
        if (!id) {
            res.status(400).json({ error: "Missing deployment id." });
            return;
        }

        const [status, meta] = await Promise.all([
            subscriber.hGet("status", id),
            getDeploymentMetaWithFallback(id),
        ]);

        if (!status && !meta.status) {
            res.status(404).json({ error: `Deployment "${id}" not found.` });
            return;
        }

        if (meta.userId && meta.userId !== user.id) {
            res.status(403).json({ error: "You do not own this deployment." });
            return;
        }

        if ((status || meta.status) !== "live") {
            res.status(400).json({ error: "Only live deployments can be promoted or rolled back." });
            return;
        }

        const aliasId =
            typeof req.body?.aliasId === "string" && req.body.aliasId.trim()
                ? normalizeSubdomain(req.body.aliasId)
                : meta.aliasId || id;

        await assertAliasAvailable(aliasId, user.id, {
            currentDeploymentId: id,
            repoUrl: meta.repoUrl,
            rootDir: meta.rootDir,
        });

        const url = buildDeployUrl(aliasId);
        await publisher.set(`alias:${aliasId}`, id);
        await publisher.hSet(`deployment:${id}`, { aliasId, url });
        await updateDeploymentRecord(id, { alias_id: aliasId, url });
        await upsertActiveAliasRecord(aliasId, id, user.id);

        res.json({
            aliasId,
            activeDeploymentId: id,
            url,
        });
    } catch (error) {
        const message = error instanceof Error ? error.message : "Failed to promote deployment.";
        res.status(error instanceof AliasConflictError ? 409 : 400).json({ error: message });
    }
});

app.post("/deployments/:id/domain", async (req, res) => {
    try {
        const user = await verifyAccessToken(extractToken(req));
        if (!user) {
            res.status(401).json({
                error: "Sign in to assign custom domains.",
            });
            return;
        }

        const id = req.params.id;
        const rawDomain = req.body?.domain ?? req.body?.subdomain;
        if (!id || typeof rawDomain !== "string" || !rawDomain.trim()) {
            res.status(400).json({ error: "Subdomain or domain is required." });
            return;
        }

        const subdomain = normalizeSubdomain(rawDomain);

        const [status, meta] = await Promise.all([
            subscriber.hGet("status", id),
            getDeploymentMetaWithFallback(id),
        ]);

        if (!status && !meta.status) {
            res.status(404).json({ error: `Deployment "${id}" not found.` });
            return;
        }

        if (meta.userId && meta.userId !== user.id) {
            res.status(403).json({ error: "You do not own this deployment." });
            return;
        }

        if ((status || meta.status) !== "live") {
            res.status(400).json({ error: "Wait until the deployment is live before assigning a domain." });
            return;
        }

        await assertAliasAvailable(subdomain, user.id, {
            currentDeploymentId: id,
            repoUrl: meta.repoUrl,
            rootDir: meta.rootDir,
        });

        const previousAliasId = meta.aliasId;
        if (previousAliasId && previousAliasId !== subdomain && previousAliasId !== id) {
            const previousTarget = await getActiveAliasWithFallback(previousAliasId);
            if (previousTarget === id) {
                await Promise.all([
                    publisher.del(`alias:${previousAliasId}`),
                    deleteActiveAliasRecord(previousAliasId),
                ]);
            }
        }

        const url = buildDeployUrl(subdomain);
        await publisher.set(`alias:${subdomain}`, id);
        await publisher.hSet(`deployment:${id}`, { aliasId: subdomain, url });
        await updateDeploymentRecord(id, { alias_id: subdomain, url });
        await upsertActiveAliasRecord(subdomain, id, user.id);

        res.json({
            aliasId: subdomain,
            activeDeploymentId: id,
            url,
        });
    } catch (error) {
        const message = error instanceof Error ? error.message : "Failed to assign domain.";
        res.status(error instanceof AliasConflictError ? 409 : 400).json({ error: message });
    }
});

function maskEnvItemsForResponse(items: StoredEnvVarItem[]) {
    return items.map((item) => ({
        key: item.key,
        value: item.isSecret ? "" : item.value,
        isSecret: item.isSecret,
        updatedAt: item.updatedAt,
    }));
}

app.get("/deployments/:id/env", async (req, res) => {
    const id = req.params.id?.trim();
    if (!id) {
        res.status(400).json({ error: "Missing deployment id." });
        return;
    }

    const meta = await getDeploymentMetaWithFallback(id);
    if (!meta.status) {
        res.status(404).json({ error: `Deployment "${id}" not found.` });
        return;
    }

    const access = await authorizeDeploymentAccess(req, meta);
    if (!access.allowed) {
        res.status(access.statusCode).json({ error: access.error });
        return;
    }

    const items = await getDeploymentEnvWithFallback(id);
    res.json({ items: maskEnvItemsForResponse(items) });
});

app.put("/deployments/:id/env", async (req, res) => {
    try {
        const id = req.params.id?.trim();
        if (!id) {
            res.status(400).json({ error: "Missing deployment id." });
            return;
        }

        const meta = await getDeploymentMetaWithFallback(id);
        if (!meta.status) {
            res.status(404).json({ error: `Deployment "${id}" not found.` });
            return;
        }

        const access = await authorizeDeploymentAccess(req, meta);
        if (!access.allowed) {
            res.status(access.statusCode).json({ error: access.error });
            return;
        }

        const existingItems = await getDeploymentEnvWithFallback(id);
        const existingByKey: Record<string, StoredEnvVarItem> = {};
        for (const item of existingItems) {
            existingByKey[item.key] = item;
        }

        const sanitized = sanitizeEnvVars(req.body?.items ?? req.body?.envVars ?? [], existingByKey);
        if (sanitized.length === 0) {
            await publisher.del(`deployment-env:${id}`);
        } else {
            await publisher.set(`deployment-env:${id}`, JSON.stringify({ items: sanitized }));
        }
        await upsertDeploymentEnvVars(id, sanitized);

        res.json({ items: maskEnvItemsForResponse(sanitized) });
    } catch (error) {
        const message =
            error instanceof Error ? error.message : "Failed to save environment variables.";
        res.status(400).json({ error: message });
    }
});

app.delete("/deployments/:id", async (req, res) => {
    try {
        const id = req.params.id?.trim();
        if (!id) {
            res.status(400).json({ error: "Missing deployment id." });
            return;
        }

        const meta = await getDeploymentMetaWithFallback(id);
        const access = await authorizeDeploymentAccess(req, meta);
        if (!access.allowed) {
            res.status(access.statusCode).json({ error: access.error });
            return;
        }

        const scope =
            typeof req.query.scope === "string" ? req.query.scope.trim().toLowerCase() : "";
        const idsToPurge = new Set<string>([id]);

        if (scope === "project") {
            const targetRepo = normalizeRepoKey(meta.repoUrl);
            const targetDir = normalizeDirKey(meta.rootDir);

            if (meta.userId && targetRepo) {
                const { deployments } = await fetchUserDeployments(meta.userId);
                for (const row of deployments as Array<Record<string, unknown>>) {
                    const rowId = typeof row.id === "string" ? row.id : "";
                    const rowRepo = normalizeRepoKey(
                        typeof row.repo_url === "string" ? row.repo_url : ""
                    );
                    const rowDir = normalizeDirKey(
                        typeof row.root_dir === "string" ? row.root_dir : ""
                    );
                    if (rowId && rowRepo === targetRepo && rowDir === targetDir) {
                        idsToPurge.add(rowId);
                    }
                }
            }

            // Also verify any client-supplied related build IDs (covers unauthenticated guest builds)
            const rawRelated =
                typeof req.query.relatedIds === "string" ? req.query.relatedIds : "";
            const candidateIds = rawRelated
                .split(",")
                .map((v) => v.trim())
                .filter((v) => v && v !== id)
                .slice(0, 50);

            for (const candidateId of candidateIds) {
                if (idsToPurge.has(candidateId)) continue;
                const candidateMeta = await getDeploymentMetaWithFallback(candidateId);
                if (!candidateMeta.status) continue;
                const sameOwner = (candidateMeta.userId || "") === (meta.userId || "");
                const sameRepo = targetRepo
                    ? normalizeRepoKey(candidateMeta.repoUrl) === targetRepo
                    : false;
                const sameDir = normalizeDirKey(candidateMeta.rootDir) === targetDir;
                if (sameOwner && sameRepo && sameDir) {
                    idsToPurge.add(candidateId);
                }
            }
        }

        let totalDeletedObjects = 0;
        let clearedAlias: string | null = null;
        const deletedIds: string[] = [];

        for (const targetId of idsToPurge) {
            const result = await purgeDeployment(targetId);
            totalDeletedObjects += result.deletedObjects;
            if (result.clearedAlias) {
                clearedAlias = result.clearedAlias;
            }
            deletedIds.push(targetId);
        }

        res.json({
            deleted: true,
            id,
            deletedIds,
            deletedObjects: totalDeletedObjects,
            clearedAlias,
        });
    } catch (error) {
        const message = error instanceof Error ? error.message : "Failed to delete deployment.";
        console.error(`[Delete Error] ${req.params.id}:`, message);
        res.status(500).json({ error: message });
    }
});

const PORT = Number(process.env.PORT) || 3000;

app.listen(PORT, () => {
    console.log(`Server started on port ${PORT}`);
});
