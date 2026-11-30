import React, { useState, useEffect, useRef, useMemo } from 'react';
import { BrowserMultiFormatOneDReader, BrowserMultiFormatReader } from '@zxing/browser';
import { BarcodeFormat, DecodeHintType } from '@zxing/library';
import {
  ScanBarcode,
  X,
  Camera,
  RefreshCw,
  CheckCircle2,
  Upload,
  Building2,
  User as UserIcon,
  Keyboard,
  AlertCircle,
  ArrowLeft,
  MessageCircle,
  Copy,
  Check,
  ExternalLink,
  Flashlight,
  ZoomIn,
  Zap,
} from 'lucide-react';
import { Apartamento, Bloco, Condominio, User } from '../types';
import { NovaEntregaInput, registrarNovaEntrega } from '../services/firebase';

interface NativeDetectedBarcode {
  rawValue: string;
}

interface NativeBarcodeDetector {
  detect(source: ImageBitmapSource): Promise<NativeDetectedBarcode[]>;
}

interface NativeBarcodeDetectorConstructor {
  new (options?: { formats?: string[] }): NativeBarcodeDetector;
  getSupportedFormats?: () => Promise<string[]>;
}

interface BarcodeScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: User;
  condominio: Condominio | null;
  blocos: Bloco[];
  apartamentos: Apartamento[];
  moradores: User[];
  onDeliverySaved: () => Promise<void> | void;
}

const EMPRESAS_RAPIDAS = [
  { name: 'Mercado Livre', icon: '🟡' },
  { name: 'Shopee', icon: '🟠' },
  { name: 'Amazon', icon: '📦' },
  { name: 'Correios', icon: '📬' },
  { name: 'Magazine Luiza', icon: '💙' },
  { name: 'Shein', icon: '👗' },
  { name: 'Transportadora', icon: '🚚' },
  { name: 'Outra', icon: '🏷️' },
];

const NATIVE_TARGET_FORMATS = [
  'code_128',
  'code_39',
  'code_93',
  'ean_13',
  'ean_8',
  'itf',
  'upc_a',
  'upc_e',
  'codabar',
  'qr_code',
  'data_matrix',
  'pdf417',
];

const ZXING_1D_FORMATS = [
  BarcodeFormat.CODE_128,
  BarcodeFormat.CODE_39,
  BarcodeFormat.CODE_93,
  BarcodeFormat.EAN_13,
  BarcodeFormat.EAN_8,
  BarcodeFormat.ITF,
  BarcodeFormat.UPC_A,
  BarcodeFormat.UPC_E,
  BarcodeFormat.CODABAR,
];

const ZXING_ALL_FORMATS = [
  ...ZXING_1D_FORMATS,
  BarcodeFormat.QR_CODE,
  BarcodeFormat.DATA_MATRIX,
  BarcodeFormat.PDF_417,
];

function playScanBeep() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1046.5, ctx.currentTime);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.14);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.14);
  } catch {
    // Ignore audio context errors on restricted browsers
  }
}

interface ParsedBarcodeInfo {
  apartamentoNumero: string;
  blocoNome?: string;
  empresa: string;
  autoDetectedApto: boolean;
}

