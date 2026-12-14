import dotenv from "dotenv";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { createClient } from "redis";
import { copyFinalDist, downloads3Folder } from "./aws.js";
import { DeploymentLogger } from "./logs.js";
import {
    fetchWorkerDeploymentEnvVars,
    fetchWorkerDeploymentRow,
    updateWorkerDeployment,
    upsertWorkerAlias,
} from "./supabase.js";
import { buildProject } from "./utils.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../.env") });
dotenv.config();

const redisUrl = process.env.REDIS_URL || "redis://127.0.0.1:6379";
const deployProtocol = process.env.DEPLOY_PROTOCOL || "http";
const deployBaseDomain = process.env.DEPLOY_BASE_DOMAIN || "localhost:3001";

const subscriber = createClient({ url: redisUrl });
subscriber.connect();

const publisher = createClient({ url: redisUrl });
publisher.connect();

function buildOwnerPrefixFromIdentity(userId?: unknown, userEmail?: unknown): string {
    if (typeof userId !== "string" || !userId) return "guest";
    const rawEmail = typeof userEmail === "string" && userEmail ? userEmail : userId;
    const raw = rawEmail.trim().toLowerCase();
    const safe = raw.replace(/[^a-z0-9@._+-]/g, "_").replace(/\.{2,}/g, ".");
    return `users/${safe || userId}`;
}

async function main() {
    while (true) {
        const pub = await subscriber.brPop("build-queue", 0);
        const id = pub?.element;
        if (!id) continue;

        console.log("[Worker] Processing deployment:", id);
        const startedAt = Date.now();
        const localWorkDir = path.join(process.cwd(), "dist", "output", id);
        const logger = new DeploymentLogger(publisher, id);

        try {
            await logger.initSeq();
            let meta = await publisher.hGetAll(`deployment:${id}`);
            if (!meta.status) {
                const dbRow = await fetchWorkerDeploymentRow(id);
                if (dbRow) {
                    const fallbackPrefix =
                        typeof dbRow.s3_prefix === "string" && dbRow.s3_prefix
                            ? dbRow.s3_prefix
                            : buildOwnerPrefixFromIdentity(dbRow.user_id, dbRow.user_email);
                    meta = {
                        repoUrl: typeof dbRow.repo_url === "string" ? dbRow.repo_url : "",
                        rootDir: typeof dbRow.root_dir === "string" ? dbRow.root_dir : "",
                        branch: typeof dbRow.branch === "string" ? dbRow.branch : "",
                        aliasId: typeof dbRow.alias_id === "string" && dbRow.alias_id ? dbRow.alias_id : id,
                        redeployOf: typeof dbRow.redeploy_of === "string" ? dbRow.redeploy_of : "",
                        userId: typeof dbRow.user_id === "string" ? dbRow.user_id : "",
                        userEmail: typeof dbRow.user_email === "string" ? dbRow.user_email : "",
                        s3Prefix: fallbackPrefix,
                        expiresAt: typeof dbRow.expires_at === "string" ? dbRow.expires_at : "",
                        status: typeof dbRow.status === "string" ? dbRow.status : "cloning",
                    };
                    await publisher.hSet(`deployment:${id}`, meta);
                }
            }
            const rootDir = meta.rootDir || "";
            const aliasId = meta.aliasId || id;
            const userId = meta.userId || null;
            const s3Prefix = meta.s3Prefix || "";
            const outputPrefix = s3Prefix ? `${s3Prefix}/output/${id}/` : `output/${id}/`;

            await logger.setStatus("building");
            await updateWorkerDeployment(id, { status: "building" });
            logger.log("system", `Worker picked up build job for ${id} (rootDir: ${rootDir || "."}).`);
            logger.log("system", `Downloading source files from S3...`);
            await logger.flush();

            await downloads3Folder(outputPrefix, id);
            logger.log("system", `Source files downloaded. Starting build...`);

            const rawEnv = await publisher.get(`deployment-env:${id}`);
            const buildEnvVars: Record<string, string> = {};
            if (rawEnv) {
                try {
                    const parsedEnv = JSON.parse(rawEnv) as {
                        items?: Array<{ key?: string; value?: string }>;
                    };
                    for (const item of parsedEnv.items || []) {
                        if (typeof item.key === "string" && typeof item.value === "string") {
                            buildEnvVars[item.key] = item.value;
                        }
                    }
                } catch {
                    // Ignore malformed env JSON
                }
            } else {
                const dbEnvItems = await fetchWorkerDeploymentEnvVars(id);
                if (dbEnvItems && dbEnvItems.length > 0) {
                    await publisher.set(`deployment-env:${id}`, JSON.stringify({ items: dbEnvItems }));
                    for (const item of dbEnvItems) {
                        buildEnvVars[item.key] = item.value;
                    }
                }
            }

            await buildProject(
                id,
                rootDir,
                (stream, chunk) => {
                    logger.log(stream, chunk);
                },
                buildEnvVars
            );
            await logger.flush();

            await logger.setStatus("deploying");
            await updateWorkerDeployment(id, { status: "deploying" });
            logger.log("system", `Build succeeded. Uploading static artifacts to S3...`);
            await logger.flush();

            const distBase = await copyFinalDist(id, rootDir, s3Prefix);

            // Atomically point dist-prefix & alias:<aliasId> to this build only after all artifacts succeed
            await publisher.set(`dist-prefix:${id}`, distBase);
            await publisher.set(`alias:${aliasId}`, id);
            await upsertWorkerAlias(aliasId, id, userId);

            const durationSec = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
            const deployUrl = `${deployProtocol}://${aliasId}.${deployBaseDomain}`;
            const snapshotUrl = `${deployProtocol}://${id}.${deployBaseDomain}`;

            logger.log(
                "system",
                `Deployment is live at ${deployUrl} (build ${id}, ${durationSec}s)`
            );
            await logger.setStatus("live", {
                url: deployUrl,
                snapshotUrl,
                aliasId,
                activeDeploymentId: id,
                duration: durationSec,
            });
            await updateWorkerDeployment(id, {
                status: "live",
                url: deployUrl,
                snapshot_url: snapshotUrl,
                alias_id: aliasId,
                s3_prefix: s3Prefix,
                dist_prefix: distBase,
                duration: durationSec,
            });
            console.log(
                `[Worker] Deployment ${id} (alias: ${aliasId}, dir: ${rootDir || "."}) is live in ${durationSec}s.`
            );
        } catch (error) {
            const message = error instanceof Error ? error.message : "Unknown build error.";
            console.error(`[Worker Error] Deployment ${id} failed:`, message);
            logger.log("stderr", `Build failed: ${message}`);
            await logger.setStatus("failed", { error: message });
            await updateWorkerDeployment(id, { status: "failed", error: message });
        } finally {
            fs.rmSync(localWorkDir, { recursive: true, force: true });
        }
    }
}

main();
