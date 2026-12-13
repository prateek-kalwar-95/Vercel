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
      <div className="mx-auto flex h-full max-w-[1280px] items-center justify-between gap-2 px-3 sm:px-6 lg:px-8">
        <div className="flex items-center gap-2 sm:gap-5 min-w-0">
          <Link
            to="/"
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
              e.preventDefault();
              goToDashboard();
            }}
            aria-label="PushPort Home"
            className="flex items-center text-[#FAFAFA] hover:opacity-85 transition-opacity duration-150 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] rounded-[6px]"
          >
            <img
              src="/pushport-mark.svg"
              alt="PushPort"
              className="h-6 w-6 sm:hidden object-contain shrink-0"
            />
            <img
              src="/pushport-logo.svg"
              alt="PushPort"
              className="hidden sm:block h-6 w-auto object-contain shrink-0"
            />
          </Link>

          <span className="hidden sm:block h-4 w-px bg-[#292929] shrink-0" aria-hidden="true" />

          <nav aria-label="Primary navigation" className="flex items-center gap-0.5 sm:gap-2 min-w-0">
            <Link
              to="/"
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                e.preventDefault();
                goToDashboard();
              }}
              className={cn(
                'px-2 sm:px-2.5 py-1.5 rounded-[6px] text-[12px] sm:text-[13px] font-medium whitespace-nowrap transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]',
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
                'px-2 sm:px-2.5 py-1.5 rounded-[6px] text-[12px] sm:text-[13px] font-medium whitespace-nowrap transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]',
                isAbout
                  ? 'text-[#FAFAFA]'
                  : 'text-[#85858D] hover:text-[#FAFAFA]'
              )}
            >
              About
            </Link>
          </nav>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {!user ? (
            <>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => openAuthModal('signin')}
                className="px-2.5 sm:px-3 whitespace-nowrap"
              >
                Sign in
              </Button>
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={() => openAuthModal('signup')}
                className="px-2.5 sm:px-3 whitespace-nowrap"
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
