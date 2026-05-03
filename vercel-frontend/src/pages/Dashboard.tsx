import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Search, Plus, ExternalLink, Clock, Calendar, Trash2, RotateCcw } from 'lucide-react';
import { useStore } from '../store/useStore';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { Badge } from '../components/ui/Badge';
import { Card } from '../components/ui/Card';

const API_BASE = 'http://localhost:3000';

export function Dashboard() {
  const deployments = useStore((state) => state.deployments);
  const addDeployment = useStore((state) => state.addDeployment);
  const deleteDeployment = useStore((state) => state.deleteDeployment);
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [redeployingId, setRedeployingId] = useState<string | null>(null);

  const filteredDeployments = deployments.filter(d => 
    d.repoName.toLowerCase().includes(search.toLowerCase()) || 
    d.id.toLowerCase().includes(search.toLowerCase())
  );

  const formatDate = (dateStr: string) => {
    const date = new Date(dateStr);
    return new Intl.DateTimeFormat('en-US', { 
      month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' 
    }).format(date);
  };

  const handleRedeploy = async (e: React.MouseEvent, repoUrl: string) => {
    e.stopPropagation();
    setRedeployingId(repoUrl);

    try {
      const res = await fetch(`${API_BASE}/deploy`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ repoUrl }),
      });

      if (!res.ok) {
        throw new Error('Failed to redeploy');
      }

      const data = await res.json();
      const id: string = data.id;

      const repoName = repoUrl.split('/').pop()?.replace('.git', '') || 'unknown-repo';

      addDeployment({
        id,
        repoUrl,
        repoName,
        status: 'QUEUED',
        createdAt: new Date().toISOString(),
        logs: [
          `[System] Redeployment initiated — ID: ${id}`,
          `[System] Repository queued for cloning and upload...`,
        ],
      });

      navigate(`/deployments/${id}`);
    } catch (err) {
      console.error(err);
      alert('Failed to redeploy. Is the server running?');
    } finally {
      setRedeployingId(null);
    }
  };

  const handleDelete = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    if (window.confirm('Are you sure you want to delete this deployment?')) {
      deleteDeployment(id);
    }
  };

  // Poll for active deployments
  React.useEffect(() => {
    const activeDeployments = deployments.filter(
      (d) => d.status !== 'LIVE' && d.status !== 'FAILED'
    );

    if (activeDeployments.length === 0) return;

    const interval = setInterval(async () => {
      for (const d of activeDeployments) {
        try {
          const res = await fetch(`${API_BASE}/status?id=${d.id}`);
          const data = await res.json();
          if (data.status === 'success') {
            useStore.getState().updateDeploymentStatus(
              d.id, 
              'LIVE', 
              `[System] Deployment completed successfully.`, 
              `http://${d.id}.prtk.in`
            );
          } else if (data.status === 'uploaded') {
             useStore.getState().updateDeploymentStatus(d.id, 'UPLOADING');
          }
        } catch (err) {
          console.error('Polling error:', err);
        }
      }
    }, 3000);

    return () => clearInterval(interval);
  }, [deployments]);

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Deployments</h1>
          <p className="text-muted-foreground mt-1">Manage and view your project deployments.</p>
        </div>
        <Button onClick={() => navigate('/new')} className="shrink-0 gap-2">
          <Plus className="h-4 w-4" />
          New Deployment
        </Button>
      </div>

      <div className="relative w-full md:w-96">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input 
          placeholder="Search by project or ID..." 
          className="pl-9"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      <div className="grid gap-4">
        {filteredDeployments.length === 0 ? (
          <div className="text-center py-12 text-muted-foreground border border-dashed border-border rounded-xl">
            No deployments found.
          </div>
        ) : (
          filteredDeployments.map((deployment, index) => (
            <motion.div
              key={deployment.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: index * 0.05 }}
              onClick={() => navigate(`/deployments/${deployment.id}`)}
              className="group cursor-pointer"
            >
              <Card className="hover:border-foreground/20 transition-all duration-200 glass overflow-hidden">
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between p-4 sm:p-6 gap-4">
                  <div className="flex items-start gap-4">
                    <div className="h-10 w-10 rounded-full bg-muted flex items-center justify-center shrink-0 border border-border">
                      <span className="font-mono text-xs">{deployment.id.slice(0, 2)}</span>
                    </div>
                    <div>
                      <h3 className="font-semibold text-lg flex items-center gap-2">
                        {deployment.repoName}
                        {deployment.url && (
                          <a 
                            href={deployment.url} 
                            target="_blank" 
                            rel="noreferrer" 
                            onClick={(e) => e.stopPropagation()}
                            className="text-muted-foreground hover:text-foreground"
                          >
                            <ExternalLink className="h-4 w-4" />
                          </a>
                        )}
                      </h3>
                      <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground mt-1">
                        <span className="font-mono text-xs">{deployment.id}</span>
                        <span>•</span>
                        <span className="flex items-center gap-1">
                          <Calendar className="h-3 w-3" />
                          {formatDate(deployment.createdAt)}
                        </span>
                        {deployment.duration && (
                          <>
                            <span>•</span>
                            <span className="flex items-center gap-1">
                              <Clock className="h-3 w-3" />
                              {deployment.duration}s
                            </span>
                          </>
                        )}
                      </div>
                      {deployment.status === 'LIVE' && deployment.url && (
                        <div className="mt-2 flex items-center gap-2">
                          <span className="flex h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                          <a 
                            href={deployment.url} 
                            target="_blank" 
                            rel="noreferrer" 
                            onClick={(e) => e.stopPropagation()}
                            className="text-xs font-mono text-emerald-400 hover:text-emerald-300 hover:underline"
                          >
                            {deployment.url.replace('http://', '').replace('https://', '')}
                          </a>
                        </div>
                      )}
                    </div>
                  </div>
                  
                  <div className="flex items-center gap-2">
                    <Badge status={deployment.status} />
                  </div>
                </div>
              </Card>
            </motion.div>
          ))
        )}
      </div>
    </div>
  );
}
