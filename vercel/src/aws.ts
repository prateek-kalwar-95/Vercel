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

export const uploadFile = async (fileName: string, localFilePath: string) => {
    const fileContent = fs.readFileSync(localFilePath);
    const response = await s3Client
        .upload({
            Bucket: "vercel",
            Key: fileName,
            Body: fileContent,
        })
        .promise();
    console.log(response);
};

async function listKeysByPrefix(prefix: string): Promise<string[]> {
    const keys: string[] = [];
    let continuationToken: string | undefined;

    do {
        const listParams: AWS.S3.ListObjectsV2Request = {
            Bucket: "vercel",
            Prefix: prefix,
        };
        if (continuationToken) {
            listParams.ContinuationToken = continuationToken;
        }

        const listed = await s3Client.listObjectsV2(listParams).promise();
        for (const obj of listed.Contents || []) {
            if (obj.Key) {
                keys.push(obj.Key);
            }
        }

        continuationToken = listed.IsTruncated ? listed.NextContinuationToken : undefined;
    } while (continuationToken);

    return keys;
}

export const deleteS3Prefix = async (prefix: string): Promise<number> => {
    const keys = await listKeysByPrefix(prefix);
    const BATCH_SIZE = 1000;

    for (let i = 0; i < keys.length; i += BATCH_SIZE) {
        const batch = keys.slice(i, i + BATCH_SIZE);
        await s3Client
            .deleteObjects({
                Bucket: "vercel",
                Delete: {
                    Objects: batch.map((Key) => ({ Key })),
                    Quiet: true,
                },
            })
            .promise();
    }

    return keys.length;
};

export const moveS3Prefix = async (oldPrefix: string, newPrefix: string): Promise<number> => {
    if (!oldPrefix || !newPrefix || oldPrefix === newPrefix) {
        return 0;
    }

    const keys = await listKeysByPrefix(oldPrefix);
    if (keys.length === 0) {
        return 0;
    }

    const CONCURRENCY = 15;
    for (let i = 0; i < keys.length; i += CONCURRENCY) {
        const chunk = keys.slice(i, i + CONCURRENCY);
        await Promise.all(
            chunk.map(async (oldKey) => {
                const suffix = oldKey.slice(oldPrefix.length);
                const newKey = `${newPrefix}${suffix}`;
                const encodedSource = `vercel/${oldKey.split("/").map(encodeURIComponent).join("/")}`;
                await s3Client
                    .copyObject({
                        Bucket: "vercel",
                        CopySource: encodedSource,
                        Key: newKey,
                    })
                    .promise();
            })
        );
    }

    await deleteS3Prefix(oldPrefix);
    return keys.length;
};
