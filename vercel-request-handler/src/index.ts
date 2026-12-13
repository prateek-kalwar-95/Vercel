import express from "express";
import AWS from "aws-sdk";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";
import { createClient } from "redis";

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

app.get(/(.*)/, async (req, res) => {
    const host = req.hostname.toLowerCase();
    const subdomain = host.split(".")[0] || "";
    let filePath = req.path;

    // Resolve alias pointer in Redis (e.g. alias:mpnzb -> 8prkx); falls back to subdomain
    const resolvedId = (subdomain && (await redisClient.get(`alias:${subdomain}`))) || subdomain;
    const distPrefix =
        (resolvedId && (await redisClient.get(`dist-prefix:${resolvedId}`))) ||
        `dist/${resolvedId}`;

    console.log(`[Request] Host: ${host}, Subdomain: ${subdomain}, Resolved ID: ${resolvedId}, Prefix: ${distPrefix}, Path: ${filePath}`);

    if (filePath === "/") {
        filePath = "/index.html";
    }

    const r2Key = `${distPrefix}${filePath}`;

    try {
        const content = await s3Client
            .getObject({
                Bucket: "vercel",
                Key: r2Key,
            })
            .promise();

        console.log(`[S3] Successfully fetched: ${r2Key}`);

        let type = "application/octet-stream";
        if (filePath.endsWith(".html")) type = "text/html";
        else if (filePath.endsWith(".css")) type = "text/css";
        else if (filePath.endsWith(".js")) type = "application/javascript";
        else if (filePath.endsWith(".json")) type = "application/json";
        else if (filePath.endsWith(".svg")) type = "image/svg+xml";
        else if (filePath.endsWith(".png")) type = "image/png";
        else if (filePath.endsWith(".jpg") || filePath.endsWith(".jpeg")) type = "image/jpeg";
        else if (filePath.endsWith(".ico")) type = "image/x-icon";

        res.setHeader("Content-Type", type);
        res.send(content.Body);
    } catch (error) {
        console.error(`[Error] Failed to fetch ${r2Key}:`, (error as Error).message);
        res.status(404).send("File not found or Deployment not ready.");
    }
});

const PORT = Number(process.env.PORT) || 3001;

app.listen(PORT, () => {
    console.log(`Server started on port ${PORT}`);
});
