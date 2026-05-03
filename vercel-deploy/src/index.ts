import { createClient } from "redis";
import { copyFinalDist, downloads3Folder } from "./aws.js";
import { buildProject } from "./utils.js";
const subscriber = createClient();
subscriber.connect();

const publisher = createClient();
publisher.connect();

async function main() {
    while (1) {
        let pub = await subscriber.brPop(
            'build-queue',
            0
        );
        console.log(pub);
        if (pub?.element) {
            await downloads3Folder(`output/${pub.element}/`)
            await buildProject(pub.element);
            await copyFinalDist(pub.element);
            publisher.hSet("status", pub.element, "success");
        }
    }
}

main()
