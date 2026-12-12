import fs from "fs";
import path from "path";

const IGNORED_DIRS = new Set([".git", "node_modules"]);

export const getAllFiles = (folderPath: string): string[] => {
    const allFiles: string[] = [];

    fs.readdirSync(folderPath, { withFileTypes: true }).forEach((entry) => {
        if (IGNORED_DIRS.has(entry.name)) {
            return;
        }
        const fullPath = path.join(folderPath, entry.name);
        if (entry.isDirectory()) {
            allFiles.push(...getAllFiles(fullPath));
        } else {
            allFiles.push(fullPath);
        }
    });

    return allFiles;
};
