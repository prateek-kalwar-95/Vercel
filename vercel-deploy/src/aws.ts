import AWS from "aws-sdk";
import fs from "fs";
import path from "path";
import dotenv from "dotenv";
dotenv.config();

const s3Client = new AWS.S3({
    endpoint: process.env.AWS_ENDPOINT as string,
    accessKeyId: process.env.AWS_ACCESS_KEY_ID as string,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY as string,
});

export async function downloads3Folder(prefix: string) {
    console.log("downloading", prefix);
    const allFiles = await s3Client
        .listObjectsV2({
            Bucket: "vercel",
            Prefix: prefix,
        })
        .promise();

    const allPromises =
        allFiles.Contents?.map(async ({ Key }) => {
            return new Promise((resolve, reject) => {
                if (!Key) {
                    resolve("");
                    return;
                }
                const finalOutputPath = path.join(process.cwd(), "dist", Key);
                const dirName = path.dirname(finalOutputPath);
                if (!fs.existsSync(dirName)) {
                    fs.mkdirSync(dirName, {
                        recursive: true,
                    });
                }
                const outputFile = fs.createWriteStream(finalOutputPath);
                s3Client
                    .getObject({
                        Bucket: "vercel",
                        Key,
                    })
                    .createReadStream()
                    .on("error", reject)
                    .pipe(outputFile)
                    .on("finish", () => {
                        resolve("");
                    })
                    .on("error", reject);
            });
        }) || [];

    await Promise.all(allPromises);
}

const OUTPUT_CANDIDATES = ["dist", "build", "out"];

function resolveBuildOutputDir(baseDir: string, rootDir: string): string {
    for (const candidate of OUTPUT_CANDIDATES) {
        const candidatePath = path.join(baseDir, candidate);
        if (fs.existsSync(candidatePath) && fs.statSync(candidatePath).isDirectory()) {
            return candidatePath;
        }
    }

    const indexHtmlPath = path.join(baseDir, "index.html");
    if (fs.existsSync(indexHtmlPath)) {
        return baseDir;
    }

    throw new Error(
        `No build output directory (dist/, build/, or out/) found in ${rootDir || "."}.`
    );
}

export async function copyFinalDist(id: string, rootDir = "") {
    const baseDir = rootDir
        ? path.join(process.cwd(), "dist", "output", id, rootDir)
        : path.join(process.cwd(), "dist", "output", id);

    const folderPath = resolveBuildOutputDir(baseDir, rootDir);
    const allFiles = getAllFiles(folderPath);

    await Promise.all(
        allFiles.map((file) => {
            const s3Key = `dist/${id}/${path.relative(folderPath, file).replace(/\\/g, "/")}`;
            return uploadFile(s3Key, file);
        })
    );
}

const IGNORED_UPLOAD_DIRS = new Set(["node_modules", ".git"]);

const getAllFiles = (folderPath: string): string[] => {
    let response: string[] = [];

    const allFilesAndFolders = fs.readdirSync(folderPath, { withFileTypes: true });
    allFilesAndFolders.forEach((entry) => {
        if (IGNORED_UPLOAD_DIRS.has(entry.name)) {
            return;
        }
        const fullFilePath = path.join(folderPath, entry.name);
        if (entry.isDirectory()) {
            response = response.concat(getAllFiles(fullFilePath));
        } else {
            response.push(fullFilePath);
        }
    });
    return response;
};

const uploadFile = async (fileName: string, localFilePath: string) => {
    const fileContent = fs.readFileSync(localFilePath);
    const response = await s3Client
        .upload({
            Body: fileContent,
            Bucket: "vercel",
            Key: fileName,
        })
        .promise();
    console.log(response);
};
