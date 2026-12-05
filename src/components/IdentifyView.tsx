import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Droplets,
  ImagePlus,
  RefreshCw,
  ShieldAlert,
  Sun,
  Upload,
  X,
} from 'lucide-react';
import { SAMPLE_SPECIMEN_PHOTOS } from '../data/seedPlants';
import type { Plant, PlantDiagnosis } from '../types/plant';
import { formatHealthStatus, formatLightLevel } from '../utils/plantLogic';
import { PlantImage } from './PlantImage';

interface IdentifyViewProps {
  plants: Plant[];
  initialTargetPlantId?: string | null;
  onSaveNewPlant: (
    diagnosis: PlantDiagnosis,
    options: { nickname: string; room: string; photoUrl: string }
  ) => { ok: true; plantId: string } | { ok: false; error: string };
  onAttachDiagnosisToExisting: (
    plantId: string,
    diagnosis: PlantDiagnosis,
    photoUrl: string
  ) => void;
  onGoToCollection: () => void;
}

const ROOM_OPTIONS = ['Living Room', 'Bedroom', 'Study', 'Kitchen', 'Bathroom', 'Entryway'];

const LIGHT_CONTEXT_OPTIONS = [
  'East window (gentle morning sun)',
  'South window (bright light most of day)',
  'West window (warm afternoon sun)',
  'North window (soft low indirect light)',
  'Interior shelf / artificial grow light',
];

async function readImageFileAsCompressedBase64(file: File): Promise<{
  dataUrl: string;
  base64: string;
  mimeType: string;
}> {
  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.readAsDataURL(file);
  });

  // Resize large phone photos down to max 1400px edge to keep API latency snappy
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('The selected file could not be decoded as an image.'));
    el.src = rawDataUrl;
  });

  const maxEdge = 1400;
  let targetW = img.naturalWidth || img.width;
  let targetH = img.naturalHeight || img.height;
  if (targetW > maxEdge || targetH > maxEdge) {
    const scale = maxEdge / Math.max(targetW, targetH);
    targetW = Math.round(targetW * scale);
    targetH = Math.round(targetH * scale);
  }

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    const [prefix, b64] = rawDataUrl.split(',');
    const mimeMatch = prefix.match(/data:(.*?);base64/);
    return {
      dataUrl: rawDataUrl,
      base64: b64 || '',
      mimeType: mimeMatch?.[1] || file.type || 'image/jpeg',
    };
  }
  ctx.drawImage(img, 0, 0, targetW, targetH);
  const compressedDataUrl = canvas.toDataURL('image/jpeg', 0.86);
  const [, base64] = compressedDataUrl.split(',');
  return {
    dataUrl: compressedDataUrl,
    base64: base64 || '',
    mimeType: 'image/jpeg',
  };
}

async function fetchLocalAssetAsBase64(url: string): Promise<{
  dataUrl: string;
  base64: string;
  mimeType: string;
}> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error('Could not load sample specimen image.');
  }
  const blob = await response.blob();
  const file = new File([blob], 'sample.jpg', { type: blob.type || 'image/jpeg' });
  return readImageFileAsCompressedBase64(file);
}

