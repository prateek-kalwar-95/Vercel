import dotenv from "dotenv";
import fs from "fs";
import path from "path";
import { createClient } from "redis";
import { copyFinalDist, downloads3Folder } from "./aws.js";
import { DeploymentLogger } from "./logs.js";
import { buildProject } from "./utils.js";

dotenv.config();

const redisUrl = process.env.REDIS_URL || "redis://127.0.0.1:6379";
const deployProtocol = process.env.DEPLOY_PROTOCOL || "http";
const deployBaseDomain = process.env.DEPLOY_BASE_DOMAIN || "localhost:3001";

const subscriber = createClient({ url: redisUrl });
subscriber.connect();

const publisher = createClient({ url: redisUrl });
publisher.connect();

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
            const meta = await publisher.hGetAll(`deployment:${id}`);
            const rootDir = meta.rootDir || "";
            const aliasId = meta.aliasId || id;

            await logger.setStatus("building");
            logger.log("system", `Worker picked up build job for ${id} (rootDir: ${rootDir || "."}).`);
            logger.log("system", `Downloading source files from S3...`);
            await logger.flush();

            await downloads3Folder(`output/${id}/`);
            logger.log("system", `Source files downloaded. Starting build...`);

            await buildProject(id, rootDir, (stream, chunk) => {
                logger.log(stream, chunk);
            });
            await logger.flush();

            await logger.setStatus("deploying");
            logger.log("system", `Build succeeded. Uploading static artifacts to S3...`);
            await logger.flush();

            await copyFinalDist(id, rootDir);

            // Atomically point alias:<aliasId> to this build only after all artifacts succeed
            await publisher.set(`alias:${aliasId}`, id);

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
            console.log(
                `[Worker] Deployment ${id} (alias: ${aliasId}, dir: ${rootDir || "."}) is live in ${durationSec}s.`
            );
        } catch (error) {
            const message = error instanceof Error ? error.message : "Unknown build error.";
            console.error(`[Worker Error] Deployment ${id} failed:`, message);
            logger.log("stderr", `Build failed: ${message}`);
            await logger.setStatus("failed", { error: message });
        } finally {
            fs.rmSync(localWorkDir, { recursive: true, force: true });
        }
    }
}

main();
