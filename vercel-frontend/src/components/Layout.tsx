import React from 'react';
import { Navbar } from './Navbar';
import { ToastContainer } from './ui/Toast';

export function Layout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen flex flex-col bg-[#0A0A0A] text-[#FAFAFA] font-sans overflow-x-hidden">
      <Navbar />
      <main className="flex-1 mx-auto w-full min-w-0 max-w-[1280px] px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        {children}
      </main>
      <ToastContainer />
    </div>
  );
}
