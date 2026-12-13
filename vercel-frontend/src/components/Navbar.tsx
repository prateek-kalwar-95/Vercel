import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { LogOut, User as UserIcon } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useAppNavigation } from '../context/NavigationContext';
import { cn } from '../lib/utils';
import { Button } from './ui/Button';

function getInitials(name?: string | null, email?: string | null): string {
  const source = (name || email || 'U').trim();
  const parts = source.split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export function Navbar() {
  const { pathname } = useLocation();
  const { goToDashboard, goToRoute } = useAppNavigation();
  const { user, openAuthModal, signOut } = useAuth();

  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const isDashboard =
    pathname === '/' || pathname === '/new' || pathname.startsWith('/deployments');
  const isAbout = pathname === '/about';

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [menuOpen]);

  const avatarUrl = user?.user_metadata?.avatar_url as string | undefined;
  const fullName =
    (user?.user_metadata?.full_name as string | undefined) ||
    (user?.user_metadata?.name as string | undefined) ||
    (user?.user_metadata?.user_name as string | undefined);
  const initials = getInitials(fullName, user?.email);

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

        <div className="flex items-center gap-2 shrink-0">
          {!user ? (
            <>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => openAuthModal('signin')}
              >
                Sign in
              </Button>
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={() => openAuthModal('signup')}
              >
                Sign up
              </Button>
            </>
          ) : (
            <div ref={menuRef} className="relative">
              <button
                type="button"
                onClick={() => setMenuOpen((prev) => !prev)}
                aria-label="Account menu"
                aria-expanded={menuOpen}
                className="h-8 w-8 rounded-full border border-[#292929] bg-[#171717] flex items-center justify-center text-[11px] font-medium tracking-wide text-[#FAFAFA] hover:border-[#404040] transition-colors overflow-hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]"
              >
                {avatarUrl ? (
                  <img
                    src={avatarUrl}
                    alt={fullName || user.email || 'User avatar'}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  initials
                )}
              </button>

              {menuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-2 w-56 rounded-[8px] border border-[#292929] bg-[#171717] py-1.5 shadow-xl z-50"
                >
                  <div className="px-3 py-2 border-b border-[#292929]">
                    <div className="flex items-center gap-2 text-[13px] font-medium text-[#FAFAFA] truncate">
                      <UserIcon className="h-3.5 w-3.5 text-[#A1A1AA] shrink-0" />
                      <span className="truncate">{fullName || 'Signed in'}</span>
                    </div>
                    {user.email && (
                      <div className="text-[12px] text-[#85858D] truncate mt-0.5">
                        {user.email}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      void signOut();
                    }}
                    className="flex w-full items-center gap-2 px-3 py-2 text-[13px] text-[#FAFAFA] hover:bg-[#1C1C1C] transition-colors text-left"
                  >
                    <LogOut className="h-3.5 w-3.5 text-[#A1A1AA]" />
                    <span>Sign out</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
