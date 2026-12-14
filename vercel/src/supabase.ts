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

export interface AuthenticatedUser {
    id: string;
    email?: string;
    name?: string;
    avatarUrl?: string;
}

export async function verifyAccessToken(token?: string | null): Promise<AuthenticatedUser | null> {
    if (!token) return null;
    const supabase = getSupabaseAdmin();
    if (!supabase) return null;

    const { data, error } = await supabase.auth.getUser(token);
    if (error || !data.user) {
        return null;
    }

    const meta = (data.user.user_metadata || {}) as Record<string, unknown>;
    const user: AuthenticatedUser = {
        id: data.user.id,
    };

    if (data.user.email) user.email = data.user.email;
    const rawName = meta.full_name ?? meta.name ?? meta.user_name;
    if (typeof rawName === "string" && rawName) user.name = rawName;
    if (typeof meta.avatar_url === "string" && meta.avatar_url) {
        user.avatarUrl = meta.avatar_url;
    }

    return user;
}

export interface DbDeploymentInput {
    id: string;
    user_id: string | null;
    user_email?: string | null;
    repo_url: string;
    repo_name: string;
    root_dir: string;
    branch: string | null;
    commit_hash?: string | null;
    commit_message?: string | null;
    alias_id: string;
    redeploy_of: string | null;
    status: string;
    s3_prefix?: string | null;
    dist_prefix?: string | null;
    expires_at: string | null;
}

export interface DbDeploymentRow {
    id: string;
    user_id: string | null;
    user_email?: string | null;
    repo_url: string;
    repo_name: string;
    root_dir: string;
    branch: string | null;
    commit_hash?: string | null;
    commit_message?: string | null;
    alias_id: string;
    redeploy_of: string | null;
    status: string;
    url: string | null;
    snapshot_url: string | null;
    s3_prefix?: string | null;
    dist_prefix?: string | null;
    duration: number | null;
    error: string | null;
    expires_at: string | null;
    created_at: string;
    updated_at: string;
}

export interface DbEnvVarItem {
    key: string;
    value: string;
    isSecret: boolean;
    updatedAt: string;
}

const OPTIONAL_MIGRATION_COLUMNS = [
    "user_email",
    "s3_prefix",
    "dist_prefix",
    "commit_hash",
    "commit_message",
] as const;

function stripMissingColumn(
    payload: Record<string, unknown>,
    errorMessage: string
): Record<string, unknown> | null {
    for (const col of OPTIONAL_MIGRATION_COLUMNS) {
        if (col in payload && errorMessage.includes(col)) {
            const next = { ...payload };
            delete next[col];
            return next;
        }
    }
    return null;
}

export async function insertDeploymentRecord(record: DbDeploymentInput): Promise<void> {
    const supabase = getSupabaseAdmin();
    if (!supabase) return;

    let payload: Record<string, unknown> = { ...record };
    for (let attempt = 0; attempt <= OPTIONAL_MIGRATION_COLUMNS.length; attempt++) {
        const { error } = await supabase.from("deployments").upsert(payload, { onConflict: "id" });
        if (!error) return;

        const fallback = stripMissingColumn(payload, error.message);
        if (!fallback) {
            console.error("[Supabase Insert Deployment Error]", error.message);
            return;
        }
        payload = fallback;
    }
}

export async function updateDeploymentRecord(
    id: string,
    patch: Record<string, unknown>
): Promise<void> {
    const supabase = getSupabaseAdmin();
    if (!supabase) return;

    let payload: Record<string, unknown> = { ...patch, updated_at: new Date().toISOString() };
    for (let attempt = 0; attempt <= OPTIONAL_MIGRATION_COLUMNS.length; attempt++) {
        if (Object.keys(payload).length === 0) return;
        const { error } = await supabase.from("deployments").update(payload).eq("id", id);
        if (!error) return;

        const fallback = stripMissingColumn(payload, error.message);
        if (!fallback) {
            console.error(`[Supabase Update Deployment ${id} Error]`, error.message);
            return;
        }
        payload = fallback;
    }
}

export async function deleteDeploymentRecord(id: string): Promise<void> {
    const supabase = getSupabaseAdmin();
    if (!supabase) return;

    const { error } = await supabase.from("deployments").delete().eq("id", id);
    if (error) {
        console.error(`[Supabase Delete Deployment ${id} Error]`, error.message);
    }
}

export async function upsertActiveAliasRecord(
    aliasId: string,
    deploymentId: string,
    userId: string | null
): Promise<void> {
    const supabase = getSupabaseAdmin();
    if (!supabase) return;

    const { error } = await supabase.from("active_aliases").upsert(
        {
            alias_id: aliasId,
            deployment_id: deploymentId,
            user_id: userId,
            updated_at: new Date().toISOString(),
        },
        { onConflict: "alias_id" }
    );

    if (error) {
        console.error(`[Supabase Alias ${aliasId} Error]`, error.message);
    }
}