export function IdentifyView({
  plants,
  initialTargetPlantId,
  onSaveNewPlant,
  onAttachDiagnosisToExisting,
  onGoToCollection,
}: IdentifyViewProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [mode, setMode] = useState<'new' | 'existing'>(initialTargetPlantId ? 'existing' : 'new');
  const [targetPlantId, setTargetPlantId] = useState<string>(
    initialTargetPlantId || plants[0]?.id || ''
  );

  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string>('');
  const [photoBase64, setPhotoBase64] = useState<string>('');
  const [photoMimeType, setPhotoMimeType] = useState<string>('image/jpeg');
  const [photoLabel, setPhotoLabel] = useState<string>('');

  const [roomLight, setRoomLight] = useState<string>(LIGHT_CONTEXT_OPTIONS[0]);
  const [notes, setNotes] = useState<string>('');
  const [dragActive, setDragActive] = useState(false);

  const [validationError, setValidationError] = useState<string>('');
  const [apiError, setApiError] = useState<string>('');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [diagnosis, setDiagnosis] = useState<PlantDiagnosis | null>(null);

  const [saveNickname, setSaveNickname] = useState('');
  const [saveRoom, setSaveRoom] = useState('Living Room');
  const [saveError, setSaveError] = useState('');
  const [savedNotice, setSavedNotice] = useState('');

  useEffect(() => {
    if (initialTargetPlantId) {
      setMode('existing');
      setTargetPlantId(initialTargetPlantId);
    }
  }, [initialTargetPlantId]);

  async function handleFileSelected(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setValidationError('Please choose an image file (JPEG, PNG, or WebP).');
      return;
    }
    setValidationError('');
    setApiError('');
    setSavedNotice('');
    try {
      const processed = await readImageFileAsCompressedBase64(file);
      setPhotoPreviewUrl(processed.dataUrl);
      setPhotoBase64(processed.base64);
      setPhotoMimeType(processed.mimeType);
      setPhotoLabel(file.name);
      setDiagnosis(null);
    } catch (err) {
      setValidationError(err instanceof Error ? err.message : 'Unable to read that image file.');
    }
  }

  async function handleSelectSample(sample: (typeof SAMPLE_SPECIMEN_PHOTOS)[number]) {
    setValidationError('');
    setApiError('');
    setSavedNotice('');
    try {
      const processed = await fetchLocalAssetAsBase64(sample.photoUrl);
      setPhotoPreviewUrl(sample.photoUrl);
      setPhotoBase64(processed.base64);
      setPhotoMimeType(processed.mimeType);
      setPhotoLabel(sample.label);
      setNotes(sample.defaultNotes);
      setDiagnosis(null);
    } catch (err) {
      setValidationError(err instanceof Error ? err.message : 'Failed to load sample specimen.');
    }
  }

  function clearPhoto() {
    setPhotoPreviewUrl('');
    setPhotoBase64('');
    setPhotoLabel('');
    setDiagnosis(null);
    setApiError('');
    setValidationError('');
    setSavedNotice('');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }

  async function handleAnalyze(e: React.FormEvent) {
    e.preventDefault();
    setSavedNotice('');
    setSaveError('');

    if (!photoBase64) {
      setValidationError('Upload a leaf or potted plant photo first so we can analyze it.');
      return;
    }

    if (mode === 'existing' && !targetPlantId) {
      setValidationError('Choose which existing plant you are re-diagnosing.');
      return;
    }

    setValidationError('');
    setApiError('');
    setIsAnalyzing(true);
    setDiagnosis(null);

    try {
      const response = await fetch('/api/analyze-plant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: photoBase64,
          mimeType: photoMimeType,
          notes,
          roomLight,
        }),
      });

      const payload = (await response.json()) as {
        diagnosis?: PlantDiagnosis;
        error?: string;
      };

      if (!response.ok || !payload.diagnosis) {
        setApiError(
          payload.error ||
            'Could not complete plant analysis. Please verify your API configuration and try again.'
        );
        return;
      }

      setDiagnosis(payload.diagnosis);
      setSaveNickname(payload.diagnosis.commonName);
    } catch {
      setApiError('Unable to reach the analysis service. Check your connection and try again.');
    } finally {
      setIsAnalyzing(false);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  function handleSaveDiagnosis(e: React.FormEvent) {
    e.preventDefault();
    if (!diagnosis) return;
    setSaveError('');

    if (mode === 'existing' && targetPlantId) {
      onAttachDiagnosisToExisting(targetPlantId, diagnosis, photoPreviewUrl);
      const target = plants.find((p) => p.id === targetPlantId);
      setSavedNotice(
        `Diagnosis saved to ${target?.commonName || 'plant'} and care history updated.`
      );
      return;
    }

    const result = onSaveNewPlant(diagnosis, {
      nickname: saveNickname.trim() || diagnosis.commonName,
      room: saveRoom,
      photoUrl: photoPreviewUrl,
    });
    if (!result.ok) {
      setSaveError(result.error);
      return;
    }
    setSavedNotice(`${diagnosis.commonName} added to your ${saveRoom} collection.`);
  }

  const healthColor =
    diagnosis?.healthStatus === 'healthy'
      ? 'text-[#15803D]'
      : diagnosis?.healthStatus === 'needs_attention'
      ? 'text-[#B45309]'
      : 'text-[#B91C1C]';

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pt-2">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-[#141A16] text-balance">
            Identify &amp; Diagnose
          </h1>
          <p className="mt-2 text-sm text-[#525E56] max-w-2xl">
            Upload a close-up leaf photo or whole pot shot to identify the species, diagnose stress symptoms, and generate a tailored light and watering plan.
          </p>
        </div>

        {/* Mode Toggle */}
        {plants.length > 0 && (
          <div
            role="group"
            aria-label="Diagnosis destination"
            className="inline-flex items-center p-1 bg-[#ECEFE9] rounded-lg self-start sm:self-auto shrink-0"
          >
            <button
              type="button"
              onClick={() => setMode('new')}
              aria-pressed={mode === 'new'}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                mode === 'new'
                  ? 'bg-white text-[#141A16] shadow-xs'
                  : 'text-[#525E56] hover:text-[#141A16]'
              }`}
            >
              Identify New Plant
            </button>
            <button
              type="button"
              onClick={() => setMode('existing')}
              aria-pressed={mode === 'existing'}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                mode === 'existing'
                  ? 'bg-white text-[#141A16] shadow-xs'
                  : 'text-[#525E56] hover:text-[#141A16]'
              }`}
            >
              Check Existing Plant
            </button>
          </div>
        )}
      </section>

      {/* Split Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Column: Photo Upload & Context Form */}
        <form
          onSubmit={handleAnalyze}
          noValidate
          className="lg:col-span-5 bg-white border border-[#E2E6DF] rounded-xl p-6 space-y-5"
        >
          {mode === 'existing' && plants.length > 0 && (
            <div>
              <label
                htmlFor="existing-plant-select"
                className="block text-xs font-medium text-[#37423B] mb-1.5"
              >
                Plant to Re-diagnose
              </label>
              <select
                id="existing-plant-select"
                value={targetPlantId}
                onChange={(e) => setTargetPlantId(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#F8F9F7] border border-[#D4DBD1] rounded-lg text-[#141A16] focus:bg-white focus:border-[#1F4E3D] focus:outline-none"
              >
                {plants.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.commonName} ({p.room})
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Upload Dropzone or Preview */}
          <div>
            <span className="block text-xs font-medium text-[#37423B] mb-1.5">
              Leaf or Pot Photograph *
            </span>

            <input
              ref={fileInputRef}
              id="plant-photo-input"
              type="file"
              accept="image/jpeg,image/png,image/webp,image/heic"
              onChange={(e) => handleFileSelected(e.target.files?.[0])}
              className="sr-only"
            />

            {!photoPreviewUrl ? (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragActive(false);
                  handleFileSelected(e.dataTransfer.files?.[0]);
                }}
                className={`border border-dashed rounded-xl p-8 text-center transition-colors ${
                  dragActive
                    ? 'border-[#1F4E3D] bg-[#EEF3F0]'
                    : 'border-[#C5CEC2] bg-[#F8F9F7] hover:border-[#1F4E3D]'
                }`}
              >
                <div className="w-11 h-11 rounded-full bg-white border border-[#E2E6DF] flex items-center justify-center mx-auto mb-3 text-[#1F4E3D]">
                  <Upload className="w-5 h-5" aria-hidden="true" />
                </div>
                <p className="text-sm font-medium text-[#141A16]">
                  Drop a leaf or pot photo here
                </p>
                <p className="text-xs text-[#525E56] mt-1">
                  Natural daylight photos showing leaf texture and soil work best (JPG, PNG, WebP)
                </p>
                <label
                  htmlFor="plant-photo-input"
                  className="mt-4 inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-[#141A16] bg-white border border-[#D4DBD1] hover:border-[#1F4E3D] rounded-lg cursor-pointer transition-colors"
                >
                  <ImagePlus className="w-4 h-4" aria-hidden="true" />
                  <span>Choose Photo</span>
                </label>
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="relative aspect-[4/3] rounded-xl overflow-hidden bg-[#ECEFE9] border border-[#E2E6DF]">
                  <PlantImage
                    src={photoPreviewUrl}
                    alt={photoLabel || 'Uploaded plant specimen preview'}
                  />
                  <button
                    type="button"
                    onClick={clearPhoto}
                    aria-label="Remove selected photo"
                    className="absolute top-2.5 right-2.5 p-1.5 bg-[#141A16]/75 hover:bg-[#141A16] text-white rounded-lg transition-colors cursor-pointer"
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
                <div className="flex items-center justify-between gap-2 text-xs text-[#525E56]">
                  <span className="truncate">{photoLabel}</span>
                  <label
                    htmlFor="plant-photo-input"
                    className="font-medium text-[#1F4E3D] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Replace photo
                  </label>
                </div>
              </div>
            )}
          </div>

          {/* Sample Specimen Strip */}
          <div className="pt-1">
            <p className="text-xs font-medium text-[#525E56] mb-2">
              Or test with a sample specimen photo
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              {SAMPLE_SPECIMEN_PHOTOS.map((sample) => (
                <button
                  key={sample.id}
                  type="button"
                  onClick={() => handleSelectSample(sample)}
                  className="flex items-center gap-2.5 p-2 text-left bg-[#F8F9F7] hover:bg-[#EEF3F0] border border-[#E2E6DF] rounded-lg transition-colors cursor-pointer"
                >
                  <div className="w-11 h-9 rounded-md overflow-hidden shrink-0 bg-[#E4E8E1]">
                    <PlantImage src={sample.photoUrl} alt={sample.label} />
                  </div>
                  <span className="text-xs font-medium text-[#141A16] leading-tight line-clamp-2">
                    {sample.label}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Optional Room Light & Symptom Notes */}
          <div className="space-y-4 pt-2 border-t border-[#ECEFE9]">
            <div>
              <label
                htmlFor="identify-room-light"
                className="block text-xs font-medium text-[#37423B] mb-1.5"
              >
                Current Window / Light Exposure
              </label>
              <select
                id="identify-room-light"
                value={roomLight}
                onChange={(e) => setRoomLight(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#F8F9F7] border border-[#D4DBD1] rounded-lg text-[#141A16] focus:bg-white focus:border-[#1F4E3D] focus:outline-none"
              >
                {LIGHT_CONTEXT_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="identify-notes"
                className="block text-xs font-medium text-[#37423B] mb-1.5"
              >
                Observed Symptoms or Watering Notes (Optional)
              </label>
              <textarea
                id="identify-notes"
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g. Lower leaf tips turned brown and dry, watered once a week..."
                className="w-full px-3 py-2 text-sm bg-[#F8F9F7] border border-[#D4DBD1] rounded-lg text-[#141A16] placeholder:text-[#7A877E] focus:bg-white focus:border-[#1F4E3D] focus:outline-none resize-none"
              />
            </div>
          </div>

          {validationError && (
            <p role="alert" className="text-sm text-[#B91C1C]">
              {validationError}
            </p>
          )}

          <button
            type="submit"
            disabled={isAnalyzing}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-[#1F4E3D] hover:bg-[#173D2F] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
          >
            {isAnalyzing ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" aria-hidden="true" />
                <span>Analyzing Photo...</span>
              </>
            ) : (
              <>
                <Camera className="w-4 h-4" aria-hidden="true" />
                <span>Analyze Photo</span>
              </>
            )}
          </button>
        </form>

        {/* Right Column: Diagnostic Sheet / States */}
        <section
          aria-label="Diagnostic results"
          className="lg:col-span-7 bg-white border border-[#E2E6DF] rounded-xl p-6 sm:p-8"
        >
          {isAnalyzing ? (
            <div role="status" aria-live="polite" className="space-y-6">
              <div>
                <p className="text-xs font-medium text-[#1F4E3D]">Running botanical assessment</p>
                <h2 className="font-display text-2xl font-semibold text-[#141A16] mt-1">
                  Inspecting leaf veins, coloration, and potting cues...
                </h2>
              </div>
              <div className="space-y-3 animate-pulse">
                <div className="h-4 bg-[#ECEFE9] rounded w-3/4" />
                <div className="h-4 bg-[#ECEFE9] rounded w-full" />
                <div className="h-4 bg-[#ECEFE9] rounded w-5/6" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-[#ECEFE9] animate-pulse">
                <div className="h-20 bg-[#F3F5F1] rounded-lg" />
                <div className="h-20 bg-[#F3F5F1] rounded-lg" />
                <div className="h-20 bg-[#F3F5F1] rounded-lg" />
                <div className="h-20 bg-[#F3F5F1] rounded-lg" />
              </div>
            </div>
          ) : apiError ? (
            <div role="alert" className="space-y-4">
              <div className="flex items-start gap-3">
                <ShieldAlert className="w-5 h-5 text-[#B91C1C] shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <h2 className="font-display text-xl font-semibold text-[#141A16]">
                    Photo Analysis Unavailable
                  </h2>
                  <p className="text-sm text-[#37423B] mt-1.5 leading-relaxed">{apiError}</p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={handleAnalyze}
                  className="px-4 py-2 text-xs font-medium text-white bg-[#1F4E3D] hover:bg-[#173D2F] rounded-lg transition-colors cursor-pointer"
                >
                  Retry Analysis
                </button>
                <button
                  type="button"
                  onClick={onGoToCollection}
                  className="px-4 py-2 text-xs font-medium text-[#141A16] bg-white border border-[#D4DBD1] hover:border-[#141A16] rounded-lg transition-colors cursor-pointer"
                >
                  Back to Collection
                </button>
              </div>
            </div>
          ) : diagnosis ? (
            <div className="space-y-6">
              {!diagnosis.isPlantPhoto ? (
                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-[#B45309] text-sm font-semibold">
                    <AlertTriangle className="w-4 h-4" aria-hidden="true" />
                    <span>No Houseplant Detected</span>
                  </div>
                  <p className="text-sm text-[#37423B] leading-relaxed">
                    {diagnosis.diagnosisSummary}
                  </p>
                  <button
                    type="button"
                    onClick={clearPhoto}
                    className="px-4 py-2 text-xs font-medium text-[#141A16] bg-[#F0F2EE] hover:bg-[#E4E8E1] rounded-lg transition-colors cursor-pointer"
                  >
                    Upload a Different Photo
                  </button>
                </div>
              ) : (
                <>
                  {/* Species & Health Header */}
                  <div className="pb-5 border-b border-[#ECEFE9] space-y-2">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#525E56]">
                      <span className={`inline-flex items-center gap-1.5 font-semibold ${healthColor}`}>
                        {diagnosis.healthStatus === 'healthy' ? (
                          <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                        ) : (
                          <AlertTriangle className="w-4 h-4" aria-hidden="true" />
                        )}
                        <span>{formatHealthStatus(diagnosis.healthStatus)}</span>
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{diagnosis.family}</span>
                      <span aria-hidden="true">·</span>
                      <span>{diagnosis.confidenceLabel} match</span>
                    </div>

                    <h2 className="font-display text-3xl font-semibold text-[#141A16]">
                      {diagnosis.commonName}
                    </h2>
                    <p className="text-sm italic text-[#525E56]">{diagnosis.botanicalName}</p>
                    <p className="text-sm font-medium text-[#141A16] pt-1">
                      {diagnosis.healthHeadline}
                    </p>
                    <p className="text-sm text-[#37423B] leading-relaxed">
                      {diagnosis.diagnosisSummary}
                    </p>
                  </div>

                  {/* Care Prescription Grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4 text-sm pb-5 border-b border-[#ECEFE9]">
                    <div>
                      <div className="text-xs text-[#525E56] flex items-center gap-1.5">
                        <Droplets className="w-3.5 h-3.5 text-[#1F4E3D]" aria-hidden="true" />
                        <span>Watering Cadence</span>
                      </div>
                      <p className="font-semibold text-[#141A16] font-mono tabular-nums mt-0.5">
                        Every {diagnosis.wateringIntervalDays} days
                      </p>
                      <p className="text-xs text-[#525E56] mt-0.5">{diagnosis.wateringCue}</p>
                    </div>

                    <div>
                      <div className="text-xs text-[#525E56] flex items-center gap-1.5">
                        <Sun className="w-3.5 h-3.5 text-[#1F4E3D]" aria-hidden="true" />
                        <span>Light Requirement</span>
                      </div>
                      <p className="font-semibold text-[#141A16] mt-0.5">
                        {formatLightLevel(diagnosis.lightLevel)}
                      </p>
                      <p className="text-xs text-[#525E56] mt-0.5">{diagnosis.lightGuidance}</p>
                    </div>

                    <div>
                      <div className="text-xs text-[#525E56]">Humidity &amp; Soil Mix</div>
                      <p className="font-medium text-[#141A16] font-mono tabular-nums mt-0.5">
                        {diagnosis.humidityRange}
                      </p>
                      <p className="text-xs text-[#525E56] mt-0.5">{diagnosis.soilMix}</p>
                    </div>

                    <div>
                      <div className="text-xs text-[#525E56]">Fertilizing &amp; Pet Safety</div>
                      <p className="text-xs text-[#141A16] mt-0.5">{diagnosis.fertilizingSchedule}</p>
                      <p className="text-xs text-[#525E56] mt-0.5">{diagnosis.petSafety}</p>
                    </div>
                  </div>

                  {/* Observed Signs & Action Plan */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pb-5 border-b border-[#ECEFE9]">
                    <div>
                      <h3 className="text-xs font-semibold text-[#525E56] mb-2">Observed Signs</h3>
                      <ul className="space-y-1.5 text-sm text-[#2A332D] list-disc pl-4">
                        {diagnosis.observedSigns.map((sign, i) => (
                          <li key={i}>{sign}</li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <h3 className="text-xs font-semibold text-[#525E56] mb-2">
                        Recommended Action Plan
                      </h3>
                      <ol className="space-y-1.5 text-sm text-[#2A332D] list-decimal pl-4">
                        {diagnosis.actionPlan.map((step, i) => (
                          <li key={i}>{step}</li>
                        ))}
                      </ol>
                    </div>
                  </div>

                  {/* Save to Collection Form */}
                  <form onSubmit={handleSaveDiagnosis} className="space-y-4">
                    <h3 className="font-display text-lg font-semibold text-[#141A16]">
                      {mode === 'existing'
                        ? 'Save Health Check to Plant History'
                        : 'Save to Your Collection'}
                    </h3>

                    {mode === 'new' && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label
                            htmlFor="save-nickname"
                            className="block text-xs font-medium text-[#37423B] mb-1"
                          >
                            Nickname
                          </label>
                          <input
                            id="save-nickname"
                            type="text"
                            value={saveNickname}
                            onChange={(e) => setSaveNickname(e.target.value)}
                            className="w-full px-3 py-2 text-sm bg-[#F8F9F7] border border-[#D4DBD1] rounded-lg text-[#141A16] focus:bg-white focus:border-[#1F4E3D] focus:outline-none"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor="save-room"
                            className="block text-xs font-medium text-[#37423B] mb-1"
                          >
                            Room Placement
                          </label>
                          <select
                            id="save-room"
                            value={saveRoom}
                            onChange={(e) => setSaveRoom(e.target.value)}
                            className="w-full px-3 py-2 text-sm bg-[#F8F9F7] border border-[#D4DBD1] rounded-lg text-[#141A16] focus:bg-white focus:border-[#1F4E3D] focus:outline-none"
                          >
                            {ROOM_OPTIONS.map((r) => (
                              <option key={r} value={r}>
                                {r}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    )}

                    {saveError && (
                      <p role="alert" className="text-xs text-[#B91C1C]">
                        {saveError}
                      </p>
                    )}

                    {savedNotice ? (
                      <div
                        role="status"
                        className="flex flex-wrap items-center justify-between gap-3 bg-[#EEF3F0] border border-[#C9DBD1] rounded-lg px-4 py-3"
                      >
                        <span className="text-sm font-medium text-[#1F4E3D]">{savedNotice}</span>
                        <button
                          type="button"
                          onClick={onGoToCollection}
                          className="text-xs font-semibold text-[#141A16] underline hover:text-[#1F4E3D] cursor-pointer"
                        >
                          View Collection
                        </button>
                      </div>
                    ) : (
                      <button
                        type="submit"
                        className="px-5 py-2.5 text-sm font-medium text-white bg-[#1F4E3D] hover:bg-[#173D2F] rounded-lg transition-colors cursor-pointer"
                      >
                        {mode === 'existing' ? 'Update Plant & Log Diagnosis' : 'Add to Collection'}
                      </button>
                    )}
                  </form>
                </>
              )}
            </div>
          ) : (
            <div className="space-y-6">
              <div>
                <h2 className="font-display text-2xl font-semibold text-[#141A16]">
                  What your leaf &amp; pot scan reveals
                </h2>
                <p className="text-sm text-[#525E56] mt-1.5 leading-relaxed">
                  Upload a crisp daylight photo on the left—or click one of the sample specimens—to inspect foliage health and generate a customized schedule.
                </p>
              </div>

              <div className="divide-y divide-[#ECEFE9] border-t border-[#ECEFE9]">
                <div className="py-4">
                  <h3 className="text-sm font-semibold text-[#141A16]">
                    01. Species &amp; Botanical Identification
                  </h3>
                  <p className="text-sm text-[#525E56] mt-1">
                    Identifies common name, scientific binomial, botanical family, and pet toxicity notes from foliage shape and variegation.
                  </p>
                </div>
                <div className="py-4">
                  <h3 className="text-sm font-semibold text-[#141A16]">
                    02. Leaf &amp; Soil Health Diagnosis
                  </h3>
                  <p className="text-sm text-[#525E56] mt-1">
                    Flags chlorosis, crispy dry margins, overwatering edema, sun scorch, or pest stippling with a step-by-step recovery plan.
                  </p>
                </div>
                <div className="py-4">
                  <h3 className="text-sm font-semibold text-[#141A16]">
                    03. Light &amp; Watering Schedule
                  </h3>
                  <p className="text-sm text-[#525E56] mt-1">
                    Produces a conservative watering interval, tactile soil check cue, window orientation guidance, and humidity target ready to save into your journal.
                  </p>
                </div>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
