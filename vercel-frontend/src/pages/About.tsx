import React from 'react';
import { motion } from 'framer-motion';
import { Server, Database, Globe, ArrowRight, Code2, Cpu } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';

export function About() {
  return (
    <div className="max-w-4xl mx-auto space-y-12 animate-in fade-in duration-500 pb-12">
      <div className="text-center space-y-4">
        <h1 className="text-4xl font-bold tracking-tight">How It Works</h1>
        <p className="text-xl text-muted-foreground max-w-2xl mx-auto">
          A seamless deployment engine that turns your repository into a live website in seconds.
        </p>
      </div>

      <Card className="glass border-amber-500/20 bg-amber-500/5">
        <CardHeader>
          <div className="flex items-center gap-2">
            <Code2 className="h-5 w-5 text-amber-500" />
            <CardTitle>Supported Frameworks</CardTitle>
          </div>
          <CardDescription>
            Current build system limitations
          </CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-muted-foreground mb-4">
            For now, this platform is optimized for static sites and client-side applications. Supported technologies include:
          </p>
          <div className="flex flex-wrap gap-2">
            <span className="px-3 py-1 rounded-full bg-orange-500/10 text-orange-400 text-sm border border-orange-500/20">HTML5</span>
            <span className="px-3 py-1 rounded-full bg-blue-500/10 text-blue-400 text-sm border border-blue-500/20">CSS3</span>
            <span className="px-3 py-1 rounded-full bg-yellow-500/10 text-yellow-400 text-sm border border-yellow-500/20">Vanilla JavaScript</span>
            <span className="px-3 py-1 rounded-full bg-cyan-500/10 text-cyan-400 text-sm border border-cyan-500/20">React (Create React App / Vite)</span>
          </div>
        </CardContent>
      </Card>

      <div className="space-y-8">
        <h2 className="text-2xl font-bold tracking-tight text-center">The Architecture</h2>
        
        <div className="grid gap-6 md:grid-cols-3">
          {/* Step 1 */}
          <motion.div 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 }}
            className="relative"
          >
            <Card className="h-full glass">
              <CardHeader>
                <div className="w-10 h-10 rounded-full bg-blue-500/10 flex items-center justify-center mb-2 border border-blue-500/20">
                  <Server className="h-5 w-5 text-blue-400" />
                </div>
                <CardTitle className="text-lg">1. Clone & Build</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-sm text-muted-foreground">
                  When you submit a GitHub URL, our build server clones the repository, installs dependencies, and runs the build script to generate static assets.
                </p>
              </CardContent>
            </Card>
            <div className="hidden md:block absolute top-1/2 -right-4 text-muted-foreground/30 -translate-y-1/2">
              <ArrowRight className="h-6 w-6" />
            </div>
          </motion.div>

          {/* Step 2 */}
          <motion.div 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.2 }}
            className="relative"
          >
            <Card className="h-full glass">
              <CardHeader>
                <div className="w-10 h-10 rounded-full bg-purple-500/10 flex items-center justify-center mb-2 border border-purple-500/20">
                  <Database className="h-5 w-5 text-purple-400" />
                </div>
                <CardTitle className="text-lg">2. Upload to S3</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-sm text-muted-foreground">
                  The compiled output directory (`dist` or `build`) is recursively uploaded to an Amazon S3 bucket, structured by your unique deployment ID.
                </p>
              </CardContent>
            </Card>
            <div className="hidden md:block absolute top-1/2 -right-4 text-muted-foreground/30 -translate-y-1/2">
              <ArrowRight className="h-6 w-6" />
            </div>
          </motion.div>

          {/* Step 3 */}
          <motion.div 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.3 }}
          >
            <Card className="h-full glass">
              <CardHeader>
                <div className="w-10 h-10 rounded-full bg-emerald-500/10 flex items-center justify-center mb-2 border border-emerald-500/20">
                  <Globe className="h-5 w-5 text-emerald-400" />
                </div>
                <CardTitle className="text-lg">3. Edge Serving</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-sm text-muted-foreground">
                  A custom request handler maps your unique subdomain (e.g., `id.prtk.in`) to the correct S3 folder, serving the static files instantly to the user.
                </p>
              </CardContent>
            </Card>
          </motion.div>
        </div>
      </div>

      <div className="rounded-xl border border-border bg-[#0d0d0d] p-6 mt-12">
        <div className="flex items-center gap-3 mb-4">
          <Cpu className="h-5 w-5 text-muted-foreground" />
          <h3 className="font-semibold">Under the Hood</h3>
        </div>
        <div className="font-mono text-xs sm:text-sm text-muted-foreground space-y-2 overflow-x-auto">
          <p><span className="text-pink-400">Frontend:</span> React, Tailwind CSS, Framer Motion, Zustand</p>
          <p><span className="text-blue-400">Backend API:</span> Express.js, TypeScript, Node.js</p>
          <p><span className="text-amber-400">Message Queue:</span> Redis (BullMQ/Custom)</p>
          <p><span className="text-emerald-400">Storage:</span> AWS S3 (or Cloudflare R2)</p>
          <p><span className="text-purple-400">Routing:</span> Dynamic subdomain mapping via Express</p>
        </div>
      </div>
    </div>
  );
}
