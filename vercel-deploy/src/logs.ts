import type { createClient } from "redis";

export type RedisClient = ReturnType<typeof createClient>;
export type LogStream = "stdout" | "stderr" | "system";

export interface LogPayload {
    id: string;
    type: "log";
    seq: number;
    stream: LogStream;
    message: string;
    timestamp: string;
}

export interface StatusPayload {
    id: string;
    type: "status";
    status: string;
    error?: string;
    url?: string;
    snapshotUrl?: string;
    aliasId?: string;
    activeDeploymentId?: string;
    duration?: number;
    timestamp: string;
}

const LOG_TTL_SECONDS = 60 * 60 * 24;
const ANSI_REGEX = /\x1B\[[0-9;?]*[ -/]*[@-~]/g;

function cleanChunk(raw: string): string[] {
    const withoutAnsi = raw.replace(ANSI_REGEX, "");
    const lines: string[] = [];
    for (const rawLine of withoutAnsi.split(/\r?\n/)) {
        // Handle carriage returns used by CLI spinners/progress bars
        const parts = rawLine.split("\r");
        const finalPart = parts[parts.length - 1]?.trimEnd() ?? "";
        if (finalPart.trim().length > 0) {
            lines.push(finalPart);
        }
    }
    return lines;
}

export class DeploymentLogger {
    private queue: Promise<void> = Promise.resolve();
    private seq = 0;

    constructor(private readonly redis: RedisClient, private readonly deploymentId: string) {}

    private enqueue(task: () => Promise<void>): void {
        this.queue = this.queue.then(task).catch((err) => {
            console.error(`[Logger Error] ${this.deploymentId}:`, err);
        });
    }

    async initSeq(): Promise<void> {
        const existingLen = await this.redis.lLen(`logs:${this.deploymentId}`);
        this.seq = existingLen;
    }

    log(stream: LogStream, rawText: string): void {
        const lines = cleanChunk(rawText);
        if (lines.length === 0) return;

        for (const message of lines) {
            this.enqueue(async () => {
                this.seq += 1;
                const payload: LogPayload = {
                    id: `${this.deploymentId}-${this.seq}`,
                    type: "log",
                    seq: this.seq,
                    stream,
                    message,
                    timestamp: new Date().toISOString(),
                };
                const serialized = JSON.stringify(payload);
                await this.redis.rPush(`logs:${this.deploymentId}`, serialized);
                await this.redis.expire(`logs:${this.deploymentId}`, LOG_TTL_SECONDS);
                await this.redis.publish(`logs-channel:${this.deploymentId}`, serialized);
            });
        }
    }

    async setStatus(
        status: string,
        extra?: {
            error?: string;
            url?: string;
            snapshotUrl?: string;
            aliasId?: string;
            activeDeploymentId?: string;
            duration?: number;
        }
    ): Promise<void> {
        await this.flush();
        await this.redis.hSet("status", this.deploymentId, status);

        const metaUpdate: Record<string, string> = { status };
        if (extra?.error) metaUpdate.error = extra.error;
        if (extra?.url) metaUpdate.url = extra.url;
        if (extra?.snapshotUrl) metaUpdate.snapshotUrl = extra.snapshotUrl;
        if (extra?.aliasId) metaUpdate.aliasId = extra.aliasId;
        if (extra?.duration !== undefined) metaUpdate.duration = String(extra.duration);
        await this.redis.hSet(`deployment:${this.deploymentId}`, metaUpdate);

        const payload: StatusPayload = {
            id: this.deploymentId,
            type: "status",
            status,
            timestamp: new Date().toISOString(),
        };
        if (extra?.error) payload.error = extra.error;
        if (extra?.url) payload.url = extra.url;
        if (extra?.snapshotUrl) payload.snapshotUrl = extra.snapshotUrl;
        if (extra?.aliasId) payload.aliasId = extra.aliasId;
        if (extra?.activeDeploymentId) payload.activeDeploymentId = extra.activeDeploymentId;
        if (extra?.duration !== undefined) payload.duration = extra.duration;

        await this.redis.publish(`logs-channel:${this.deploymentId}`, JSON.stringify(payload));
    }

    async flush(): Promise<void> {
        await this.queue;
    }
}
