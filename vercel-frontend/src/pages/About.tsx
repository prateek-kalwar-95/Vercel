import React from 'react';
import {
  ArrowRight,
  Clock,
  Code2,
  Cpu,
  Database,
  ExternalLink,
  Globe,
  Link2,
  Server,
  Sparkles,
  Terminal,
  UserCheck,
} from 'lucide-react';

export function About() {
  const uniqueFeatures = [
    {
      icon: <UserCheck className="h-4 w-4 text-[#4ADE80]" />,
      title: 'Zero-Account Guest Deploys',
      description:
        'Deploy any public GitHub repository live in seconds without signing up or creating a team (up to 2 guest deploys/day).',
    },
    {
      icon: <Clock className="h-4 w-4 text-[#FBBF24]" />,
      title: 'Auto-Expiring Ephemeral Builds',
      description:
        'Pick how long a deployment stays online — 30m to 3h for guests, or permanent by default with optional auto-expiry up to 2 days for signed-in accounts.',
    },
    {
      icon: <Link2 className="h-4 w-4 text-[#3B82F6]" />,
      title: 'Custom Subdomains',
      description:
        'Claim and assign custom *.pushport.tech subdomains to any live deployment with first-come ownership protection so your links stay yours.',
    },
    {
      icon: <Sparkles className="h-4 w-4 text-[#FAFAFA]" />,
      title: 'Pre-Deploy Folder & Framework Inspector',
      description:
        'Automatically scans monorepos before cloning full build jobs, detects frontend/backend packages, and lets you target any subfolder and branch.',
    },
    {
      icon: <Globe className="h-4 w-4 text-[#4ADE80]" />,
      title: 'Instant Alias Promotion & Rollback',
      description:
        'Every build gets a permanent snapshot URL alongside a live production alias that switches atomically in Redis with zero downtime.',
    },
    {
      icon: <Terminal className="h-4 w-4 text-[#FAFAFA]" />,
      title: 'Searchable & Downloadable Live Logs',
      description:
        'Watch every build step stream in real time over SSE with keyword search, highlighted matches, line numbers, and one-click log downloads.',
    },
  ];

  const stages = [
    {
      icon: <Server className="h-4 w-4 text-[#FAFAFA]" />,
      title: '1. Clone & Upload',
      description:
        'The Express API clones the target repository branch, detects directories, and uploads source files to Cloudflare R2.',
    },
    {
      icon: <Database className="h-4 w-4 text-[#FAFAFA]" />,
      title: '2. Isolated Docker Build',
      description:
        'A Redis-backed worker picks up queued jobs, builds each repo inside an isolated Docker container, streams live logs over SSE, and pushes dist/build/out assets to R2.',
    },
    {
      icon: <Globe className="h-4 w-4 text-[#FAFAFA]" />,
      title: '3. Wildcard Edge Routing',
      description:
        'The edge proxy resolves each subdomain alias in Redis and serves compiled static assets with proper MIME types over wildcard HTTPS.',
    },
  ];

  const stack = [
    { label: 'Frontend', value: 'React, TypeScript, Tailwind CSS, Zustand' },
    { label: 'Ingestion & SSE API', value: 'Express.js, TypeScript, Simple-Git, SSE' },
    { label: 'Build Sandbox', value: 'Isolated Docker containers (Node 22)' },
    { label: 'Queue, TTL & Aliases', value: 'Redis Lists, Hashes, Sorted Sets & Pub/Sub' },
    { label: 'Auth & Metadata', value: 'Supabase Auth (Email/Password) + Postgres' },
    { label: 'Object Storage', value: 'Cloudflare R2 (S3-compatible)' },
    { label: 'Edge Proxy', value: 'Express wildcard subdomain router + Cloudflare SSL' },
  ];

  return (
    <div className="max-w-4xl space-y-10 pb-10">
      {/* Header */}
      <div className="space-y-2.5">
        <div className="flex items-center gap-3">
          <img
            src="/pushport-mark.svg"
            alt="PushPort"
            className="h-7 w-7 object-contain shrink-0"
          />
          <h1 className="text-[28px] sm:text-[32px] font-semibold tracking-[-0.025em] text-[#FAFAFA]">
            About PushPort
          </h1>
        </div>
        <p className="text-[14px] text-[#A1A1AA] max-w-2xl leading-relaxed">
          An independent cloud deployment engine built for fast static previews and production
          hosting — combining instant no-signup guest links with full account controls, custom
          lifetimes, and transparent real-time build logs.
        </p>
      </div>

      {/* What PushPort Provides Beyond Vercel */}
      <section className="space-y-4">
        <div className="space-y-1">
          <h2 className="text-[18px] font-semibold tracking-[-0.015em] text-[#FAFAFA]">
            Built Differently from Vercel
          </h2>
          <p className="text-[13px] text-[#85858D]">
            Capabilities designed specifically around frictionless previews, controllable lifetimes,
            and clean production workflows.
          </p>
        </div>

        <div className="grid gap-3.5 sm:grid-cols-2">
          {uniqueFeatures.map((item) => (
            <div
              key={item.title}
              className="rounded-[10px] border border-[#292929] bg-[#111111] p-4 sm:p-5 space-y-2"
            >
              <div className="flex items-center gap-2.5">
                <div className="h-8 w-8 rounded-[8px] border border-[#292929] bg-[#171717] flex items-center justify-center shrink-0">
                  {item.icon}
                </div>
                <h3 className="text-[14px] font-semibold text-[#FAFAFA]">{item.title}</h3>
              </div>
              <p className="text-[13px] text-[#A1A1AA] leading-relaxed">{item.description}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Supported Frameworks */}
      <section className="rounded-[10px] border border-[#292929] bg-[#111111] p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2.5">
          <Code2 className="h-4 w-4 text-[#A1A1AA]" />
          <h2 className="text-[16px] font-semibold tracking-[-0.015em] text-[#FAFAFA]">
            Supported Output Targets
          </h2>
        </div>
        <p className="text-[13px] text-[#A1A1AA] leading-relaxed">
          Optimized for static sites and client-side single-page applications outputting{' '}
          <code className="font-mono text-[#FAFAFA]">dist/</code>,{' '}
          <code className="font-mono text-[#FAFAFA]">build/</code>, or{' '}
          <code className="font-mono text-[#FAFAFA]">out/</code> directories (or plain{' '}
          <code className="font-mono text-[#FAFAFA]">index.html</code>).
        </p>
        <div className="flex flex-wrap gap-2">
          {['React + Vite', 'Create React App', 'Next.js Static Export', 'HTML / CSS / JS'].map(
            (tech) => (
              <span
                key={tech}
                className="px-2.5 py-1 rounded-[6px] border border-[#292929] bg-[#171717] text-[12px] font-medium text-[#FAFAFA]"
              >
                {tech}
              </span>
            )
          )}
        </div>
      </section>

      {/* Architecture */}
      <section className="space-y-4">
        <h2 className="text-[18px] font-semibold tracking-[-0.015em] text-[#FAFAFA]">
          Deployment Pipeline
        </h2>
        <div className="grid gap-4 md:grid-cols-3">
          {stages.map((stage, idx) => (
            <div
              key={stage.title}
              className="relative rounded-[10px] border border-[#292929] bg-[#111111] p-5 space-y-3"
            >
              <div className="h-9 w-9 rounded-[8px] border border-[#292929] bg-[#171717] flex items-center justify-center">
                {stage.icon}
              </div>
              <h3 className="text-[15px] font-semibold text-[#FAFAFA]">{stage.title}</h3>
              <p className="text-[13px] text-[#A1A1AA] leading-relaxed">{stage.description}</p>
              {idx < stages.length - 1 && (
                <ArrowRight
                  aria-hidden="true"
                  className="hidden md:block absolute top-1/2 -right-3 -translate-y-1/2 h-4 w-4 text-[#85858D] bg-[#0A0A0A]"
                />
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Tech Stack */}
      <section className="rounded-[10px] border border-[#292929] bg-[#111111] overflow-hidden">
        <div className="flex items-center gap-2.5 px-5 py-3.5 border-b border-[#292929]">
          <Cpu className="h-4 w-4 text-[#A1A1AA]" />
          <h2 className="text-[15px] font-semibold text-[#FAFAFA]">System Stack</h2>
        </div>
        <div className="divide-y divide-[#292929]">
          {stack.map((row) => (
            <div
              key={row.label}
              className="grid grid-cols-1 sm:grid-cols-[180px_1fr] gap-1 sm:gap-4 px-5 py-3 text-[13px]"
            >
              <span className="text-[#85858D] font-medium">{row.label}</span>
              <span className="font-mono text-[#FAFAFA]">{row.value}</span>
            </div>
          ))}
        </div>
      </section>

      {/* Creator Card */}
      <section className="rounded-[10px] border border-[#292929] bg-[#111111] p-5 sm:p-7">
        <div className="flex flex-col sm:flex-row items-center sm:items-stretch gap-6">
          <div className="w-44 h-56 sm:w-52 sm:h-64 rounded-[10px] overflow-hidden border border-[#292929] bg-[#171717] shrink-0">
            <img
              src="/Prateek%20Kalwar.png"
              alt="Prateek Kalwar"
              className="h-full w-full object-cover object-top"
            />
          </div>

          <div className="flex-1 flex flex-col justify-between gap-5 text-center sm:text-left min-w-0">
            <div className="space-y-3">
              <div className="text-[11px] uppercase tracking-wider font-medium text-[#85858D]">
                Built by the Developer
              </div>
              <div>
                <h2 className="text-[22px] font-semibold tracking-[-0.02em] text-[#FAFAFA]">
                  Prateek Kalwar
                </h2>
                <p className="text-[13px] font-medium text-[#4ADE80] mt-0.5">
                  B.Tech CSE @ Techno Main Salt Lake (2024–2028) · Kolkata, India
                </p>
              </div>
              <p className="text-[13px] text-[#A1A1AA] leading-relaxed">
                Computer Science undergraduate passionate about distributed systems, cloud
                infrastructure, and applied AI/ML. I built PushPort to turn event-driven Redis
                queues, isolated Docker builds, and edge routing into a fast, transparent
                deployment platform — alongside solving 500+ DSA problems and building across
                TypeScript, Node.js, React, Java, and Python/PyTorch.
              </p>

              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-0.5">
                {[
                  'AWS AI & ML Scholar (Top 4,500 / 100k+)',
                  'AWS Cloud Practitioner',
                  'Flipkart GRiD 8.0 Semi-Finalist',
                  'CodeChef Starters 249 · Rank 828',
                ].map((badge) => (
                  <span
                    key={badge}
                    className="px-2.5 py-1 rounded-[6px] border border-[#292929] bg-[#171717] text-[11px] font-medium text-[#FAFAFA]"
                  >
                    {badge}
                  </span>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5">
              <a
                href="https://www.linkedin.com/in/prateekkalwar/"
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-9 items-center gap-2 rounded-[8px] border border-[#292929] bg-[#171717] px-4 text-[13px] font-medium text-[#FAFAFA] hover:border-[#404040] hover:bg-[#1C1C1C] transition-colors"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.88 8.56a1.68 1.68 0 0 0 1.68-1.68c0-.93-.75-1.69-1.68-1.69a1.69 1.69 0 0 0-1.69 1.69c0 .93.76 1.68 1.69 1.68m1.39 9.94v-8.37H5.5v8.37h2.77z" />
                </svg>
                <span>LinkedIn</span>
                <ExternalLink className="h-3 w-3 text-[#85858D]" />
              </a>

              <a
                href="https://x.com/prtk_03"
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-9 items-center gap-2 rounded-[8px] border border-[#292929] bg-[#171717] px-4 text-[13px] font-medium text-[#FAFAFA] hover:border-[#404040] hover:bg-[#1C1C1C] transition-colors"
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                </svg>
                <span>X</span>
                <ExternalLink className="h-3 w-3 text-[#85858D]" />
              </a>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
