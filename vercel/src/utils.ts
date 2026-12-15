import fs from "fs";
import path from "path";

const MAX_LEN = 5;

export function generateRandomId(): string {
    let ans = "";
    const subset = "1234567890qwertyuiopasdfghjklzxcvbnm";
    for (let i = 0; i < MAX_LEN; i++) {
        ans += subset[Math.floor(Math.random() * subset.length)];
    }
    return ans;
}

export interface ParsedRepoUrl {
    cloneUrl: string;
    branch?: string;
    suggestedDir?: string;
    owner?: string;
    repo?: string;
    isGitHub: boolean;
}

const GITHUB_OWNER_REGEX = /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,38})$/;
const GITHUB_REPO_REGEX = /^[a-zA-Z0-9._-]+$/;

/**
 * Normalizes and strictly validates a GitHub repository URL.
 * Rejects non-GitHub hosts, IPs, ports, credentials, and local/metadata URLs to prevent SSRF.
 * Supports full repo URLs as well as GitHub folder URLs like:
 * https://github.com/user/repo/tree/main/frontend/
 */
export function parseRepoUrl(rawUrl: string): ParsedRepoUrl {
    const trimmed = rawUrl.trim();
    let parsed: URL;
    try {
        parsed = new URL(trimmed);
    } catch {
        throw new Error("Invalid repository URL format.");
    }

    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
        throw new Error("Only https://github.com repository URLs are supported.");
    }

    if (parsed.username || parsed.password || parsed.port) {
        throw new Error("Repository URL cannot contain credentials or custom ports.");
    }

    const hostname = parsed.hostname.toLowerCase();
    if (hostname !== "github.com" && hostname !== "www.github.com") {
        throw new Error("Only github.com repository URLs are supported.");
    }

    const segments = parsed.pathname.split("/").filter(Boolean);
    const owner = segments[0];
    const rawRepo = segments[1];

    if (!owner || !rawRepo) {
        throw new Error("GitHub URL must include owner and repository name.");
    }

    const repo = rawRepo.replace(/\.git$/i, "");
    if (
        !GITHUB_OWNER_REGEX.test(owner) ||
        !GITHUB_REPO_REGEX.test(repo) ||
        repo === "." ||
        repo === ".." ||
        repo.startsWith("-")
    ) {
        throw new Error("Invalid GitHub owner or repository name.");
    }

    const cloneUrl = `https://github.com/${owner}/${repo}.git`;

    const result: ParsedRepoUrl = {
        cloneUrl,
        owner,
        repo,
        isGitHub: true,
    };

    // Handle /tree/<branch>/<optional-subpath...> or /blob/<branch>/...
    if ((segments[2] === "tree" || segments[2] === "blob") && segments[3]) {
        result.branch = segments[3];
        const subSegments = segments.slice(4);
        if (subSegments.length > 0) {
            result.suggestedDir = subSegments.join("/").replace(/^\/+|\/+$/g, "");
        }
    }

    return result;
}

export function normalizeRootDir(rootDir?: string): string {
    if (!rootDir) return "";
    const cleaned = rootDir.trim().replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
    if (cleaned === "." || cleaned === "") return "";
    if (cleaned.split("/").some((part) => part === "..")) {
        throw new Error("Invalid root directory path.");
    }
    return cleaned;
}

const RESERVED_SUBDOMAINS = new Set(["api", "www", "pushport", "admin", "mail"]);

