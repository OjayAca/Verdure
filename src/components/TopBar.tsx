import { Camera } from 'lucide-react';
import type { ActiveView } from '../types/plant';

interface TopBarProps {
  activeView: ActiveView;
  onNavigate: (view: ActiveView) => void;
  onScanPlant: () => void;
}

const NAV_ITEMS: { id: ActiveView; label: string }[] = [
  { id: 'collection', label: 'Collection' },
  { id: 'identify', label: 'Identify' },
  { id: 'schedule', label: 'Schedule' },
  { id: 'history', label: 'History' },
];

export function TopBar({ activeView, onNavigate, onScanPlant }: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 bg-[#F8F9F7]/95 backdrop-blur-sm border-b border-[#E2E6DF]">
      <div className="max-w-[1240px] mx-auto px-4 sm:px-6 lg:px-8">
        <div className="h-14 sm:h-16 flex items-center justify-between gap-4 sm:gap-8">
          {/* Zone 1: Brand Wordmark (single text element) */}
          <button
            type="button"
            onClick={() => onNavigate('collection')}
            className="font-display text-2xl font-semibold tracking-tight text-[#141A16] hover:text-[#1F4E3D] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Verdure
          </button>

          {/* Zone 2: Primary Navigation (clean single-line typography) */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-7 text-sm font-medium"
          >
            {NAV_ITEMS.map((item) => {
              const isActive = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`relative py-5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? 'text-[#141A16] font-semibold'
                      : 'text-[#525E56] hover:text-[#141A16]'
                  }`}
                >
                  {item.label}
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 bottom-0 h-[2px] bg-[#1F4E3D]"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={onScanPlant}
              className="inline-flex items-center gap-2 px-3.5 sm:px-4 py-2 text-sm font-medium text-white bg-[#1F4E3D] hover:bg-[#173D2F] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Camera className="w-4 h-4 stroke-[1.75]" aria-hidden="true" />
              <span>Scan Plant</span>
            </button>
          </div>
        </div>

        {/* Mobile compact nav row (keeps total header well within 15% mobile height cap) */}
        <nav
          aria-label="Mobile navigation"
          className="flex md:hidden items-center justify-between border-t border-[#E2E6DF] -mx-4 px-4 overflow-x-auto"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative py-2.5 px-2 text-sm font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive ? 'text-[#1F4E3D] font-semibold' : 'text-[#525E56]'
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-1 bottom-0 h-[2px] bg-[#1F4E3D]"
                  />
                )}
              </button>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
