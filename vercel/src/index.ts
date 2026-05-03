import express from "express";
import cors from "cors";
import { simpleGit } from "simple-git";
import { uploadFile } from "./aws.js";
import { generateRandomId } from "./utils.js";
import path from "path";
import { getAllFiles } from "./file.js";
import { createClient } from "redis";


const publisher = createClient();
publisher.connect();

const subscriber = createClient();
subscriber.connect();

const app = express();
app.use(cors());
app.use(express.json());

// app.post("/deploy", async (req, res) => {
//     const repoUrl: string = req.body.repoUrl;  //this is the github url from the frontend
//     const projectId = generateRandomId();
//     const folderPath = path.join(process.cwd(), "dist", "output", projectId);

//     await simpleGit().clone(repoUrl, folderPath);

//     const files = getAllFiles(folderPath);

// Upload files to S3
// files.forEach(async (file) => {
//     // Use relative path as the S3 key (e.g., output/abcde/index.html)
//     // const s3Key = path.relative(folderPath, file).replace(/\\/g, "/");
//     const s3Key = `output/${projectId}/${path.relative(folderPath, file).replace(/\\/g, "/")}`;
//     // s3Key: output/abc123/index.html  
//     await uploadFile(s3Key, file);
// })

//     files.forEach(async file => {
//         await uploadFile(file.slice(__dirname.length + 1), file);
//     })


//     publisher.lPush("build-queue", projectId);

//     res.json({
//         id: projectId
//     })

// });


app.post("/deploy", async (req, res) => {
    const repoUrl: string = req.body.repoUrl;
    const projectId = generateRandomId();
    const folderPath = path.join(process.cwd(), "dist", "output", projectId);

    await simpleGit().clone(repoUrl, folderPath);

    const files = getAllFiles(folderPath);

    await Promise.all(files.map(async (file) => {
        const s3Key = `output/${projectId}/${path.relative(folderPath, file).replace(/\\/g, "/")}`;
        await uploadFile(s3Key, file);
    }));

    await publisher.lPush("build-queue", projectId);
    publisher.hSet("status", projectId, "uploaded");
    res.json({ id: projectId });
});

app.get("/status", async (req, res) => {
    const id = req.query.id;
    const response = await subscriber.hGet("status", id as string);
    res.json({
        status: response
    })
})


app.listen(3000, () => {
    console.log("Server started on port 3000");
});