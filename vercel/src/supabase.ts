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
    alias_id: string;
    redeploy_of: string | null;
    status: string;
    expires_at: string | null;
}

export async function insertDeploymentRecord(record: DbDeploymentInput): Promise<void> {
    const supabase = getSupabaseAdmin();
    if (!supabase) return;

    const { error } = await supabase.from("deployments").upsert(record, { onConflict: "id" });
    if (error && error.message.includes("user_email")) {
        // Graceful fallback if deployments.user_email migration hasn't been run in Supabase yet
        const { user_email: _omitted, ...legacyRecord } = record;
        const retry = await supabase.from("deployments").upsert(legacyRecord, { onConflict: "id" });
        if (retry.error) {
            console.error("[Supabase Insert Deployment Error]", retry.error.message);
        }
        return;
    }
    if (error) {
        console.error("[Supabase Insert Deployment Error]", error.message);
    }
}

export async function updateDeploymentRecord(
    id: string,
    patch: Record<string, unknown>
): Promise<void> {
    const supabase = getSupabaseAdmin();
    if (!supabase) return;

    const { error } = await supabase
        .from("deployments")
        .update({ ...patch, updated_at: new Date().toISOString() })
        .eq("id", id);

    if (error) {
        console.error(`[Supabase Update Deployment ${id} Error]`, error.message);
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
