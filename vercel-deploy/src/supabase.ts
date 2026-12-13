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

export async function updateWorkerDeployment(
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
        console.error(`[Supabase Worker Update ${id} Error]`, error.message);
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