function parseBarcodeContent(
  rawCode: string,
  apartamentos: Apartamento[],
  blocos: Bloco[]
): ParsedBarcodeInfo {
  const code = rawCode.trim();
  let detectedApto = '';
  let detectedBloco: string | undefined;
  let detectedEmpresa = '';
  let autoDetectedApto = false;

  // 1. Tentar interpretar se for JSON (ex: QR Code estruturado)
  if (code.startsWith('{') && code.endsWith('}')) {
    try {
      const parsed = JSON.parse(code) as Record<string, unknown>;
      const rawApto = parsed.apto ?? parsed.apartamento ?? parsed.numero ?? parsed.unidade;
      if (rawApto !== undefined && rawApto !== null) {
        detectedApto = String(rawApto).trim();
        autoDetectedApto = true;
      }
      if (parsed.bloco) detectedBloco = String(parsed.bloco).trim();
      if (parsed.empresa || parsed.transportadora) {
        detectedEmpresa = String(parsed.empresa || parsed.transportadora).trim();
      }
    } catch {
      // Segue para análise textual
    }
  }

  // 2. Detectar padrão explícito de apartamento no código/texto (ex: APTO:102, AP-201, UNIDADE 103)
  if (!detectedApto) {
    const explicitMatch = code.match(/(?:apartamento|apto?|unidade|unid)\s*[:#\-_]?\s*([0-9]{1,4}[a-zA-Z]?)/i);
    if (explicitMatch?.[1]) {
      detectedApto = explicitMatch[1].toUpperCase();
      autoDetectedApto = true;
    }
  }

  // 3. Detectar bloco explícito se houver
  if (!detectedBloco && blocos.length > 0) {
    for (const b of blocos) {
      const escaped = b.nome.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (new RegExp(escaped, 'i').test(code)) {
        detectedBloco = b.nome;
        break;
      }
    }
  }

  // 4. Se o próprio código (ou trecho separado por delimitadores) corresponder exatamente a um apartamento cadastrado
  if (!detectedApto) {
    const exactMatch = apartamentos.find(
      (a) => a.numero.toLowerCase() === code.toLowerCase()
    );
    if (exactMatch) {
      detectedApto = exactMatch.numero;
      detectedBloco = detectedBloco || exactMatch.blocoNome;
      autoDetectedApto = true;
    } else {
      const tokens = code.split(/[\s\-_|/;:,]+/).filter(Boolean);
      for (const token of tokens) {
        const matched = apartamentos.find(
          (a) => a.numero.toLowerCase() === token.toLowerCase()
        );
        if (matched) {
          detectedApto = matched.numero;
          detectedBloco = detectedBloco || matched.blocoNome;
          autoDetectedApto = true;
          break;
        }
      }
    }
  }

  // 5. Identificar transportadora automaticamente pelo padrão do código de rastreio
  if (!detectedEmpresa) {
    if (/^[A-Z]{2}\d{9}[A-Z]{2}$/i.test(code)) {
      detectedEmpresa = 'Correios';
    } else if (/^(BR\d+|SPX|SHP)/i.test(code)) {
      detectedEmpresa = 'Shopee';
    } else if (/^(MEL|MLB|4\d{10}$)/i.test(code)) {
      detectedEmpresa = 'Mercado Livre';
    } else if (/^(TBA|AMZ)/i.test(code)) {
      detectedEmpresa = 'Amazon';
    } else if (/^(MAG|MGL)/i.test(code)) {
      detectedEmpresa = 'Magazine Luiza';
    } else {
      detectedEmpresa = 'Transportadora';
    }
  }

  return {
    apartamentoNumero: detectedApto,
    blocoNome: detectedBloco,
    empresa: detectedEmpresa,
    autoDetectedApto,
  };
}

function formatWhatsAppNumber(phone?: string): string {
  if (!phone) return '';
  const digits = phone.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10 || digits.length === 11) {
    return `55${digits}`;
  }
  return digits;
}

function buildWhatsAppMessage(
  moradorNome: string,
  apartamentoNumero: string,
  empresa: string,
  blocoNome?: string
): string {
  const localStr = blocoNome
    ? `Apartamento ${apartamentoNumero} (${blocoNome})`
    : `Apartamento ${apartamentoNumero}`;
  return `Olá, ${moradorNome}! Chegou uma entrega para você (${localStr}) da empresa *${empresa}*. Favor retirar na portaria o mais breve possível.`;
}

function buildWhatsAppUrl(phoneDigits: string, message: string): string {
  return `https://wa.me/${phoneDigits}?text=${encodeURIComponent(message)}`;
}

function triggerWhatsAppLink(url: string): void {
  try {
    const link = document.createElement('a');
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  } catch {
    // Fallback disponível na tela de sucesso
  }
}

export const BarcodeScannerModal: React.FC<BarcodeScannerModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  condominio,
  blocos,
  apartamentos,
  moradores,
  onDeliverySaved,
}) => {
  const [step, setStep] = useState<'SCAN' | 'CONFIRM' | 'SUCCESS'>('SCAN');
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isStartingCamera, setIsStartingCamera] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [zoomRange, setZoomRange] = useState<{ min: number; max: number } | null>(null);
  const [zoomLevel, setZoomLevel] = useState(1);
  const [scanSuccessFlash, setScanSuccessFlash] = useState(false);
  const [focusPulse, setFocusPulse] = useState(false);

  // Dados do código lido e envio
  const [manualCodeInput, setManualCodeInput] = useState('');
  const [scannedCode, setScannedCode] = useState('');
  const [autoDetectedApto, setAutoDetectedApto] = useState(false);
  const [selectedBlocoId, setSelectedBlocoId] = useState<string>('');
  const [apartamentoNumeroInput, setApartamentoNumeroInput] = useState('');
  const [empresaEntrega, setEmpresaEntrega] = useState('Transportadora');
  const [customEmpresa, setCustomEmpresa] = useState('');
  const [observacao, setObservacao] = useState('');
  const [autoSendWhatsApp, setAutoSendWhatsApp] = useState(true);
  const [whatsappCopied, setWhatsappCopied] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [savedSummary, setSavedSummary] = useState<{
    apartamentoNumero: string;
    moradorNome: string;
    empresa: string;
    codigoBarras: string;
    whatsappUrl?: string;
    whatsappPhone?: string;
    whatsappMessage?: string;
  } | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const videoTrackRef = useRef<MediaStreamTrack | null>(null);
  const roiCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const scanLoopTimerRef = useRef<number | null>(null);
  const isScanningActiveRef = useRef(false);
  const cameraSessionRef = useRef(0);
  const torchOnRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const hasDetectedRef = useRef(false);
  const isAutoSavingRef = useRef(false);
  const manualTypingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Instâncias reutilizáveis dos leitores ZXing para zero latência entre quadros
  const zxingReadersRef = useRef<{
    oneD: BrowserMultiFormatOneDReader;
    multi: BrowserMultiFormatReader;
  } | null>(null);

  const getZxingReaders = () => {
    if (!zxingReadersRef.current) {
      const hints1D = new Map<DecodeHintType, unknown>();
      hints1D.set(DecodeHintType.POSSIBLE_FORMATS, ZXING_1D_FORMATS);
      hints1D.set(DecodeHintType.TRY_HARDER, true);

      const hintsMulti = new Map<DecodeHintType, unknown>();
      hintsMulti.set(DecodeHintType.POSSIBLE_FORMATS, ZXING_ALL_FORMATS);
      hintsMulti.set(DecodeHintType.TRY_HARDER, true);

      zxingReadersRef.current = {
        oneD: new BrowserMultiFormatOneDReader(hints1D),
        multi: new BrowserMultiFormatReader(hintsMulti),
      };
    }
    return zxingReadersRef.current;
  };

  const clearTypingTimer = () => {
    if (manualTypingTimerRef.current) {
      clearTimeout(manualTypingTimerRef.current);
      manualTypingTimerRef.current = null;
    }
  };

  // Parar câmera e loop de leitura com segurança
  const stopCamera = async () => {
    cameraSessionRef.current += 1;
    isScanningActiveRef.current = false;
    if (scanLoopTimerRef.current !== null) {
      window.clearTimeout(scanLoopTimerRef.current);
      scanLoopTimerRef.current = null;
    }

    const track = videoTrackRef.current;
    if (track) {
      try {
        if (torchOnRef.current) {
          await track.applyConstraints({
            advanced: [{ torch: false } as MediaTrackConstraintSet],
          });
        }
      } catch {
        // Ignore torch reset errors
      }
      videoTrackRef.current = null;
    }

    const stream = streamRef.current;
    if (stream) {
      stream.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // Ignore track stop errors
        }
      });
      streamRef.current = null;
    }

    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }

    torchOnRef.current = false;
    setTorchOn(false);
    setTorchSupported(false);
    setZoomRange(null);
    setZoomLevel(1);
  };

  // Alternar lanterna em ambientes com pouca luz
  const toggleTorch = async () => {
    const track = videoTrackRef.current;
    if (!track || !torchSupported) return;
    const nextTorch = !torchOnRef.current;
    try {
      await track.applyConstraints({
        advanced: [{ torch: nextTorch } as MediaTrackConstraintSet],
      });
      torchOnRef.current = nextTorch;
      setTorchOn(nextTorch);
    } catch {
      // Alguns aparelhos bloqueiam lanterna durante foco
    }
  };

  // Alternar zoom (1x -> 1.5x -> 2x) para códigos pequenos ou distantes
  const cycleZoom = async () => {
    const track = videoTrackRef.current;
    if (!track || !zoomRange) return;
    const candidates = [1, 1.5, 2].filter((z) => z >= zoomRange.min && z <= zoomRange.max);
    if (candidates.length <= 1) return;
    const currentIdx = candidates.findIndex((z) => Math.abs(z - zoomLevel) < 0.15);
    const nextZoom = candidates[(currentIdx + 1) % candidates.length];
    try {
      await track.applyConstraints({
        advanced: [{ zoom: nextZoom } as MediaTrackConstraintSet],
      });
      setZoomLevel(nextZoom);
    } catch {
      // Ignora caso o driver não aceite mudança dinâmica de zoom
    }
  };

  // Toque na câmera para refocar rapidamente
  const handleTapFocus = async () => {
    const track = videoTrackRef.current;
    setFocusPulse(true);
    window.setTimeout(() => setFocusPulse(false), 550);
    if (!track) return;
    try {
      const caps = (track.getCapabilities?.() || {}) as MediaTrackCapabilities & {
        focusMode?: string[];
      };
      if (caps.focusMode?.includes('continuous')) {
        await track.applyConstraints({
          advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet],
        });
      }
    } catch {
      // Silencioso caso não suporte focusMode programático
    }
  };

  // Processar código lido (câmera, imagem ou leitor USB/manual)
  const handleCodeDetected = async (rawCode: string) => {
    const clean = rawCode.trim();
    if (!clean || hasDetectedRef.current) return;
    hasDetectedRef.current = true;
    isScanningActiveRef.current = false;

    setScanSuccessFlash(true);
    playScanBeep();
    if (navigator.vibrate) {
      try {
        navigator.vibrate(90);
      } catch {
        // Ignore vibrate failures
      }
    }

    await new Promise((resolve) => window.setTimeout(resolve, 140));
    await stopCamera();
    setScanSuccessFlash(false);

    const parsed = parseBarcodeContent(clean, apartamentos, blocos);
    setScannedCode(clean);
    setAutoDetectedApto(parsed.autoDetectedApto);
    setApartamentoNumeroInput(parsed.apartamentoNumero);

    let resolvedBlocoId = selectedBlocoId;
    let matchedAptoObj: Apartamento | null = null;

    if (parsed.blocoNome) {
      const matchedBloco = blocos.find(
        (b) => b.nome.toLowerCase() === parsed.blocoNome?.toLowerCase()
      );
      if (matchedBloco) {
        resolvedBlocoId = matchedBloco.id;
        setSelectedBlocoId(matchedBloco.id);
      }
    } else if (parsed.apartamentoNumero) {
      const matchedAptoAnyBloco = apartamentos.find(
        (a) => a.numero.toLowerCase() === parsed.apartamentoNumero.toLowerCase()
      );
      if (matchedAptoAnyBloco) {
        matchedAptoObj = matchedAptoAnyBloco;
        if (matchedAptoAnyBloco.blocoId) {
          resolvedBlocoId = matchedAptoAnyBloco.blocoId;
          setSelectedBlocoId(matchedAptoAnyBloco.blocoId);
        }
      } else if (blocos.length > 0 && !selectedBlocoId) {
        resolvedBlocoId = blocos[0].id;
        setSelectedBlocoId(blocos[0].id);
      }
    } else if (blocos.length > 0 && !selectedBlocoId) {
      resolvedBlocoId = blocos[0].id;
      setSelectedBlocoId(blocos[0].id);
    }

    if (parsed.apartamentoNumero && !matchedAptoObj) {
      matchedAptoObj =
        apartamentos.find(
          (a) =>
            a.numero.toLowerCase() === parsed.apartamentoNumero.toLowerCase() &&
            (!resolvedBlocoId || a.blocoId === resolvedBlocoId)
        ) ||
        apartamentos.find((a) => a.numero.toLowerCase() === parsed.apartamentoNumero.toLowerCase()) ||
        null;
    }

    const matchedPreset = EMPRESAS_RAPIDAS.find(
      (e) => e.name.toLowerCase() === parsed.empresa.toLowerCase()
    );
    const resolvedEmpresa = matchedPreset ? matchedPreset.name : parsed.empresa;
    if (matchedPreset) {
      setEmpresaEntrega(matchedPreset.name);
      setCustomEmpresa('');
    } else {
      setEmpresaEntrega('Outra');
      setCustomEmpresa(parsed.empresa);
    }

    setObservacao('');
    setSaveError('');

    if (parsed.autoDetectedApto && parsed.apartamentoNumero) {
      await performAutoSave(parsed.apartamentoNumero, {
        matchedApto: matchedAptoObj,
        empresaOverride: resolvedEmpresa,
        blocoIdOverride: resolvedBlocoId,
        codeOverride: clean,
      });
    } else {
      setStep('CONFIRM');
    }
  };

  // Criar instância nativa do BarcodeDetector se suportada pelo navegador/Android
  const createNativeBarcodeDetector = async (): Promise<NativeBarcodeDetector | null> => {
    try {
      const DetectorCtor = (
        window as unknown as { BarcodeDetector?: NativeBarcodeDetectorConstructor }
      ).BarcodeDetector;
      if (!DetectorCtor) return null;

      if (typeof DetectorCtor.getSupportedFormats === 'function') {
        const available = await DetectorCtor.getSupportedFormats();
        const filtered = NATIVE_TARGET_FORMATS.filter((f) => available.includes(f));
        if (filtered.length === 0) return null;
        return new DetectorCtor({ formats: filtered });
      }
      return new DetectorCtor({ formats: NATIVE_TARGET_FORMATS });
    } catch {
      return null;
    }
  };

  // Iniciar câmera HD + motor híbrido ultra-rápido (BarcodeDetector nativo + ZXing ROI)
  const startCamera = async () => {
    await stopCamera();
    const sessionId = ++cameraSessionRef.current;
    setIsStartingCamera(true);
    setCameraError(null);
    setScanSuccessFlash(false);
    hasDetectedRef.current = false;

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('getUserMedia não disponível');
      }

      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: facingMode },
            width: { ideal: 1920, min: 1280 },
            height: { ideal: 1080, min: 720 },
          },
          audio: false,
        });
      } catch {
        // Fallback para câmeras com menor resolução máxima
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: facingMode } },
          audio: false,
        });
      }

      if (sessionId !== cameraSessionRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      const videoEl = videoRef.current;
      if (!videoEl) {
        stream.getTracks().forEach((t) => t.stop());
        setIsStartingCamera(false);
        return;
      }

      streamRef.current = stream;
      videoEl.srcObject = stream;
      await videoEl.play();

      if (sessionId !== cameraSessionRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      const track = stream.getVideoTracks()[0] || null;
      videoTrackRef.current = track;

      if (track) {
        const caps = (track.getCapabilities?.() || {}) as MediaTrackCapabilities & {
          torch?: boolean;
          zoom?: { min: number; max: number; step?: number };
          focusMode?: string[];
        };

        setTorchSupported(Boolean(caps.torch));

        if (caps.zoom && caps.zoom.max > caps.zoom.min) {
          setZoomRange({ min: caps.zoom.min, max: caps.zoom.max });
          // Aplicar leve zoom 1.2x se disponível no traseiro ajuda etiquetas pequenas sem perder campo
          if (facingMode === 'environment' && caps.zoom.max >= 1.2 && caps.zoom.min <= 1) {
            try {
              await track.applyConstraints({
                advanced: [{ zoom: 1.2 } as MediaTrackConstraintSet],
              });
              setZoomLevel(1.2);
            } catch {
              setZoomLevel(1);
            }
          }
        }

        if (caps.focusMode?.includes('continuous')) {
          try {
            await track.applyConstraints({
              advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet],
            });
          } catch {
            // Silencioso
          }
        }
      }

      const nativeDetector = await createNativeBarcodeDetector();
      const { oneD, multi } = getZxingReaders();
      if (!roiCanvasRef.current) {
        roiCanvasRef.current = document.createElement('canvas');
      }

      isScanningActiveRef.current = true;
      setIsStartingCamera(false);

      let frameCounter = 0;

      const scanTick = async () => {
        if (!isScanningActiveRef.current || hasDetectedRef.current) return;
        const vid = videoRef.current;

        if (vid && vid.readyState >= 2 && vid.videoWidth > 0 && vid.videoHeight > 0) {
          frameCounter += 1;

          // 1) Motor principal acelerado por hardware (Android Chrome / WebView / Edge)
          if (nativeDetector) {
            try {
              const results = await nativeDetector.detect(vid);
              if (results && results.length > 0 && results[0].rawValue) {
                await handleCodeDetected(results[0].rawValue);
                return;
              }
            } catch {
              // Continua tentando no próximo quadro
            }
          } else {
            // 2) Fallback ultra-rápido por recorte exato na linha vermelha (iOS Safari / Firefox)
            const canvas = roiCanvasRef.current!;
            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            if (ctx) {
              const vw = vid.videoWidth;
              const vh = vid.videoHeight;

              // 3 de cada 4 quadros leem exclusivamente a faixa da linha vermelha (1D super veloz)
              const scan2D = frameCounter % 4 === 0;

              if (!scan2D) {
                const cropW = Math.round(vw * 0.88);
                const cropH = Math.round(vh * 0.34);
                const sx = Math.round((vw - cropW) / 2);
                const sy = Math.round((vh - cropH) / 2);
                const targetW = Math.min(cropW, 960);
                const targetH = Math.max(120, Math.round((cropH * targetW) / cropW));

                if (canvas.width !== targetW || canvas.height !== targetH) {
                  canvas.width = targetW;
                  canvas.height = targetH;
                }
                ctx.drawImage(vid, sx, sy, cropW, cropH, 0, 0, targetW, targetH);

                try {
                  const res = oneD.decodeFromCanvas(canvas);
                  const txt = res?.getText();
                  if (txt) {
                    await handleCodeDetected(txt);
                    return;
                  }
                } catch {
                  // Quadro sem código 1D
                }
              } else {
                const side = Math.round(Math.min(vw, vh) * 0.72);
                const sx = Math.round((vw - side) / 2);
                const sy = Math.round((vh - side) / 2);
                const targetSide = Math.min(side, 640);

                if (canvas.width !== targetSide || canvas.height !== targetSide) {
                  canvas.width = targetSide;
                  canvas.height = targetSide;
                }
                ctx.drawImage(vid, sx, sy, side, side, 0, 0, targetSide, targetSide);

                try {
                  const res = multi.decodeFromCanvas(canvas);
                  const txt = res?.getText();
                  if (txt) {
                    await handleCodeDetected(txt);
                    return;
                  }
                } catch {
                  // Quadro sem QR / 2D
                }
              }
            }
          }
        }

        if (isScanningActiveRef.current && !hasDetectedRef.current) {
          scanLoopTimerRef.current = window.setTimeout(scanTick, nativeDetector ? 35 : 50);
        }
      };

      scanLoopTimerRef.current = window.setTimeout(scanTick, 40);
    } catch (err) {
      console.warn('Câmera indisponível para leitor de código de barras:', err);
      setCameraError(
        'Câmera não disponível ou sem permissão. Libere o acesso à câmera ou use o leitor USB / envio de foto abaixo.'
      );
      await stopCamera();
      setIsStartingCamera(false);
    }
  };

  // Controlar ciclo de vida ao abrir/fechar modal ou voltar para SCAN
  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      return;
    }

    if (step === 'SCAN') {
      const timer = setTimeout(() => {
        startCamera();
      }, 100);
      return () => {
        clearTimeout(timer);
        stopCamera();
      };
    }

    return () => {
      stopCamera();
    };
  }, [isOpen, step, facingMode]);

  // Resetar estado ao abrir modal
  useEffect(() => {
    if (isOpen) {
      clearTypingTimer();
      hasDetectedRef.current = false;
      isAutoSavingRef.current = false;
      setScanSuccessFlash(false);
      setStep('SCAN');
      setManualCodeInput('');
      setScannedCode('');
      setApartamentoNumeroInput('');
      setAutoDetectedApto(false);
      setSaveError('');
      setSavedSummary(null);
      if (blocos.length > 0) {
        setSelectedBlocoId(blocos[0].id);
      }
    } else {
      clearTypingTimer();
    }
    return () => clearTypingTimer();
  }, [isOpen]);

  // Apartamentos filtrados pelo bloco selecionado
  const apartamentosFiltrados = useMemo(() => {
    if (!condominio?.possuiBlocos || !selectedBlocoId) return apartamentos;
    return apartamentos.filter((a) => a.blocoId === selectedBlocoId);
  }, [apartamentos, selectedBlocoId, condominio]);

  // Apartamento correspondente ao número digitado/selecionado
  const apartamentoCorrespondente = useMemo(() => {
    const num = apartamentoNumeroInput.trim().toLowerCase();
    if (!num) return null;
    return (
      apartamentosFiltrados.find((a) => a.numero.toLowerCase() === num) ||
      apartamentos.find((a) => a.numero.toLowerCase() === num) ||
      null
    );
  }, [apartamentoNumeroInput, apartamentosFiltrados, apartamentos]);

  // Moradores do apartamento correspondente
  const moradoresDoApto = useMemo(() => {
    if (!apartamentoCorrespondente) return [];
    return moradores.filter((m) => m.apartamentoId === apartamentoCorrespondente.id);
  }, [apartamentoCorrespondente, moradores]);

  const moradorPrincipal = useMemo(() => {
    if (moradoresDoApto.length === 0) return null;
    return moradoresDoApto.find((m) => m.isPrincipal) || moradoresDoApto[0];
  }, [moradoresDoApto]);

  // Leitura por arquivo/imagem (nativo + ZXing fallback)
  const handleScanImageFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCameraError(null);

    const objectUrl = URL.createObjectURL(file);
    try {
      await stopCamera();

      const nativeDetector = await createNativeBarcodeDetector();
      if (nativeDetector && typeof createImageBitmap === 'function') {
        const bitmap = await createImageBitmap(file);
        try {
          const detected = await nativeDetector.detect(bitmap);
          if (detected && detected.length > 0 && detected[0].rawValue) {
            await handleCodeDetected(detected[0].rawValue);
            return;
          }
        } finally {
          bitmap.close();
        }
      }

      const { multi } = getZxingReaders();
      const result = await multi.decodeFromImageUrl(objectUrl);
      const txt = result?.getText();
      if (txt) {
        await handleCodeDetected(txt);
        return;
      }

      throw new Error('Código não identificado na imagem');
    } catch (err) {
      console.warn('Não foi possível ler código de barras na imagem:', err);
      setCameraError(
        'Não foi possível identificar um código de barras nítido nesta foto. Tente aproximar mais da linha vermelha.'
      );
      startCamera();
    } finally {
      URL.revokeObjectURL(objectUrl);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  // Submissão manual / leitor USB
  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualCodeInput.trim()) return;
    handleCodeDetected(manualCodeInput);
  };

  // Salvamento automático no banco de dados assim que o apartamento for selecionado/digitado
  const performAutoSave = async (
    aptoNumRaw: string,
    opts?: {
      matchedApto?: Apartamento | null;
      empresaOverride?: string;
      blocoIdOverride?: string;
      codeOverride?: string;
    }
  ) => {
    const aptoNumFinal = aptoNumRaw.trim();
    if (!aptoNumFinal || isAutoSavingRef.current) return;

    clearTypingTimer();
    isAutoSavingRef.current = true;

    const activeBlocoId = opts?.blocoIdOverride ?? selectedBlocoId;
    const activeCode = opts?.codeOverride ?? scannedCode;
    const empresaFinal =
      opts?.empresaOverride ??
      (empresaEntrega === 'Outra'
        ? customEmpresa.trim() || 'Transportadora'
        : empresaEntrega);

    const aptoResolved =
      opts?.matchedApto !== undefined
        ? opts.matchedApto
        : apartamentos.find(
            (a) =>
              a.numero.toLowerCase() === aptoNumFinal.toLowerCase() &&
              (!condominio?.possuiBlocos || !activeBlocoId || a.blocoId === activeBlocoId)
          ) ||
          apartamentos.find((a) => a.numero.toLowerCase() === aptoNumFinal.toLowerCase()) ||
          null;

    const moradoresResolved = aptoResolved
      ? moradores.filter((m) => m.apartamentoId === aptoResolved.id)
      : [];
    const principalResolved =
      moradoresResolved.find((m) => m.isPrincipal) || moradoresResolved[0] || null;

    setIsSaving(true);
    setSaveError('');

    try {
      const selectedBlocoObj = blocos.find((b) => b.id === activeBlocoId);
      const blocoIdFinal = aptoResolved?.blocoId || selectedBlocoObj?.id;
      const blocoNomeFinal = aptoResolved?.blocoNome || selectedBlocoObj?.nome;
      const moradorNomeFinal = principalResolved
        ? principalResolved.nome
        : `Morador do Apto ${aptoNumFinal}`;

      const payload: NovaEntregaInput = {
        apartamentoId: aptoResolved?.id || `apto_barcode_${aptoNumFinal}`,
        apartamentoNumero: aptoNumFinal,
        blocoId: blocoIdFinal,
        blocoNome: blocoNomeFinal,
        moradorPrincipalNome: moradorNomeFinal,
        moradorIds: moradoresResolved.map((m) => m.id),
        moradorNomes: moradoresResolved.map((m) => m.nome),
        tipoEntrega: empresaFinal,
        empresaEntrega: empresaFinal,
        fotoUrl:
          'https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?w=800&auto=format&fit=crop&q=80',
        observacao: observacao.trim()
          ? `${observacao.trim()} • Cód: ${activeCode}`
          : `Leitura código de barras: ${activeCode}`,
        codigoBarras: activeCode,
        registradoPor: currentUser,
      };

      const phoneDigits = formatWhatsAppNumber(principalResolved?.telefone);
      const whatsappMsg = buildWhatsAppMessage(
        moradorNomeFinal,
        aptoNumFinal,
        empresaFinal,
        blocoNomeFinal
      );
      const whatsappUrl = phoneDigits ? buildWhatsAppUrl(phoneDigits, whatsappMsg) : undefined;

      if (autoSendWhatsApp && whatsappUrl) {
        triggerWhatsAppLink(whatsappUrl);
      }

      await registrarNovaEntrega(payload);
      await onDeliverySaved();

      setWhatsappCopied(false);
      setSavedSummary({
        apartamentoNumero: aptoNumFinal,
        moradorNome: moradorNomeFinal,
        empresa: empresaFinal,
        codigoBarras: activeCode,
        whatsappUrl,
        whatsappPhone: principalResolved?.telefone,
        whatsappMessage: whatsappMsg,
      });
      setStep('SUCCESS');
    } catch (err) {
      console.error('Erro ao enviar leitura para o banco de dados:', err);
      setSaveError('Erro ao salvar no banco de dados. Verifique e tente novamente.');
    } finally {
      setIsSaving(false);
      isAutoSavingRef.current = false;
    }
  };

  // Submissão direta via tecla Enter no campo de apartamento
  const handleSendToDatabase = async (e: React.FormEvent) => {
    e.preventDefault();
    const aptoNumFinal = apartamentoNumeroInput.trim();
    if (!aptoNumFinal) {
      setSaveError('Informe ou toque no número do apartamento para salvar.');
      return;
    }
    await performAutoSave(aptoNumFinal);
  };

  // Ler próximo código em sequência
  const handleScanNext = () => {
    clearTypingTimer();
    hasDetectedRef.current = false;
    isAutoSavingRef.current = false;
    setManualCodeInput('');
    setScannedCode('');
    setApartamentoNumeroInput('');
    setAutoDetectedApto(false);
    setObservacao('');
    setSaveError('');
    setSavedSummary(null);
    setStep('SCAN');
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl max-h-[94vh] flex flex-col shadow-2xl overflow-hidden animate-in slide-in-from-bottom sm:zoom-in-95 duration-200">
        {/* Header */}
        <div className="bg-neutral-900 text-white p-4 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            {step === 'CONFIRM' && (
              <button
                type="button"
                onClick={handleScanNext}
                className="p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-neutral-800"
                title="Ler outro código"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
            )}
            <div className="w-9 h-9 rounded-xl bg-emerald-600 flex items-center justify-center shrink-0">
              <ScanBarcode className="w-5 h-5 text-white" />
            </div>
            <div>
              <h3 className="font-bold text-base leading-tight">Leitor de Código de Barras</h3>
              <p className="text-xs text-neutral-400">
                {step === 'SCAN'
                  ? 'Aponte a câmera ou passe o leitor USB'
                  : step === 'CONFIRM'
                  ? 'Toque ou digite o apartamento para salvar automaticamente'
                  : 'Registro salvo com sucesso!'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            className="p-1.5 text-neutral-400 hover:text-white rounded-lg"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Corpo com Scroll */}
        <div className="p-4 overflow-y-auto flex-1 space-y-3.5">
          {/* ========================================================== */}
          {/* ETAPA 1: LEITURA DO CÓDIGO DE BARRAS COM LASER VERMELHO */}
          {/* ========================================================== */}
          {step === 'SCAN' && (
            <div className="space-y-3.5">
              {/* Visor da Câmera em Alta Definição */}
              <div
                onClick={!cameraError && !isStartingCamera ? handleTapFocus : undefined}
                className="relative rounded-2xl overflow-hidden bg-neutral-950 border border-neutral-800 h-[280px] sm:h-[310px] flex flex-col items-center justify-center select-none cursor-pointer"
              >
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  autoPlay
                  className={`w-full h-full object-cover ${cameraError ? 'hidden' : 'block'}`}
                />

                {/* Overlay com janela de leitura e linha laser vermelha */}
                {!cameraError && !isStartingCamera && (
                  <div className="absolute inset-0 pointer-events-none flex flex-col items-center justify-center">
                    {/* Moldura escurecida ao redor da área de leitura */}
                    <div
                      className={`relative w-[88%] h-[42%] rounded-xl transition-all duration-150 shadow-[0_0_0_9999px_rgba(0,0,0,0.48)] ${
                        scanSuccessFlash
                          ? 'ring-2 ring-emerald-400 bg-emerald-400/15'
                          : 'ring-1 ring-white/25'
                      }`}
                    >
                      {/* Cantos da mira */}
                      <span
                        className={`absolute -top-0.5 -left-0.5 w-6 h-6 border-t-[3px] border-l-[3px] rounded-tl-xl transition-colors ${
                          scanSuccessFlash ? 'border-emerald-400' : 'border-red-500'
                        }`}
                      />
                      <span
                        className={`absolute -top-0.5 -right-0.5 w-6 h-6 border-t-[3px] border-r-[3px] rounded-tr-xl transition-colors ${
                          scanSuccessFlash ? 'border-emerald-400' : 'border-red-500'
                        }`}
                      />
                      <span
                        className={`absolute -bottom-0.5 -left-0.5 w-6 h-6 border-b-[3px] border-l-[3px] rounded-bl-xl transition-colors ${
                          scanSuccessFlash ? 'border-emerald-400' : 'border-red-500'
                        }`}
                      />
                      <span
                        className={`absolute -bottom-0.5 -right-0.5 w-6 h-6 border-b-[3px] border-r-[3px] rounded-br-xl transition-colors ${
                          scanSuccessFlash ? 'border-emerald-400' : 'border-red-500'
                        }`}
                      />

                      {/* Guia central fixa suave + Linha Laser Vermelha móvel */}
                      <div className="absolute inset-0 flex items-center justify-center overflow-hidden rounded-xl px-2">
                        <div
                          className={`w-full h-[1px] ${
                            scanSuccessFlash ? 'bg-emerald-300/60' : 'bg-red-500/35'
                          }`}
                        />
                        <div
                          className={`absolute left-2 right-2 h-[2.5px] rounded-full transition-colors ${
                            scanSuccessFlash
                              ? 'bg-emerald-400 shadow-[0_0_14px_3px_rgba(52,211,153,0.95)]'
                              : 'bg-red-500 shadow-[0_0_12px_2px_rgba(239,68,68,0.95)] animate-scanner-laser'
                          }`}
                        />
                      </div>
                    </div>

                    {/* Pulso visual ao tocar para focar */}
                    {focusPulse && (
                      <div className="absolute w-14 h-14 rounded-full border-2 border-amber-400/90 animate-ping" />
                    )}

                    {/* Dica de alinhamento na parte inferior do visor */}
                    <div className="absolute bottom-2.5 left-1/2 -translate-x-1/2 bg-black/75 backdrop-blur-xs text-white text-[11px] font-semibold px-3 py-1 rounded-full border border-white/15 flex items-center gap-1.5 whitespace-nowrap">
                      <Zap className="w-3 h-3 text-red-400" />
                      Alinhe o código na linha vermelha
                    </div>
                  </div>
                )}

                {/* Controles rápidos sobre a câmera (Lanterna, Zoom, Alternar câmera) */}
                {!cameraError && !isStartingCamera && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="absolute top-3 right-3 z-10 flex items-center gap-1.5"
                  >
                    {torchSupported && (
                      <button
                        type="button"
                        onClick={toggleTorch}
                        className={`p-2 rounded-full backdrop-blur-xs border transition-colors ${
                          torchOn
                            ? 'bg-amber-400 text-neutral-950 border-amber-300'
                            : 'bg-black/70 text-white border-white/15 hover:bg-black/90'
                        }`}
                        title="Ligar / Desligar Lanterna"
                      >
                        <Flashlight className="w-4 h-4" />
                      </button>
                    )}

                    {zoomRange && (
                      <button
                        type="button"
                        onClick={cycleZoom}
                        className="px-2.5 py-1.5 rounded-full bg-black/70 text-white hover:bg-black/90 backdrop-blur-xs border border-white/15 text-xs font-bold flex items-center gap-1"
                        title="Alternar Zoom"
                      >
                        <ZoomIn className="w-3.5 h-3.5" />
                        {zoomLevel.toFixed(1).replace('.0', '')}x
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() =>
                        setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'))
                      }
                      className="bg-black/70 text-white p-2 rounded-full hover:bg-black/90 backdrop-blur-xs border border-white/15"
                      title="Alternar câmera"
                    >
                      <RefreshCw className="w-4 h-4" />
                    </button>
                  </div>
                )}

                {isStartingCamera && !cameraError && (
                  <div className="absolute inset-0 bg-neutral-950/90 flex flex-col items-center justify-center text-white gap-2 p-4">
                    <div className="w-7 h-7 border-2 border-red-500 border-t-transparent rounded-full animate-spin" />
                    <span className="text-xs text-neutral-300 font-medium">
                      Ativando câmera em alta velocidade...
                    </span>
                  </div>
                )}

                {cameraError && (
                  <div className="p-5 text-center space-y-3">
                    <div className="w-11 h-11 rounded-full bg-amber-500/20 text-amber-400 mx-auto flex items-center justify-center">
                      <AlertCircle className="w-6 h-6" />
                    </div>
                    <p className="text-xs text-neutral-300 max-w-xs mx-auto leading-relaxed">
                      {cameraError}
                    </p>
                    <button
                      type="button"
                      onClick={startCamera}
                      className="px-4 py-2 bg-neutral-800 hover:bg-neutral-700 text-white rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 border border-neutral-700"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      Tentar Câmera Novamente
                    </button>
                  </div>
                )}
              </div>

              {/* Botão alternativo: Ler a partir de imagem/foto */}
              <div className="flex items-center justify-between gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handleScanImageFile}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full py-2.5 px-4 bg-neutral-100 hover:bg-neutral-200 text-neutral-800 rounded-xl text-xs font-bold flex items-center justify-center gap-2 border border-neutral-200 transition-colors"
                >
                  <Upload className="w-4 h-4 text-emerald-600" />
                  Ler Código de uma Foto / Galeria
                </button>
              </div>

              {/* Entrada direta para leitor USB / Bluetooth ou digitação (sem autoFocus para não abrir teclado sobre a câmera) */}
              <form
                onSubmit={handleManualSubmit}
                className="bg-neutral-50 border border-neutral-200 rounded-2xl p-3 space-y-2"
              >
                <label className="text-xs font-bold text-neutral-700 uppercase flex items-center gap-1.5">
                  <Keyboard className="w-4 h-4 text-emerald-600" />
                  Leitor USB / Pistola ou Digitação
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={manualCodeInput}
                    onChange={(e) => setManualCodeInput(e.target.value)}
                    placeholder="Bipe ou digite o código (ex: APTO-102 ou rastreio)"
                    className="flex-1 px-3 py-2 bg-white border border-neutral-300 rounded-xl text-sm font-mono focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600 focus:outline-hidden"
                  />
                  <button
                    type="submit"
                    disabled={!manualCodeInput.trim()}
                    className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold shrink-0"
                  >
                    Ler
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* ========================================================== */}
          {/* ETAPA 2: CONFIRMAR DADOS (PRINCIPALMENTE APARTAMENTO) E ENVIAR */}
          {/* ========================================================== */}
          {step === 'CONFIRM' && (
            <form onSubmit={handleSendToDatabase} className="space-y-4">
              {/* Código lido */}
              <div className="bg-neutral-900 text-white rounded-2xl p-3.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <span className="text-[10px] uppercase font-bold tracking-wider text-emerald-400 block">
                    Código de Barras Lido
                  </span>
                  <div className="font-mono text-sm font-bold truncate mt-0.5">{scannedCode}</div>
                </div>
                <button
                  type="button"
                  onClick={handleScanNext}
                  className="px-3 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 rounded-lg text-xs font-semibold shrink-0 border border-neutral-700"
                >
                  Ler Outro
                </button>
              </div>

              {/* Bloco (se houver) */}
              {condominio?.possuiBlocos && blocos.length > 0 && (
                <div>
                  <label className="block text-xs font-bold text-neutral-700 uppercase mb-1.5">
                    Bloco
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {blocos.map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => setSelectedBlocoId(b.id)}
                        className={`px-3 py-2 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition-all ${
                          selectedBlocoId === b.id
                            ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                            : 'bg-white text-neutral-700 border-neutral-200 hover:border-neutral-300'
                        }`}
                      >
                        <Building2 className="w-3.5 h-3.5" />
                        {b.nome}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* NÚMERO DO APARTAMENTO (DESTAQUE PRINCIPAL) */}
              <div className="bg-blue-50/70 border-2 border-blue-200 rounded-2xl p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-extrabold text-blue-950 uppercase tracking-wide">
                    Número do Apartamento *
                  </label>
                  {autoDetectedApto && (
                    <span className="text-[11px] font-bold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3" />
                      Detectado no código
                    </span>
                  )}
                </div>

                <input
                  type="text"
                  value={apartamentoNumeroInput}
                  onChange={(e) => {
                    const val = e.target.value;
                    setApartamentoNumeroInput(val);
                    setAutoDetectedApto(false);
                    clearTypingTimer();
                    if (val.trim()) {
                      manualTypingTimerRef.current = setTimeout(() => {
                        performAutoSave(val);
                      }, 1100);
                    }
                  }}
                  placeholder="Digite ou toque no apartamento (salva automático)"
                  className="w-full px-4 py-3 bg-white border border-blue-300 rounded-xl text-lg font-extrabold text-neutral-900 focus:ring-2 focus:ring-blue-600 focus:outline-hidden"
                  required
                />

                {/* Botões rápidos dos apartamentos cadastrados — salva automaticamente ao tocar */}
                {apartamentosFiltrados.length > 0 && (
                  <div className="grid grid-cols-4 sm:grid-cols-5 gap-1.5 max-h-32 overflow-y-auto pt-1">
                    {apartamentosFiltrados.map((apto) => {
                      const isSelected =
                        apartamentoNumeroInput.trim().toLowerCase() === apto.numero.toLowerCase();
                      return (
                        <button
                          key={apto.id}
                          type="button"
                          disabled={isSaving}
                          onClick={() => {
                            setApartamentoNumeroInput(apto.numero);
                            setAutoDetectedApto(false);
                            performAutoSave(apto.numero, { matchedApto: apto });
                          }}
                          className={`py-2 px-2 rounded-xl border text-xs font-bold transition-all ${
                            isSelected
                              ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                              : 'bg-white text-neutral-800 border-neutral-200 hover:border-blue-400 hover:bg-blue-50'
                          }`}
                        >
                          {apto.numero}
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Morador identificado + WhatsApp automático do dono do apartamento */}
                {apartamentoNumeroInput.trim() && (
                  <div className="bg-white border border-blue-200 rounded-xl p-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2.5">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                          <UserIcon className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-[11px] text-neutral-500 font-medium">
                            {apartamentoCorrespondente ? 'Dono / Morador Vinculado' : 'Apartamento informado'}
                          </div>
                          <div className="text-xs font-bold text-neutral-900 truncate">
                            {moradorPrincipal
                              ? moradorPrincipal.nome
                              : `Morador do Apto ${apartamentoNumeroInput.trim()}`}
                          </div>
                        </div>
                      </div>

                      {moradorPrincipal?.telefone && (
                        <span className="text-[11px] font-mono font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-1 rounded-lg shrink-0 flex items-center gap-1">
                          <MessageCircle className="w-3.5 h-3.5 text-emerald-600" />
                          {moradorPrincipal.telefone}
                        </span>
                      )}
                    </div>

                    {moradorPrincipal?.telefone ? (
                      <div className="bg-emerald-50/80 border border-emerald-200 rounded-xl p-2.5 space-y-1.5">
                        <label className="flex items-center justify-between gap-2 cursor-pointer">
                          <span className="text-[11px] font-bold text-emerald-900 flex items-center gap-1.5">
                            <MessageCircle className="w-3.5 h-3.5 text-emerald-600" />
                            Enviar aviso automático no WhatsApp ao salvar
                          </span>
                          <input
                            type="checkbox"
                            checked={autoSendWhatsApp}
                            onChange={(e) => setAutoSendWhatsApp(e.target.checked)}
                            className="w-4 h-4 accent-emerald-600 rounded"
                          />
                        </label>
                        {autoSendWhatsApp && (
                          <p className="text-[11px] text-emerald-800 italic leading-relaxed bg-white/80 rounded-lg p-2 border border-emerald-100">
                            "{buildWhatsAppMessage(
                              moradorPrincipal.nome,
                              apartamentoNumeroInput.trim(),
                              empresaEntrega === 'Outra'
                                ? customEmpresa.trim() || 'Transportadora'
                                : empresaEntrega,
                              apartamentoCorrespondente?.blocoNome ||
                                blocos.find((b) => b.id === selectedBlocoId)?.nome
                            )}"
                          </p>
                        )}
                      </div>
                    ) : (
                      <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                        Nenhum telefone/WhatsApp cadastrado pelo síndico para este apartamento.
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Empresa / Transportadora */}
              <div>
                <label className="block text-xs font-bold text-neutral-700 uppercase mb-1.5">
                  Empresa / Transportadora
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {EMPRESAS_RAPIDAS.map((emp) => (
                    <button
                      key={emp.name}
                      type="button"
                      onClick={() => setEmpresaEntrega(emp.name)}
                      className={`px-2.5 py-2 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-all ${
                        empresaEntrega === emp.name
                          ? 'bg-neutral-900 text-white border-neutral-900'
                          : 'bg-white text-neutral-700 border-neutral-200 hover:border-neutral-300'
                      }`}
                    >
                      <span>{emp.icon}</span>
                      <span className="truncate">{emp.name}</span>
                    </button>
                  ))}
                </div>

                {empresaEntrega === 'Outra' && (
                  <input
                    type="text"
                    value={customEmpresa}
                    onChange={(e) => setCustomEmpresa(e.target.value)}
                    placeholder="Nome da transportadora ou loja..."
                    className="mt-2 w-full px-3 py-2.5 bg-neutral-50 border border-neutral-300 rounded-xl text-xs focus:bg-white focus:ring-2 focus:ring-blue-600 focus:outline-hidden"
                  />
                )}
              </div>

              {/* Observação opcional */}
              <div>
                <label className="block text-xs font-bold text-neutral-700 uppercase mb-1">
                  Observação (opcional)
                </label>
                <input
                  type="text"
                  value={observacao}
                  onChange={(e) => setObservacao(e.target.value)}
                  placeholder="Ex: Caixa grande, pacote frágil..."
                  className="w-full px-3.5 py-2.5 bg-neutral-50 border border-neutral-300 rounded-xl text-xs focus:bg-white focus:ring-2 focus:ring-blue-600 focus:outline-hidden"
                />
              </div>

              {saveError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{saveError}</span>
                </div>
              )}

              <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold flex items-center justify-center gap-2 text-center">
                {isSaving ? (
                  <>
                    <div className="w-4 h-4 border-2 border-emerald-600 border-t-transparent rounded-full animate-spin shrink-0" />
                    <span>Salvando automaticamente no banco de dados e preparando WhatsApp...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>
                      Salvamento automático ativo: toque no número do apartamento ou termine de digitar para salvar na hora.
                    </span>
                  </>
                )}
              </div>
            </form>
          )}

          {/* ========================================================== */}
          {/* ETAPA 3: CONFIRMAÇÃO DE ENVIO */}
          {/* ========================================================== */}
          {step === 'SUCCESS' && savedSummary && (
            <div className="py-6 text-center space-y-5">
              <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 mx-auto flex items-center justify-center animate-bounce">
                <CheckCircle2 className="w-10 h-10" />
              </div>

              <div>
                <h4 className="text-xl font-bold text-neutral-900">
                  Enviado para o Banco de Dados!
                </h4>
                <p className="text-xs text-neutral-500 mt-1">
                  Encomenda registrada e morador notificado automaticamente.
                </p>
              </div>

              <div className="bg-neutral-50 border border-neutral-200 rounded-2xl p-4 text-left space-y-2 text-xs">
                <div className="flex justify-between items-center">
                  <span className="text-neutral-500">Apartamento:</span>
                  <span className="font-extrabold text-sm text-blue-700 bg-blue-50 px-2.5 py-0.5 rounded-lg border border-blue-200">
                    Apto {savedSummary.apartamentoNumero}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-neutral-500">Morador:</span>
                  <strong className="text-neutral-900">{savedSummary.moradorNome}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-neutral-500">Empresa:</span>
                  <strong className="text-neutral-900">{savedSummary.empresa}</strong>
                </div>
                <div className="flex justify-between items-center pt-2 border-t border-neutral-200">
                  <span className="text-neutral-500">Código Lido:</span>
                  <span className="font-mono font-semibold text-neutral-800">
                    {savedSummary.codigoBarras}
                  </span>
                </div>
              </div>

              {savedSummary.whatsappUrl && savedSummary.whatsappMessage && (
                <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-3.5 text-left space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-emerald-900 flex items-center gap-1.5">
                      <MessageCircle className="w-4 h-4 text-emerald-600" />
                      Aviso WhatsApp ({savedSummary.whatsappPhone})
                    </span>
                  </div>
                  <p className="text-[11px] text-emerald-900 bg-white rounded-xl p-2.5 border border-emerald-100 leading-relaxed">
                    {savedSummary.whatsappMessage}
                  </p>
                  <div className="flex gap-2">
                    <a
                      href={savedSummary.whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex-1 py-2.5 px-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 shadow-xs"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Enviar / Abrir no WhatsApp
                    </a>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(savedSummary.whatsappMessage || '');
                        setWhatsappCopied(true);
                        setTimeout(() => setWhatsappCopied(false), 2500);
                      }}
                      className="py-2.5 px-3 bg-white hover:bg-neutral-50 text-emerald-800 border border-emerald-300 rounded-xl text-xs font-bold flex items-center gap-1"
                    >
                      {whatsappCopied ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                          Copiado
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          Copiar
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}

              <div className="flex gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={handleScanNext}
                  className="flex-1 py-3.5 px-4 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-bold flex items-center justify-center gap-2 shadow-md"
                >
                  <ScanBarcode className="w-4 h-4" />
                  Ler Próximo Código
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="py-3.5 px-5 bg-neutral-100 hover:bg-neutral-200 text-neutral-800 rounded-xl text-sm font-bold"
                >
                  Fechar
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
