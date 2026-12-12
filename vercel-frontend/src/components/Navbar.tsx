import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAppNavigation } from '../context/NavigationContext';
import { cn } from '../lib/utils';

export function Navbar() {
  const { pathname } = useLocation();
  const { goToDashboard, goToRoute } = useAppNavigation();
  const isDashboard =
    pathname === '/' || pathname === '/new' || pathname.startsWith('/deployments');
  const isAbout = pathname === '/about';

  return (
    <header className="sticky top-0 z-40 h-16 w-full border-b border-[#292929] bg-[#0A0A0A]/95 backdrop-blur-sm">
      <div className="mx-auto flex h-full max-w-[1280px] items-center justify-between px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-4 sm:gap-5 min-w-0">
          <Link
            to="/"
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
              e.preventDefault();
              goToDashboard();
            }}
            className="flex items-center gap-2.5 text-[#FAFAFA] hover:opacity-85 transition-opacity duration-150 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] rounded-[6px]"
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
              className="text-[#FAFAFA] shrink-0"
            >
              <path
                d="M12 4L4 11.5L5.8 13.3L12 7.5L18.2 13.3L20 11.5L12 4Z"
                fill="currentColor"
              />
              <path
                d="M12 10.5L4 18L5.8 19.8L12 14L18.2 19.8L20 18L12 10.5Z"
                fill="currentColor"
              />
            </svg>
            <span className="text-[15px] font-semibold tracking-[-0.015em] whitespace-nowrap">
              Pushport
            </span>
          </Link>

          <span className="h-4 w-px bg-[#292929] shrink-0" aria-hidden="true" />

          <nav aria-label="Primary navigation" className="flex items-center gap-1 sm:gap-2">
            <Link
              to="/"
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                e.preventDefault();
                goToDashboard();
              }}
              className={cn(
                'px-2.5 py-1.5 rounded-[6px] text-[13px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]',
                isDashboard
                  ? 'text-[#FAFAFA]'
                  : 'text-[#85858D] hover:text-[#FAFAFA]'
              )}
            >
              Dashboard
            </Link>
            <Link
              to="/about"
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                e.preventDefault();
                goToRoute('/about');
              }}
              className={cn(
                'px-2.5 py-1.5 rounded-[6px] text-[13px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]',
                isAbout
                  ? 'text-[#FAFAFA]'
                  : 'text-[#85858D] hover:text-[#FAFAFA]'
              )}
            >
              About
            </Link>
          </nav>
        </div>

        <div className="flex items-center shrink-0">
          <div
            title="Prateek Kalwar"
            aria-label="User profile: PK"
            className="h-8 w-8 rounded-full border border-[#292929] bg-[#171717] flex items-center justify-center text-[11px] font-medium tracking-wide text-[#A1A1AA] select-none"
          >
            PK
          </div>
        </div>
      </div>
    </header>
  );
}
