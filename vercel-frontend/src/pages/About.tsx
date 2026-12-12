import React from 'react';
import { ArrowRight, Code2, Cpu, Database, Globe, Server } from 'lucide-react';

export function About() {
  const stages = [
    {
      icon: <Server className="h-4 w-4 text-[#FAFAFA]" />,
      title: '1. Clone & Build',
      description:
        'When you submit a GitHub repository or subfolder URL, the ingestion service clones the repo, detects frontend targets, and runs the build script.',
    },
    {
      icon: <Database className="h-4 w-4 text-[#FAFAFA]" />,
      title: '2. Upload to S3',
      description:
        'Compiled static assets (dist/, build/, or out/) are recursively uploaded to S3-compatible object storage keyed by your deployment ID.',
    },
    {
      icon: <Globe className="h-4 w-4 text-[#FAFAFA]" />,
      title: '3. Edge Serving',
      description:
        'The request handler maps each unique deployment subdomain directly to its S3 prefix and streams static files with proper MIME types.',
    },
  ];

  const stack = [
    { label: 'Frontend', value: 'React, TypeScript, Tailwind CSS, Zustand' },
    { label: 'Upload & SSE API', value: 'Express.js, TypeScript, Simple-Git' },
    { label: 'Queue & Pub/Sub', value: 'Redis Lists, Hashes, Pub/Sub & SSE' },
    { label: 'Storage', value: 'AWS S3 / Cloudflare R2' },
    { label: 'Proxy', value: 'Dynamic subdomain routing via Express' },
  ];

  return (
    <div className="max-w-4xl space-y-10 pb-8">
      <div className="space-y-2">
        <h1 className="text-[28px] sm:text-[32px] font-semibold tracking-[-0.025em] text-[#FAFAFA]">
          About Pushport
        </h1>
        <p className="text-[14px] text-[#A1A1AA] max-w-2xl leading-relaxed">
          A microservices-based static deployment engine that clones repositories, builds frontend
          bundles in an async worker queue, and streams live logs over SSE.
        </p>
      </div>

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
          <code className="font-mono text-[#FAFAFA]">out/</code> directories.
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
    </div>
  );
}
