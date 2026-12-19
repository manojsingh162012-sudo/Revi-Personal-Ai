import React from 'react';
import { Clock, GraduationCap, Home } from 'lucide-react';
import { ReviLogo } from './ReviLogo.tsx';
import type { AppDestination } from '../types/revi.ts';

interface NavigationChromeProps {
  active: AppDestination;
  onNavigate: (dest: AppDestination) => void;
}

const DESTINATIONS: Array<{ id: AppDestination; label: string; icon: React.ReactNode }> = [
  { id: 'home', label: 'Home', icon: <Home className="w-5 h-5" /> },
  { id: 'history', label: 'History', icon: <Clock className="w-5 h-5" /> },
  { id: 'english', label: 'English Practice', icon: <GraduationCap className="w-5 h-5" /> },
];

export const TopDesktopNav: React.FC<NavigationChromeProps> = ({ active, onNavigate }) => {
  return (
    <header className="hidden md:flex items-center justify-between gap-8 px-8 py-4 border-b border-white/10 bg-[#030716]/70 backdrop-blur-xl sticky top-0 z-30">
      <button
        type="button"
        onClick={() => onNavigate('home')}
        className="cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8] rounded-xl"
        aria-label="Go to Revi.ai Home"
      >
        <ReviLogo size="sm" />
      </button>

      <nav aria-label="Main navigation" className="flex items-center gap-8 text-sm font-medium">
        {DESTINATIONS.map((item) => {
          const isActive = active === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              className={`relative py-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                isActive ? 'text-white' : 'text-[#94A3B8] hover:text-white'
              }`}
            >
              {item.label}
              {isActive && (
                <span className="absolute left-0 right-0 -bottom-0.5 h-0.5 rounded-full bg-gradient-to-r from-[#38BDF8] to-[#8B5CF6]" />
              )}
            </button>
          );
        })}
      </nav>

      <button
        type="button"
        onClick={() => onNavigate('english')}
        className="px-4 py-2 rounded-xl text-xs font-semibold text-white bg-gradient-to-r from-[#168BFF] to-[#8B5CF6] hover:brightness-110 transition whitespace-nowrap shrink-0 cursor-pointer"
      >
        Practice Now
      </button>
    </header>
  );
};

export const BottomMobileNav: React.FC<NavigationChromeProps> = ({ active, onNavigate }) => {
  return (
    <nav
      aria-label="Mobile navigation"
      className="md:hidden fixed bottom-0 left-0 right-0 z-40 pb-safe bg-[#030716]/88 backdrop-blur-xl border-t border-white/10"
    >
      <div className="grid grid-cols-3 items-center h-16 px-2">
        {DESTINATIONS.map((item) => {
          const isActive = active === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              className={`flex flex-col items-center justify-center gap-1 min-h-[48px] rounded-2xl transition-colors cursor-pointer ${
                isActive ? 'text-[#38BDF8]' : 'text-[#94A3B8] hover:text-white'
              }`}
            >
              {item.icon}
              <span className="text-[11px] font-medium whitespace-nowrap">{item.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
