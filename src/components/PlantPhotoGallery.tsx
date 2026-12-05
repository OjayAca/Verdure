import { useEffect, useMemo, useState } from 'react';
import { Camera, ChevronLeft, ChevronRight, Images, X } from 'lucide-react';
import type { CareLogEntry } from '../types/plant';
import {
  formatCareAction,
  formatReadableDate,
  getPlantCarePhotoLogs,
  type PhotoGallerySortOrder,
} from '../utils/plantLogic';
import { PlantImage } from './PlantImage';

interface PlantPhotoGalleryProps {
  plantId: string;
  plantName: string;
  logs: CareLogEntry[];
  todayKey: string;
  onRediagnose: () => void;
  onLightboxOpenChange?: (isOpen: boolean) => void;
}

export function PlantPhotoGallery({
  plantId,
  plantName,
  logs,
  todayKey,
  onRediagnose,
  onLightboxOpenChange,
}: PlantPhotoGalleryProps) {
  const [sortOrder, setSortOrder] = useState<PhotoGallerySortOrder>('oldest');
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  const photoLogs = useMemo(
    () => getPlantCarePhotoLogs(logs, plantId, sortOrder),
    [logs, plantId, sortOrder]
  );

  // Reset lightbox when switching plants or if list shrinks
  useEffect(() => {
    setActiveIndex(null);
  }, [plantId]);

  useEffect(() => {
    if (activeIndex !== null && activeIndex >= photoLogs.length) {
      setActiveIndex(photoLogs.length > 0 ? photoLogs.length - 1 : null);
    }
  }, [activeIndex, photoLogs.length]);

  useEffect(() => {
    onLightboxOpenChange?.(activeIndex !== null);
  }, [activeIndex, onLightboxOpenChange]);

  // Clean up lightbox state on unmount
  useEffect(() => {
    return () => {
      onLightboxOpenChange?.(false);
    };
  }, [onLightboxOpenChange]);

  useEffect(() => {
    if (activeIndex === null) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        setActiveIndex(null);
      } else if (e.key === 'ArrowLeft' && photoLogs.length > 1) {
        e.preventDefault();
        setActiveIndex((prev) =>
          prev === null ? null : (prev - 1 + photoLogs.length) % photoLogs.length
        );
      } else if (e.key === 'ArrowRight' && photoLogs.length > 1) {
        e.preventDefault();
        setActiveIndex((prev) => (prev === null ? null : (prev + 1) % photoLogs.length));
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeIndex, photoLogs.length]);

  const activeEntry = activeIndex !== null ? photoLogs[activeIndex] ?? null : null;

  return (
    <section
      aria-label="Care photo gallery"
      data-testid="plant-photo-gallery"
      className="pt-6 border-t border-[#E2E6DF] space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-lg font-semibold text-[#141A16]">
            Care Photo Gallery
          </h3>
          <p className="text-xs text-[#525E56] mt-0.5 tabular-nums">
            {photoLogs.length === 0
              ? 'Chronological visual record from care logs and health scans'
              : `${photoLogs.length} ${photoLogs.length === 1 ? 'photo' : 'photos'} logged in care history`}
          </p>
        </div>

        {photoLogs.length > 1 && (
          <div
            role="group"
            aria-label="Photo gallery chronological order"
            className="inline-flex items-center p-0.5 bg-[#ECEFE9] rounded-lg shrink-0"
          >
            <button
              type="button"
              onClick={() => setSortOrder('oldest')}
              aria-pressed={sortOrder === 'oldest'}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                sortOrder === 'oldest'
                  ? 'bg-white text-[#141A16] shadow-xs'
                  : 'text-[#525E56] hover:text-[#141A16]'
              }`}
            >
              Oldest First
            </button>
            <button
              type="button"
              onClick={() => setSortOrder('newest')}
              aria-pressed={sortOrder === 'newest'}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                sortOrder === 'newest'
                  ? 'bg-white text-[#141A16] shadow-xs'
                  : 'text-[#525E56] hover:text-[#141A16]'
              }`}
            >
              Newest First
            </button>
          </div>
        )}
      </div>

      {photoLogs.length === 0 ? (
        <div className="bg-white border border-[#E2E6DF] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#F3F5F1] flex items-center justify-center text-[#525E56] shrink-0">
              <Images className="w-4 h-4" aria-hidden="true" />
            </div>
            <div>
              <p className="text-sm font-medium text-[#141A16]">No care log photos yet</p>
              <p className="text-xs text-[#525E56] mt-0.5 leading-relaxed">
                Attach a snapshot when logging a care entry below or run a photo check to track foliage changes over time.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onRediagnose}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-[#1F4E3D] bg-[#EEF3F0] hover:bg-[#E1EAE4] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Camera className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Scan Photo</span>
          </button>
        </div>
      ) : (
        <div
          data-testid="plant-photo-grid"
          className="grid grid-cols-2 sm:grid-cols-3 gap-3.5"
        >
          {photoLogs.map((entry, idx) => (
            <button
              key={entry.id}
              type="button"
              onClick={() => setActiveIndex(idx)}
              aria-label={`View ${formatCareAction(entry.action)} photo from ${formatReadableDate(entry.date, todayKey)} (${entry.date})`}
              className="group text-left flex flex-col gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1F4E3D] rounded-lg cursor-pointer"
            >
              <div className="aspect-[4/3] w-full rounded-lg overflow-hidden bg-[#ECEFE9] border border-[#E2E6DF] group-hover:border-[#1F4E3D] transition-colors">
                <PlantImage
                  src={entry.photoUrl || ''}
                  alt={`${plantName} ${formatCareAction(entry.action)} on ${entry.date}`}
                  title={plantName}
                  className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                />
              </div>
              <div className="px-0.5 space-y-0.5 min-w-0">
                <div className="flex items-center gap-1.5 text-[11px] text-[#525E56] truncate">
                  <span className="font-mono font-medium text-[#141A16] tabular-nums">
                    {formatReadableDate(entry.date, todayKey)}
                  </span>
                  <span aria-hidden="true" className="text-[#C4CCC1]">·</span>
                  <span className="truncate">{formatCareAction(entry.action)}</span>
                </div>
                {entry.note && (
                  <p className="text-xs text-[#525E56] line-clamp-1">
                    {entry.note}
                  </p>
                )}
              </div>
            </button>
          ))}
        </div>
      )}

      {/* High-Contrast Lightbox Viewer */}
      {activeEntry && activeIndex !== null && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${plantName} care photo viewer`}
          data-testid="photo-lightbox"
          onClick={(e) => {
            if (e.target === e.currentTarget) setActiveIndex(null);
          }}
          className="fixed inset-0 z-[60] bg-[#141A16]/85 backdrop-blur-xs flex items-center justify-center p-4 sm:p-6"
        >
          <div className="w-full max-w-3xl bg-[#141A16] border border-[#2C3530] rounded-xl overflow-hidden flex flex-col">
            {/* Lightbox Top Controls */}
            <div className="px-4 py-3 border-b border-[#2C3530] flex items-center justify-between gap-4 text-[#F8F9F7]">
              <div className="flex items-center gap-2 text-xs min-w-0">
                <span className="font-semibold truncate">{plantName}</span>
                <span aria-hidden="true" className="text-[#6C7870]">·</span>
                <span className="font-mono text-[#B7C1B9] tabular-nums whitespace-nowrap">
                  {activeIndex + 1} / {photoLogs.length}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setActiveIndex(null)}
                aria-label="Close photo viewer"
                className="p-1.5 text-[#D4DBD1] hover:text-white hover:bg-white/10 rounded-lg transition-colors shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            {/* Image Stage */}
            <div className="relative bg-[#0D110F] flex items-center justify-center min-h-[260px] max-h-[65vh]">
              <img
                src={activeEntry.photoUrl}
                alt={`${plantName} ${formatCareAction(activeEntry.action)} on ${activeEntry.date}`}
                referrerPolicy="no-referrer"
                className="max-h-[65vh] w-auto max-w-full object-contain"
              />

              {photoLogs.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      setActiveIndex((activeIndex - 1 + photoLogs.length) % photoLogs.length)
                    }
                    aria-label="Previous photo"
                    className="absolute left-3 top-1/2 -translate-y-1/2 p-2.5 rounded-full bg-[#141A16]/80 hover:bg-[#141A16] text-white border border-white/15 transition-colors cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveIndex((activeIndex + 1) % photoLogs.length)}
                    aria-label="Next photo"
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-2.5 rounded-full bg-[#141A16]/80 hover:bg-[#141A16] text-white border border-white/15 transition-colors cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" aria-hidden="true" />
                  </button>
                </>
              )}
            </div>

            {/* Lightbox Caption Metadata */}
            <div className="px-5 py-4 bg-[#141A16] text-[#F8F9F7] space-y-1 border-t border-[#2C3530]">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#C6CFC8]">
                <span className="font-semibold text-white">
                  {formatCareAction(activeEntry.action)}
                </span>
                <span aria-hidden="true" className="text-[#6C7870]">·</span>
                <span className="font-mono tabular-nums">
                  {formatReadableDate(activeEntry.date, todayKey)} ({activeEntry.date})
                </span>
              </div>
              {activeEntry.note && (
                <p className="text-sm text-[#E2E6DF] leading-relaxed">{activeEntry.note}</p>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
