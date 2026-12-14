import express from "express";
import AWS from "aws-sdk";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";
import { createClient } from "redis";
import { resolveSubdomainFromDb } from "./supabase.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../.env") });
dotenv.config();

const s3Client = new AWS.S3({
    endpoint: process.env.AWS_ENDPOINT as string,
    accessKeyId: process.env.AWS_ACCESS_KEY_ID as string,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY as string,
});

const redisUrl = process.env.REDIS_URL || "redis://127.0.0.1:6379";
const redisClient = createClient({ url: redisUrl });
redisClient.on("error", (err) => console.error("[Redis Error]", err));
await redisClient.connect();

const app = express();

const MIME_TYPES: Record<string, string> = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".mjs": "application/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".gif": "image/gif",
    ".ico": "image/x-icon",
    ".woff2": "font/woff2",
    ".woff": "font/woff",
    ".txt": "text/plain; charset=utf-8",
    ".wasm": "application/wasm",
};

function getMimeType(filePath: string): string {
    const ext = path.posix.extname(filePath).toLowerCase();
    return MIME_TYPES[ext] || "application/octet-stream";
}

app.get(/(.*)/, async (req, res) => {
    const host = req.hostname.toLowerCase();
    const subdomain = host.split(".")[0] || "";
    const normalizedReqPath = path.posix.normalize(req.path || "/");
    if (normalizedReqPath.split("/").includes("..")) {
        res.status(400).send("Invalid path.");
        return;
    }

    const filePath = normalizedReqPath === "/" ? "/index.html" : normalizedReqPath;

    // Resolve alias & dist prefix from Redis (<1ms); on Redis miss, fall back to Supabase and warm cache
    let resolvedId = (subdomain && (await redisClient.get(`alias:${subdomain}`))) || "";
    let distPrefix =
        (resolvedId && (await redisClient.get(`dist-prefix:${resolvedId}`))) || "";

    if (!distPrefix && subdomain) {
        const directPrefix = await redisClient.get(`dist-prefix:${resolvedId || subdomain}`);
        if (directPrefix) {
            if (!resolvedId) resolvedId = subdomain;
            distPrefix = directPrefix;
        } else {
            const dbResolved = await resolveSubdomainFromDb(subdomain);
            if (dbResolved?.isExpired) {
                res.status(404).send("Deployment expired.");
                return;
            }
            if (dbResolved) {
                resolvedId = dbResolved.resolvedId;
                distPrefix = dbResolved.distPrefix;
                const cacheTasks: Array<Promise<unknown>> = [
                    redisClient.set(`dist-prefix:${resolvedId}`, distPrefix),
                ];
                if (dbResolved.hadAlias) {
                    cacheTasks.push(redisClient.set(`alias:${subdomain}`, resolvedId));
                }
                void Promise.all(cacheTasks);
            }
        }
    }

    if (!resolvedId) {
        resolvedId = subdomain;
    }
    if (!distPrefix) {
        distPrefix = `dist/${resolvedId}`;
    }

    console.log(`[Request] Host: ${host}, Subdomain: ${subdomain}, Resolved ID: ${resolvedId}, Prefix: ${distPrefix}, Path: ${filePath}`);

    const r2Key = `${distPrefix}${filePath}`;

    try {
        const content = await s3Client
            .getObject({
                Bucket: "vercel",
                Key: r2Key,
            })
            .promise();

        console.log(`[S3] Successfully fetched: ${r2Key}`);
        res.setHeader("Content-Type", getMimeType(filePath));
        res.send(content.Body);
    } catch (error) {
        // SPA fallback: serve index.html for extensionless client-side routes (e.g. /about, /login)
        if (!path.posix.extname(filePath)) {
            const indexKey = `${distPrefix}/index.html`;
            try {
                const indexContent = await s3Client
                    .getObject({
                        Bucket: "vercel",
                        Key: indexKey,
                    })
                    .promise();

                console.log(`[S3] SPA fallback served: ${indexKey} for ${filePath}`);
                res.setHeader("Content-Type", "text/html; charset=utf-8");
                res.send(indexContent.Body);
                return;
            } catch {
                // Fall through to 404 if index.html does not exist either
            }
        }

        console.error(`[Error] Failed to fetch ${r2Key}:`, (error as Error).message);
        res.status(404).send("File not found or Deployment not ready.");
    }
});

const PORT = Number(process.env.PORT) || 3001;

app.listen(PORT, () => {
    console.log(`Server started on port ${PORT}`);
});
