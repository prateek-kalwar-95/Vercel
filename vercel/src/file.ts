import fs from "fs";
import path from "path";
export const getAllFiles = (folderPath: string) => {

    const allFilesAndFolders: string[] = [];

    fs.readdirSync(folderPath).forEach(file => {
        const fullPath = path.join(folderPath, file);
        if (fs.statSync(fullPath).isDirectory()) {
            allFilesAndFolders.push(...getAllFiles(fullPath));
        } else {
            allFilesAndFolders.push(fullPath);
        }
    });
    return allFilesAndFolders;
}