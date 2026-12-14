import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const DEFAULT_SUPABASE_URL = "https://wgrabvvbeewhjddpekzq.supabase.co";

let cachedClient: SupabaseClient | null | undefined;

export function getSupabaseAdmin(): SupabaseClient | null {
    if (cachedClient !== undefined) {
        return cachedClient;
    }

    const url = process.env.SUPABASE_URL || DEFAULT_SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!url || !serviceKey) {
        cachedClient = null;
        return null;
    }

    cachedClient = createClient(url, serviceKey, {
        auth: {
            persistSession: false,
            autoRefreshToken: false,
        },
    });
    return cachedClient;
}

function buildOwnerPrefixFromIdentity(userId?: unknown, userEmail?: unknown): string {
    if (typeof userId !== "string" || !userId) return "guest";
    const rawEmail = typeof userEmail === "string" && userEmail ? userEmail : userId;
    const raw = rawEmail.trim().toLowerCase();
    const safe = raw.replace(/[^a-z0-9@._+-]/g, "_").replace(/\.{2,}/g, ".");
    return `users/${safe || userId}`;
}

export interface DbResolvedDeployment {
    resolvedId: string;
    distPrefix: string;
    isExpired: boolean;
    hadAlias: boolean;
}

export async function resolveSubdomainFromDb(
    subdomain: string
): Promise<DbResolvedDeployment | null> {
    const supabase = getSupabaseAdmin();
    if (!supabase || !subdomain) return null;

    const { data: aliasRow, error: aliasErr } = await supabase
        .from("active_aliases")
        .select("deployment_id")
        .eq("alias_id", subdomain)
        .maybeSingle();

    if (aliasErr) {
        console.error(`[Supabase Proxy Alias ${subdomain} Error]`, aliasErr.message);
    }

    const hadAlias = Boolean(aliasRow && typeof aliasRow.deployment_id === "string");
    const targetId =
        hadAlias && aliasRow && typeof aliasRow.deployment_id === "string"
            ? aliasRow.deployment_id
            : subdomain;

    const { data: dep, error: depErr } = await supabase
        .from("deployments")
        .select("*")
        .eq("id", targetId)
        .maybeSingle();

    if (depErr) {
        console.error(`[Supabase Proxy Deployment ${targetId} Error]`, depErr.message);
        return null;
    }

    if (!dep) {
        return null;
    }

    const row = dep as Record<string, unknown>;
    const expiresAtMs =
        typeof row.expires_at === "string" && row.expires_at
            ? Date.parse(row.expires_at)
            : NaN;
    const isExpired =
        row.status === "expired" ||
        (Number.isFinite(expiresAtMs) && expiresAtMs <= Date.now());

    if (isExpired) {
        return {
            resolvedId: targetId,
            distPrefix: "",
            isExpired: true,
            hadAlias,
        };
    }

    const s3Prefix =
        typeof row.s3_prefix === "string" && row.s3_prefix
            ? row.s3_prefix
            : buildOwnerPrefixFromIdentity(row.user_id, row.user_email);
    const distPrefix =
        typeof row.dist_prefix === "string" && row.dist_prefix
            ? row.dist_prefix
            : s3Prefix
              ? `${s3Prefix}/dist/${targetId}`
              : `dist/${targetId}`;

    return {
        resolvedId: targetId,
        distPrefix,
        isExpired: false,
        hadAlias,
    };
}
