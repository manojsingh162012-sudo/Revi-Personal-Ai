import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Loader2,
  RefreshCw,
  RotateCcw,
  Send,
  Volume2,
  X,
} from 'lucide-react';
import { parseApiJson } from '../lib/api.ts';
import type { CameraAnalysisResult, LanguageOption, MemoryItem } from '../types/revi.ts';

interface CameraIntelligenceModalProps {
  open: boolean;
  language: LanguageOption;
  memories: MemoryItem[];
  onClose: () => void;
  onSpeakText: (text: string) => void;
  onSaveCameraConversation: (question: string, analysis: CameraAnalysisResult) => void;
}

export const CameraIntelligenceModal: React.FC<CameraIntelligenceModalProps> = ({
  open,
  language,
  memories,
  onClose,
  onSpeakText,
  onSaveCameraConversation,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [capturedUrl, setCapturedUrl] = useState<string | null>(null);
  const [question, setQuestion] = useState('');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysis, setAnalysis] = useState<CameraAnalysisResult | null>(null);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const startCamera = useCallback(
    async (mode: 'environment' | 'user') => {
      stopCamera();
      setCameraError(null);
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError('Camera access is not available in this browser.');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: mode },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => undefined);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (/denied|permission/i.test(msg)) {
          setCameraError('Camera permission was denied. Please allow camera access and try again.');
        } else {
          setCameraError('Could not open the device camera. Try switching cameras or checking permissions.');
        }
      }
    },
    [stopCamera],
  );

  useEffect(() => {
    if (open && !capturedUrl) {
      void startCamera(facingMode);
    }
    if (!open) {
      stopCamera();
      setCapturedUrl(null);
      setAnalysis(null);
      setQuestion('');
      setCameraError(null);
    }
    return () => {
      stopCamera();
    };
  }, [open, facingMode, capturedUrl, startCamera, stopCamera]);

  if (!open) return null;

  const handleCapture = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !video.videoWidth) return;

    const maxW = 1024;
    const scale = Math.min(1, maxW / video.videoWidth);
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (facingMode === 'user') {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
    stopCamera();
    setCapturedUrl(dataUrl);
    setAnalysis(null);
  };

  const handleRetake = () => {
    setCapturedUrl(null);
    setAnalysis(null);
    setQuestion('');
  };

  const handleSwitchCamera = () => {
    setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'));
  };

  const handleAnalyze = async (customPrompt?: string) => {
    if (!capturedUrl || isAnalyzing) return;
    const asked = (customPrompt ?? question).trim();
    setIsAnalyzing(true);
    setCameraError(null);

    try {
      const resp = await fetch('/api/camera/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: capturedUrl,
          mimeType: 'image/jpeg',
          question: asked,
          language,
          memories: memories.filter((m) => m.approved),
        }),
      });
      const data = await parseApiJson<CameraAnalysisResult & { error?: string }>(
        resp,
        'Could not analyze this photo.',
      );
      if (!resp.ok || !data.summary) {
        throw new Error(data.error || 'Could not analyze this photo.');
      }

      const cleanResult: CameraAnalysisResult = {
        summary: data.summary,
        personPresent: Boolean(data.personPresent),
        objects: Array.isArray(data.objects) ? data.objects : [],
        visibleText: data.visibleText || '',
        answer: data.answer || data.summary,
      };
      setAnalysis(cleanResult);
      onSaveCameraConversation(asked || 'What do you see in this photo?', cleanResult);
      onSpeakText(cleanResult.answer || cleanResult.summary);
    } catch (err) {
      setCameraError(err instanceof Error ? err.message : 'Image analysis failed. Please try again.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Revi AI Camera Intelligence"
      className="fixed inset-0 z-50 bg-[#020512]/90 backdrop-blur-md flex items-center justify-center p-3 sm:p-6"
    >
      <div className="revi-glass w-full max-w-2xl max-h-[92vh] rounded-3xl overflow-hidden flex flex-col border border-[#38BDF8]/30">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10">
          <div>
            <h2 className="font-display font-bold text-lg text-white">Camera Intelligence</h2>
            <p className="text-xs text-[#94A3B8]">
              Front &amp; rear capture · Objects, text &amp; scene Q&amp;A
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Camera"
            className="w-10 h-10 rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center text-[#CBD5E1] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Viewport & Results */}
        <div className="flex-1 overflow-y-auto revi-scroll p-4 space-y-4">
          <div className="relative rounded-2xl overflow-hidden bg-[#020617] aspect-[4/3] sm:aspect-video flex items-center justify-center border border-white/10">
            {!capturedUrl ? (
              <video
                ref={videoRef}
                playsInline
                muted
                className={`w-full h-full object-cover ${facingMode === 'user' ? 'scale-x-[-1]' : ''}`}
              />
            ) : (
              <img
                src={capturedUrl}
                alt="Captured scene for Revi AI analysis"
                className="w-full h-full object-contain bg-black"
              />
            )}

            {cameraError && (
              <div className="absolute inset-0 bg-[#030716]/90 flex flex-col items-center justify-center p-6 text-center gap-3">
                <p className="text-sm text-rose-200 max-w-sm">{cameraError}</p>
                <button
                  type="button"
                  onClick={() => void startCamera(facingMode)}
                  className="px-4 py-2 rounded-xl bg-[#168BFF] text-white text-xs font-semibold cursor-pointer"
                >
                  Retry Camera
                </button>
              </div>
            )}

            <canvas ref={canvasRef} className="hidden" />
          </div>

          {/* Camera Controls */}
          {!capturedUrl ? (
            <div className="flex items-center justify-center gap-6">
              <button
                type="button"
                onClick={handleSwitchCamera}
                className="revi-glass-button px-4 h-12 rounded-2xl flex items-center gap-2 text-xs font-medium text-white cursor-pointer"
              >
                <RefreshCw className="w-4 h-4 text-[#38BDF8]" />
                {facingMode === 'environment' ? 'Front Camera' : 'Rear Camera'}
              </button>

              <button
                type="button"
                onClick={handleCapture}
                className="revi-talk-glow px-7 h-12 rounded-2xl flex items-center gap-2 text-sm font-semibold text-white cursor-pointer"
              >
                <Camera className="w-4.5 h-4.5" />
                Capture Photo
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {/* Ask Question About Image */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleAnalyze();
                }}
                className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
              >
                <input
                  type="text"
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  placeholder="Ask anything about this photo (e.g., Read this page)..."
                  className="flex-1 rounded-2xl bg-[#030716]/80 border border-[#38BDF8]/25 px-4 py-2.5 text-sm text-white placeholder-[#94A3B8]/70 focus:outline-none focus:border-[#38BDF8]"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    disabled={isAnalyzing}
                    className="flex-1 sm:flex-none px-5 py-2.5 rounded-2xl bg-gradient-to-r from-[#168BFF] to-[#8B5CF6] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                  >
                    {isAnalyzing ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Analyzing
                      </>
                    ) : (
                      <>
                        <Send className="w-4 h-4" />
                        Analyze
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={handleRetake}
                    className="px-3.5 py-2.5 rounded-2xl bg-white/5 border border-white/15 text-xs font-medium text-[#CBD5E1] hover:text-white inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Retake
                  </button>
                </div>
              </form>

              {/* Privacy note */}
              <p className="text-[11px] text-[#94A3B8] text-center">
                Photos are analyzed privately and never stored. Revi AI never identifies people or infers sensitive traits from faces.
              </p>

              {/* Structured Analysis Output */}
              {analysis && (
                <div className="rounded-2xl bg-[#060E24]/90 border border-[#38BDF8]/25 p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="text-xs font-semibold text-[#38BDF8]">Revi AI Analysis</div>
                      <p className="text-sm text-white leading-relaxed">{analysis.answer}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onSpeakText(analysis.answer || analysis.summary)}
                      aria-label="Read analysis aloud"
                      className="w-9 h-9 rounded-xl bg-[#168BFF]/20 border border-[#38BDF8]/30 flex items-center justify-center text-[#38BDF8] shrink-0 cursor-pointer"
                    >
                      <Volume2 className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#CBD5E1] pt-1 border-t border-white/10">
                    <span>
                      Person present:{' '}
                      <strong className="text-white">{analysis.personPresent ? 'Yes' : 'No'}</strong>
                    </span>
                    {analysis.objects.length > 0 && (
                      <span>
                        Objects: <strong className="text-white">{analysis.objects.join(', ')}</strong>
                      </span>
                    )}
                  </div>

                  {analysis.visibleText && (
                    <div className="pt-2 border-t border-white/10 space-y-1">
                      <div className="text-xs font-semibold text-[#A78BFA]">Visible Text</div>
                      <p className="text-xs text-[#E2E8F0] whitespace-pre-wrap leading-relaxed">
                        {analysis.visibleText}
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