export function normalizeSubdomain(raw: string): string {
    let cleaned = raw.trim().toLowerCase();
    cleaned = cleaned.replace(/^https?:\/\//, "").split("/")[0] || "";

    // Strip known base domain suffixes if user pastes a full URL/hostname
    const baseDomain = (process.env.DEPLOY_BASE_DOMAIN || "localhost:3001").toLowerCase();
    if (cleaned.endsWith(`.${baseDomain}`)) {
        cleaned = cleaned.slice(0, -(`.${baseDomain}`).length);
    } else if (cleaned.endsWith(".pushport.tech")) {
        cleaned = cleaned.slice(0, -".pushport.tech".length);
    } else if (cleaned.endsWith(".localhost:3001")) {
        cleaned = cleaned.slice(0, -".localhost:3001".length);
    } else if (cleaned.endsWith(".localhost")) {
        cleaned = cleaned.slice(0, -".localhost".length);
    }

    if (!/^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/.test(cleaned)) {
        throw new Error(
            "Subdomain must be 1–40 characters using lowercase letters, numbers, and hyphens."
        );
    }
    if (RESERVED_SUBDOMAINS.has(cleaned)) {
        throw new Error(`"${cleaned}" is a reserved subdomain.`);
    }
    return cleaned;
}

export type ProjectKind = "frontend" | "backend" | "other";

export interface DetectedProject {
    dir: string;
    name: string;
    kind: ProjectKind;
    framework: string;
    hasBuildScript: boolean;
    buildScript?: string;
}

interface PackageJsonShape {
    name?: string;
    scripts?: Record<string, string>;
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
    workspaces?: unknown;
}

export function classifyPackageJson(
    dir: string,
    pkg: PackageJsonShape,
    hasIndexHtml = false
): DetectedProject {
    const deps = {
        ...(pkg.dependencies || {}),
        ...(pkg.devDependencies || {}),
    };
    const depNames = Object.keys(deps);
    const buildScript = pkg.scripts?.build;
    const hasBuildScript = Boolean(buildScript);

    let framework = "Node / JavaScript";
    let kind: ProjectKind = "other";

    const has = (name: string) => depNames.includes(name);

    if (has("vite")) {
        framework = has("react") ? "React + Vite" : has("vue") ? "Vue + Vite" : "Vite";
        kind = "frontend";
    } else if (has("react-scripts")) {
        framework = "Create React App";
        kind = "frontend";
    } else if (has("next")) {
        framework = "Next.js";
        kind = "frontend";
    } else if (has("astro")) {
        framework = "Astro";
        kind = "frontend";
    } else if (has("@angular/core")) {
        framework = "Angular";
        kind = "frontend";
    } else if (has("svelte") || has("@sveltejs/kit")) {
        framework = "Svelte";
        kind = "frontend";
    } else if (has("vue") || has("nuxt")) {
        framework = has("nuxt") ? "Nuxt" : "Vue";
        kind = "frontend";
    } else if (has("gatsby")) {
        framework = "Gatsby";
        kind = "frontend";
    } else if (has("remix") || has("@remix-run/react")) {
        framework = "Remix";
        kind = "frontend";
    } else if (has("solid-js") || has("preact") || has("@builder.io/qwik")) {
        framework = has("solid-js") ? "SolidJS" : has("preact") ? "Preact" : "Qwik";
        kind = "frontend";
    } else if (has("react") || has("react-dom")) {
        framework = "React";
        kind = "frontend";
    } else if (
        has("express") ||
        has("fastify") ||
        has("koa") ||
        has("hono") ||
        has("@nestjs/core") ||
        has("socket.io")
    ) {
        framework = has("express")
            ? "Express Backend"
            : has("fastify")
            ? "Fastify Backend"
            : has("@nestjs/core")
            ? "NestJS Backend"
            : "Node Backend";
        kind = "backend";
    } else if (pkg.workspaces) {
        framework = "Monorepo Root";
        kind = "other";
    } else if (hasIndexHtml || has("webpack") || has("parcel")) {
        framework = has("parcel")
            ? "Parcel Frontend"
            : has("webpack")
            ? "Webpack Frontend"
            : "Frontend App";
        kind = "frontend";
    }

    const result: DetectedProject = {
        dir: dir || ".",
        name: pkg.name || (dir ? path.posix.basename(dir) : "root"),
        kind,
        framework,
        hasBuildScript,
    };

    if (buildScript) {
        result.buildScript = buildScript;
    }

    return result;
}

const STATIC_SCAN_IGNORED_DIRS = new Set(["node_modules", ".git", "dist", "build", "out"]);

export function createStaticHtmlProject(dir: string): DetectedProject {
    return {
        dir: dir || ".",
        name: dir ? path.posix.basename(dir) : "root",
        kind: "frontend",
        framework: "Static HTML",
        hasBuildScript: false,
    };
}

export function isIgnoredStaticHtmlDir(relDir: string, pkgDirs: Set<string>): boolean {
    if (pkgDirs.has(relDir)) return true;
    const parts = relDir ? relDir.split("/") : [];
    const last = parts[parts.length - 1];
    if (last === "public") {
        const parentDir = parts.slice(0, -1).join("/");
        if (pkgDirs.has(parentDir)) return true;
    }
    return false;
}

export function findPackageJsonDirs(
    rootPath: string,
    currentRel = "",
    pkgDirs: Set<string> = new Set()
): DetectedProject[] {
    const results: DetectedProject[] = [];
    const currentFull = currentRel ? path.join(rootPath, currentRel) : rootPath;
    const pkgPath = path.join(currentFull, "package.json");
    const indexHtmlPath = path.join(currentFull, "index.html");

    if (fs.existsSync(pkgPath)) {
        try {
            const raw = fs.readFileSync(pkgPath, "utf-8");
            const pkg = JSON.parse(raw) as PackageJsonShape;
            pkgDirs.add(currentRel);
            const hasIndexHtml =
                fs.existsSync(indexHtmlPath) ||
                fs.existsSync(path.join(currentFull, "public", "index.html"));
            results.push(classifyPackageJson(currentRel, pkg, hasIndexHtml));
        } catch {
            // Skip unreadable or invalid package.json
        }
    } else if (fs.existsSync(indexHtmlPath) && !isIgnoredStaticHtmlDir(currentRel, pkgDirs)) {
        results.push(createStaticHtmlProject(currentRel));
    }

    const entries = fs.readdirSync(currentFull, { withFileTypes: true });
    for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        if (STATIC_SCAN_IGNORED_DIRS.has(entry.name)) {
            continue;
        }
        // Limit depth to 5 levels to support deeper monorepos
        const depth = currentRel ? currentRel.split("/").length : 0;
        if (depth >= 5) continue;

        const nextRel = currentRel ? `${currentRel}/${entry.name}` : entry.name;
        results.push(...findPackageJsonDirs(rootPath, nextRel, pkgDirs));
    }

    return results;
}