export async function deleteActiveAliasRecord(aliasId: string): Promise<void> {
    const supabase = getSupabaseAdmin();
    if (!supabase) return;

    const { error } = await supabase.from("active_aliases").delete().eq("alias_id", aliasId);
    if (error) {
        console.error(`[Supabase Delete Alias ${aliasId} Error]`, error.message);
    }
}

export async function getActiveAliasOwner(
    aliasId: string
): Promise<{ deploymentId: string; userId: string | null } | null> {
    const supabase = getSupabaseAdmin();
    if (!supabase) return null;

    const { data, error } = await supabase
        .from("active_aliases")
        .select("deployment_id, user_id")
        .eq("alias_id", aliasId)
        .maybeSingle();

    if (error) {
        console.error(`[Supabase Alias Lookup ${aliasId} Error]`, error.message);
        return null;
    }

    if (!data || typeof data.deployment_id !== "string") {
        return null;
    }

    return {
        deploymentId: data.deployment_id,
        userId: typeof data.user_id === "string" ? data.user_id : null,
    };
}

export async function fetchUserDeployments(userId: string) {
    const supabase = getSupabaseAdmin();
    if (!supabase) return { deployments: [], activeByAlias: {} as Record<string, string> };

    const [{ data: rows, error: depErr }, { data: aliases, error: aliasErr }] =
        await Promise.all([
            supabase
                .from("deployments")
                .select("*")
                .eq("user_id", userId)
                .neq("status", "expired")
                .order("created_at", { ascending: false })
                .limit(100),
            supabase
                .from("active_aliases")
                .select("alias_id, deployment_id")
                .eq("user_id", userId),
        ]);

    if (depErr) {
        console.error("[Supabase Fetch Deployments Error]", depErr.message);
    }
    if (aliasErr) {
        console.error("[Supabase Fetch Aliases Error]", aliasErr.message);
    }

    const activeByAlias: Record<string, string> = {};
    for (const row of aliases || []) {
        if (typeof row.alias_id === "string" && typeof row.deployment_id === "string") {
            activeByAlias[row.alias_id] = row.deployment_id;
        }
    }

    return {
        deployments: rows || [],
        activeByAlias,
    };
}

export async function fetchDeploymentById(id: string): Promise<DbDeploymentRow | null> {
    const supabase = getSupabaseAdmin();
    if (!supabase) return null;

    const { data, error } = await supabase
        .from("deployments")
        .select("*")
        .eq("id", id)
        .maybeSingle();

    if (error) {
        console.error(`[Supabase Fetch Deployment ${id} Error]`, error.message);
        return null;
    }

    return (data as DbDeploymentRow | null) || null;
}

export async function fetchExpiredDeploymentIds(): Promise<string[]> {
    const supabase = getSupabaseAdmin();
    if (!supabase) return [];

    const { data, error } = await supabase
        .from("deployments")
        .select("id")
        .not("expires_at", "is", null)
        .lte("expires_at", new Date().toISOString())
        .neq("status", "expired")
        .limit(100);

    if (error) {
        console.error("[Supabase Fetch Expired Deployments Error]", error.message);
        return [];
    }

    return (data || [])
        .map((row) => (typeof row.id === "string" ? row.id : ""))
        .filter(Boolean);
}

export async function upsertDeploymentEnvVars(
    deploymentId: string,
    items: DbEnvVarItem[]
): Promise<void> {
    const supabase = getSupabaseAdmin();
    if (!supabase) return;

    if (items.length === 0) {
        const { error } = await supabase
            .from("deployment_env_vars")
            .delete()
            .eq("deployment_id", deploymentId);
        if (error && !error.message.includes("deployment_env_vars")) {
            console.error(`[Supabase Delete Env ${deploymentId} Error]`, error.message);
        }
        return;
    }

    const { error } = await supabase.from("deployment_env_vars").upsert(
        {
            deployment_id: deploymentId,
            items,
            updated_at: new Date().toISOString(),
        },
        { onConflict: "deployment_id" }
    );

    if (error) {
        console.error(`[Supabase Upsert Env ${deploymentId} Error]`, error.message);
    }
}

export async function fetchDeploymentEnvVars(deploymentId: string): Promise<DbEnvVarItem[] | null> {
    const supabase = getSupabaseAdmin();
    if (!supabase) return null;

    const { data, error } = await supabase
        .from("deployment_env_vars")
        .select("items")
        .eq("deployment_id", deploymentId)
        .maybeSingle();

    if (error) {
        if (!error.message.includes("deployment_env_vars")) {
            console.error(`[Supabase Fetch Env ${deploymentId} Error]`, error.message);
        }
        return null;
    }

    if (!data || !Array.isArray(data.items)) {
        return null;
    }

    return (data.items as Array<Record<string, unknown>>)
        .filter((item) => item && typeof item.key === "string" && typeof item.value === "string")
        .map((item) => ({
            key: item.key as string,
            value: item.value as string,
            isSecret: Boolean(item.isSecret),
            updatedAt:
                typeof item.updatedAt === "string" && item.updatedAt
                    ? item.updatedAt
                    : new Date().toISOString(),
        }));
}
