import { exec, spawn } from "node:child_process";
import path from "path";


// dist/output/build-id
export function buildProject(id: string) {
    return new Promise((resolve) => {
        const child = exec(`cd ${path.join(process.cwd(), `dist/output/${id}`)} && npm install && npm run build`)

        child.stdout?.on('data', function (data) {
            console.log('stdout: ' + data);
        });
        child.stderr?.on('data', function (data) {
            console.log('stderr: ' + data);
        });

        child.on('close', function (code) {
            resolve("")
        });

    })
}