export interface StoredEnvVarItem {
    key: string;
    value: string;
    isSecret: boolean;
    updatedAt: string;
}

const ENV_KEY_REGEX = /^[A-Za-z_][A-Za-z0-9_]{0,127}$/;
const MAX_ENV_VARS = 50;
const MAX_ENV_VALUE_LEN = 8192;
const BLOCKED_ENV_KEYS = new Set([
    "PATH",
    "HOME",
    "SHELL",
    "USER",
    "UID",
    "GID",
    "PWD",
    "TMPDIR",
    "TERM",
    "HOSTNAME",
    "NODE_OPTIONS",
    "NODE_EXTRA_CA_CERTS",
    "NODE_TLS_REJECT_UNAUTHORIZED",
    "LD_PRELOAD",
    "LD_LIBRARY_PATH",
    "ENV",
    "BASH_ENV",
    "HTTPS_PROXY",
    "HTTP_PROXY",
    "ALL_PROXY",
    "NO_PROXY",
]);
const BLOCKED_ENV_PREFIXES = [
    "DYLD_",
    "NPM_CONFIG_",
    "YARN_",
    "PNPM_",
    "AWS_",
    "REDIS_",
    "SUPABASE_",
    "GITHUB_",
];

export function isBlockedEnvKey(key: string): boolean {
    const upper = key.toUpperCase();
    if (BLOCKED_ENV_KEYS.has(upper)) return true;
    return BLOCKED_ENV_PREFIXES.some((prefix) => upper.startsWith(prefix));
}

export function sanitizeEnvVars(
    raw: unknown,
    existingByKey: Record<string, StoredEnvVarItem> = {}
): StoredEnvVarItem[] {
    if (raw === undefined || raw === null) return [];

    const candidates: Array<{
        key: string;
        value?: unknown;
        isSecret?: unknown;
        keepExistingSecret?: unknown;
    }> = [];

    if (Array.isArray(raw)) {
        for (const item of raw) {
            if (item && typeof item === "object") {
                const record = item as Record<string, unknown>;
                candidates.push({
                    key: typeof record.key === "string" ? record.key : "",
                    value: record.value,
                    isSecret: record.isSecret,
                    keepExistingSecret: record.keepExistingSecret,
                });
            }
        }
    } else if (typeof raw === "object") {
        for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
            candidates.push({ key: k, value: v, isSecret: false });
        }
    } else {
        throw new Error("Invalid environment variables payload.");
    }

    if (candidates.length > MAX_ENV_VARS) {
        throw new Error(`Maximum of ${MAX_ENV_VARS} environment variables allowed per deployment.`);
    }

    const now = new Date().toISOString();
    const deduped = new Map<string, StoredEnvVarItem>();

    for (const entry of candidates) {
        const key = entry.key.trim();
        if (!key) continue;

        if (!ENV_KEY_REGEX.test(key)) {
            throw new Error(
                `Invalid environment variable name "${key}". Use letters, numbers, and underscores only.`
            );
        }
        if (isBlockedEnvKey(key)) {
            throw new Error(`"${key}" is a reserved system variable and cannot be overridden.`);
        }

        const isSecret = Boolean(entry.isSecret);
        let value = typeof entry.value === "string" ? entry.value : "";

        if (entry.keepExistingSecret && existingByKey[key]) {
            value = existingByKey[key].value;
        }

        if (value.length > MAX_ENV_VALUE_LEN) {
            throw new Error(`Value for "${key}" exceeds ${MAX_ENV_VALUE_LEN} characters.`);
        }
        if (value.includes("\0")) {
            throw new Error(`Value for "${key}" contains invalid null bytes.`);
        }

        deduped.set(key, {
            key,
            value,
            isSecret,
            updatedAt: existingByKey[key]?.value === value && existingByKey[key]?.isSecret === isSecret
                ? existingByKey[key].updatedAt
                : now,
        });
    }

    return Array.from(deduped.values());
}
