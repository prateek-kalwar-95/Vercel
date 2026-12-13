import AWS from "aws-sdk";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import dotenv from "dotenv";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, "../.env") });
dotenv.config();

const s3Client = new AWS.S3({
    endpoint: process.env.AWS_ENDPOINT as string,
    accessKeyId: process.env.AWS_ACCESS_KEY_ID as string,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY as string,
});

export async function downloads3Folder(prefix: string, id?: string) {
    console.log("downloading", prefix);
    const allKeys: string[] = [];
    let continuationToken: string | undefined;

    do {
        const listParams: AWS.S3.ListObjectsV2Request = {
            Bucket: "vercel",
            Prefix: prefix,
        };
        if (continuationToken) {
            listParams.ContinuationToken = continuationToken;
        }
        const page = await s3Client.listObjectsV2(listParams).promise();
        for (const obj of page.Contents || []) {
            if (obj.Key) allKeys.push(obj.Key);
        }
        continuationToken = page.IsTruncated ? page.NextContinuationToken : undefined;
    } while (continuationToken);

    const allPromises = allKeys.map((Key) => {
        return new Promise((resolve, reject) => {
            const relPath = Key.startsWith(prefix) ? Key.slice(prefix.length) : Key;
            if (!relPath) {
                resolve("");
                return;
            }
            const finalOutputPath = id
                ? path.join(process.cwd(), "dist", "output", id, relPath)
                : path.join(process.cwd(), "dist", Key);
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
    });

    await Promise.all(allPromises);
}

const OUTPUT_CANDIDATES = ["dist", "build", "out"];

function resolveBuildOutputDir(baseDir: string, rootDir: string): string {
    for (const candidate of OUTPUT_CANDIDATES) {
        const candidatePath = path.join(baseDir, candidate);
        if (
            fs.existsSync(candidatePath) &&
            !fs.lstatSync(candidatePath).isSymbolicLink() &&
            fs.statSync(candidatePath).isDirectory()
        ) {
            return candidatePath;
        }
    }

    const indexHtmlPath = path.join(baseDir, "index.html");
    if (fs.existsSync(indexHtmlPath) && !fs.lstatSync(indexHtmlPath).isSymbolicLink()) {
        return baseDir;
    }

    throw new Error(
        `No build output directory (dist/, build/, or out/) found in ${rootDir || "."}.`
    );
}

export async function copyFinalDist(id: string, rootDir = "", s3Prefix = ""): Promise<string> {
    const outputRoot = path.resolve(process.cwd(), "dist", "output", id);
    const cleanRoot = rootDir.trim().replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
    const baseDir = cleanRoot ? path.resolve(outputRoot, cleanRoot) : outputRoot;

    if (baseDir !== outputRoot && !baseDir.startsWith(outputRoot + path.sep)) {
        throw new Error(`Invalid output directory path: "${rootDir}".`);
    }

    const folderPath = resolveBuildOutputDir(baseDir, rootDir);
    const allFiles = getAllFiles(folderPath);
    const distBase = s3Prefix ? `${s3Prefix}/dist/${id}` : `dist/${id}`;

    await Promise.all(
        allFiles.map((file) => {
            const s3Key = `${distBase}/${path.relative(folderPath, file).replace(/\\/g, "/")}`;
            return uploadFile(s3Key, file);
        })
    );

    return distBase;
}

const IGNORED_UPLOAD_DIRS = new Set(["node_modules", ".git"]);

const getAllFiles = (folderPath: string): string[] => {
    let response: string[] = [];

    const allFilesAndFolders = fs.readdirSync(folderPath, { withFileTypes: true });
    allFilesAndFolders.forEach((entry) => {
        if (IGNORED_UPLOAD_DIRS.has(entry.name) || entry.isSymbolicLink()) {
            return;
        }
        const fullFilePath = path.join(folderPath, entry.name);
        if (fs.lstatSync(fullFilePath).isSymbolicLink()) {
            return;
        }
        if (entry.isDirectory()) {
            response = response.concat(getAllFiles(fullFilePath));
        } else if (entry.isFile()) {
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
