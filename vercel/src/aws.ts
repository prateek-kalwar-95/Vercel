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

export const deleteS3Prefix = async (prefix: string): Promise<number> => {
    let deletedCount = 0;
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
        const keys = (listed.Contents || [])
            .map((obj) => obj.Key)
            .filter((key): key is string => Boolean(key));

        if (keys.length > 0) {
            await s3Client
                .deleteObjects({
                    Bucket: "vercel",
                    Delete: {
                        Objects: keys.map((Key) => ({ Key })),
                        Quiet: true,
                    },
                })
                .promise();
            deletedCount += keys.length;
        }

        continuationToken = listed.IsTruncated ? listed.NextContinuationToken : undefined;
    } while (continuationToken);

    return deletedCount;
};
