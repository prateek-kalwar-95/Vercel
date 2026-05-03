import AWS from "aws-sdk";
import { dir } from "console";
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
    console.log("downloading", prefix)
    const allFiles = await s3Client.listObjectsV2({
        Bucket: "vercel",
        Prefix: prefix,
    }).promise();
    console.log(allFiles);

    const allPromises = allFiles.Contents?.map(async ({ Key }) => {
        return new Promise((resolve) => {
            if (!Key) {
                resolve("")
                return;
            }
            const finalOutputPath = path.join(process.cwd(), "dist", Key as string);
            const dirName = path.dirname(finalOutputPath);
            if (!fs.existsSync(dirName)) {
                fs.mkdirSync(dirName, {
                    recursive: true
                })
            }
            const outputFile = fs.createWriteStream(finalOutputPath);
            s3Client.getObject({
                Bucket: "vercel",
                Key: Key as string
            }).createReadStream().pipe(outputFile)
                .on("finish", () => {
                    resolve("");
                })
        })
    }) || []
    await Promise.all(allPromises?.filter((x) => x !== undefined));
}


export async function copyFinalDist(id: string) {
    const folderPath = path.join(process.cwd(), "dist", "output", id, "dist");
    const allFiles = getAllFiles(folderPath);
    await Promise.all(allFiles.map(file => {
        const s3Key = `dist/${id}/${path.relative(folderPath, file).replace(/\\/g, "/")}`;
        return uploadFile(s3Key, file);
    }));
}

const getAllFiles = (folderPath: string) => {
    let response: string[] = [];

    const allFilesAndFolders = fs.readdirSync(folderPath); allFilesAndFolders.forEach(file => {
        const fullFilePath = path.join(folderPath, file);
        if (fs.statSync(fullFilePath).isDirectory()) {
            response = response.concat(getAllFiles(fullFilePath))
        } else {
            response.push(fullFilePath);
        }
    });
    return response;
}

const uploadFile = async (fileName: string, localFilePath: string) => {
    const fileContent = fs.readFileSync(localFilePath);
    const response = await s3Client.upload({
        Body: fileContent,
        Bucket: "vercel",
        Key: fileName,
    }).promise();
    console.log(response);
}