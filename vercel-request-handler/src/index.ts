import express from "express";
import AWS from "aws-sdk";
import dotenv from "dotenv";
dotenv.config();

const s3Client = new AWS.S3({
    endpoint: process.env.AWS_ENDPOINT as string,
    accessKeyId: process.env.AWS_ACCESS_KEY_ID as string,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY as string,
});


const app = express();

app.get(/(.*)/, async (req, res) => {
    const host = req.hostname;
    const id = host.split(".")[0];
    let filePath = req.path;

    console.log(`[Request] Host: ${host}, ID: ${id}, Path: ${filePath}`);

    // Default to index.html if path is root
    if (filePath === "/") {
        filePath = "/index.html";
    }

    try {
        const content = await s3Client.getObject({
            Bucket: "vercel",
            Key: `dist/${id}${filePath}`
        }).promise();

        console.log(`[S3] Successfully fetched: dist/${id}${filePath}`);

        // Better MIME type handling
        let type = "application/octet-stream";
        if (filePath.endsWith(".html")) type = "text/html";
        else if (filePath.endsWith(".css")) type = "text/css";
        else if (filePath.endsWith(".js")) type = "application/javascript";
        else if (filePath.endsWith(".svg")) type = "image/svg+xml";
        else if (filePath.endsWith(".png")) type = "image/png";
        else if (filePath.endsWith(".jpg") || filePath.endsWith(".jpeg")) type = "image/jpeg";
        else if (filePath.endsWith(".ico")) type = "image/x-icon";

        res.setHeader("Content-Type", type);
        res.send(content.Body);
    } catch (error) {
        console.error(`[Error] Failed to fetch dist/${id}${filePath}:`, (error as any).message);
        res.status(404).send("File not found or Deployment not ready.");
    }
});

const PORT = Number(process.env.PORT) || 3001;

app.listen(PORT, () => {
    console.log(`Server started on port ${PORT}`);
});
