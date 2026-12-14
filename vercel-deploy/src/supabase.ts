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

const OPTIONAL_MIGRATION_COLUMNS = ["user_email", "s3_prefix", "dist_prefix"] as const;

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

export async function updateWorkerDeployment(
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
            console.error(`[Supabase Worker Update ${id} Error]`, error.message);
            return;
        }
        payload = fallback;
    }
}

export async function upsertWorkerAlias(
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
        console.error(`[Supabase Worker Alias ${aliasId} Error]`, error.message);
    }
}

export async function fetchWorkerDeploymentRow(
    id: string
): Promise<Record<string, unknown> | null> {
    const supabase = getSupabaseAdmin();
    if (!supabase) return null;

    const { data, error } = await supabase
        .from("deployments")
        .select("*")
        .eq("id", id)
        .maybeSingle();

    if (error) {
        console.error(`[Supabase Worker Fetch ${id} Error]`, error.message);
        return null;
    }

    return (data as Record<string, unknown> | null) || null;
}

export async function fetchWorkerDeploymentEnvVars(
    deploymentId: string
): Promise<Array<{ key: string; value: string }> | null> {
    const supabase = getSupabaseAdmin();
    if (!supabase) return null;

    const { data, error } = await supabase
        .from("deployment_env_vars")
        .select("items")
        .eq("deployment_id", deploymentId)
        .maybeSingle();

    if (error) {
        if (!error.message.includes("deployment_env_vars")) {
            console.error(`[Supabase Worker Fetch Env ${deploymentId} Error]`, error.message);
        }
        return null;
    }

    if (!data || !Array.isArray(data.items)) {
        return null;
    }

    return (data.items as Array<Record<string, unknown>>)
        .filter((item) => item && typeof item.key === "string" && typeof item.value === "string")
        .map((item) => ({ key: item.key as string, value: item.value as string }));
}
