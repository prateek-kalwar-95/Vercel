import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { GitBranch, Link as LinkIcon, ArrowRight, AlertCircle } from 'lucide-react';
import { useStore } from '../store/useStore';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from '../components/ui/Card';

const API_BASE = 'http://localhost:3000';

export function NewDeployment() {
  const [repoUrl, setRepoUrl] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const navigate = useNavigate();
  const addDeployment = useStore((state) => state.addDeployment);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!repoUrl) return;

    setIsLoading(true);
    setError(null);

    try {
      const res = await fetch(`${API_BASE}/deploy`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ repoUrl }),
      });

      if (!res.ok) {
        const body = await res.text();
        throw new Error(body || `Server error: ${res.status}`);
      }

      const data = await res.json();
      const id: string = data.id;

      // Extract repo name from URL
      const repoName =
        repoUrl.split('/').pop()?.replace('.git', '') || 'unknown-repo';

      addDeployment({
        id,
        repoUrl,
        repoName,
        status: 'QUEUED',
        createdAt: new Date().toISOString(),
        logs: [
          `[System] Deployment initiated — ID: ${id}`,
          `[System] Repository queued for cloning and upload...`,
        ],
      });

      navigate(`/deployments/${id}`);
    } catch (err: any) {
      setError(err.message || 'Failed to start deployment. Is the server running?');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="max-w-xl mx-auto mt-12 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <Card className="glass">
        <form onSubmit={handleSubmit}>
          <CardHeader>
            <div className="w-12 h-12 bg-muted rounded-full flex items-center justify-center mb-4 border border-border">
              <GitBranch className="h-6 w-6" />
            </div>
            <CardTitle className="text-2xl">Import Git Repository</CardTitle>
            <CardDescription>
              Enter the URL of your GitHub repository to deploy it instantly.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              <div className="space-y-2">
                <label htmlFor="repoUrl" className="text-sm font-medium text-foreground">
                  Repository URL
                </label>
                <div className="relative">
                  <LinkIcon className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    id="repoUrl"
                    placeholder="https://github.com/username/repo"
                    value={repoUrl}
                    onChange={(e) => {
                      setRepoUrl(e.target.value);
                      setError(null);
                    }}
                    className="pl-9"
                    autoFocus
                    required
                  />
                </div>
              </div>

              {error && (
                <div className="flex items-start gap-2 rounded-md border border-red-500/20 bg-red-500/10 p-3 text-sm text-red-400">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}
            </div>
          </CardContent>
          <CardFooter className="flex justify-between border-t border-border mt-6 pt-6">
            <Button variant="ghost" type="button" onClick={() => navigate(-1)}>
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={!repoUrl || isLoading}
              isLoading={isLoading}
              className="gap-2"
            >
              {isLoading ? 'Deploying...' : <>Deploy <ArrowRight className="h-4 w-4" /></>}
            </Button>
          </CardFooter>
        </form>
      </Card>
    </div>
  );
}
