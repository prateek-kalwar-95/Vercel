import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { GitBranch, Triangle } from 'lucide-react';
import { cn } from '../lib/utils';

export function Layout({ children }: { children: React.ReactNode }) {
  const location = useLocation();

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground font-sans">
      <header className="sticky top-0 z-50 w-full border-b border-border bg-background/80 backdrop-blur-md">
        <div className="container mx-auto max-w-6xl flex h-14 items-center justify-between px-4">
          <div className="flex items-center gap-6">
            <Link to="/" className="flex items-center gap-2 hover:opacity-80 transition-opacity">
              <Triangle className="h-6 w-6 fill-primary" />
              <span className="font-bold text-lg hidden sm:inline-block">Acme Deploy</span>
            </Link>
            <nav className="flex items-center gap-4 text-sm font-medium">
              <Link
                to="/"
                className={cn(
                  "transition-colors hover:text-foreground/80",
                  location.pathname === '/' ? "text-foreground" : "text-foreground/60"
                )}
              >
                Dashboard
              </Link>
              <Link
                to="/about"
                className={cn(
                  "transition-colors hover:text-foreground/80",
                  location.pathname === '/about' ? "text-foreground" : "text-foreground/60"
                )}
              >
                About
              </Link>
              {/* <Link 
                to="/new" 
                className={cn(
                  "transition-colors hover:text-foreground/80", 
                  location.pathname === '/new' ? "text-foreground" : "text-foreground/60"
                )}
              >
                New Project
              </Link> */}
            </nav>
          </div>
          <div className="flex items-center gap-4">
            {/* <a href="https://github.com" target="_blank" rel="noreferrer" className="text-muted-foreground hover:text-foreground transition-colors">
              <GitBranch className="h-5 w-5" />
            </a> */}
            <div className="h-8 w-8 rounded-full bg-gradient-to-tr from-accent to-purple-500" />
          </div>
        </div>
      </header>
      <main className="flex-1 container mx-auto max-w-6xl p-4 md:p-8">
        {children}
      </main>
    </div>
  );
}
