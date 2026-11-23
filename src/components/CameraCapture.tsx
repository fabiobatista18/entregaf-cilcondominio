import React, { useState, useRef, useEffect } from 'react';
import { Camera, RefreshCw, Check, Upload, Image as ImageIcon, X, AlertCircle } from 'lucide-react';

interface CameraCaptureProps {
  onPhotoCaptured: (base64Url: string) => void;
  onCancel?: () => void;
  initialPhotoUrl?: string;
}

const SAMPLE_PHOTOS = [
  { name: 'Caixa Mercado Livre', url: 'https://images.unsplash.com/photo-1549465220-1a8b9238cd48?w=800&auto=format&fit=crop&q=80' },
  { name: 'Pacote Correios', url: 'https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?w=800&auto=format&fit=crop&q=80' },
  { name: 'Caixa Amazon', url: 'https://images.unsplash.com/photo-1512909006721-3d6018887383?w=800&auto=format&fit=crop&q=80' },
];

export const CameraCapture: React.FC<CameraCaptureProps> = ({
  onPhotoCaptured,
  onCancel,
  initialPhotoUrl,
}) => {
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(initialPhotoUrl || null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [isLoadingCamera, setIsLoadingCamera] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Iniciar câmera do dispositivo
  const startCamera = async () => {
    setIsLoadingCamera(true);
    setCameraError(null);
    try {
      if (stream) {
        stream.getTracks().forEach((track) => track.stop());
      }
      const constraints: MediaStreamConstraints = {
        video: {
          facingMode: facingMode,
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      };
      const mediaStream = await navigator.mediaDevices.getUserMedia(constraints);
      setStream(mediaStream);
      if (videoRef.current) {
        videoRef.current.srcObject = mediaStream;
      }
    } catch (err) {
      console.warn('Câmera nativa inacessível ou sem permissão:', err);
      setCameraError('Não foi possível abrir a câmera diretamente. Você pode selecionar uma foto da galeria ou usar os exemplos rápidos.');
    } finally {
      setIsLoadingCamera(false);
    }
  };

  useEffect(() => {
    if (!photoPreview) {
      startCamera();
    }
    return () => {
      if (stream) {
        stream.getTracks().forEach((track) => track.stop());
      }
    };
  }, [facingMode]);

  // Capturar quadro do vídeo
  const captureFrame = () => {
    if (!videoRef.current) return;
    const video = videoRef.current;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
      setPhotoPreview(dataUrl);
      if (stream) {
        stream.getTracks().forEach((track) => track.stop());
        setStream(null);
      }
    }
  };

  // Alternar entre câmera traseira e frontal
  const toggleFacingMode = () => {
    setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'));
  };

  // Tratar arquivo enviado manualmente
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (event) => {
        if (event.target?.result) {
          setPhotoPreview(event.target.result as string);
          if (stream) {
            stream.getTracks().forEach((t) => t.stop());
            setStream(null);
          }
        }
      };
      reader.readAsDataURL(file);
    }
  };

  // Retirar foto
  const handleRetake = () => {
    setPhotoPreview(null);
    startCamera();
  };

  // Confirmar foto
  const handleConfirm = () => {
    if (photoPreview) {
      onPhotoCaptured(photoPreview);
    }
  };

  return (
    <div className="bg-white rounded-2xl p-4 shadow-sm border border-neutral-200">
      <div className="flex items-center justify-between mb-3">
        <h3 className="font-semibold text-neutral-800 flex items-center gap-2">
          <Camera className="w-5 h-5 text-blue-600" />
          Fotografar Encomenda
        </h3>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="text-neutral-400 hover:text-neutral-600 p-1"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      {photoPreview ? (
        <div className="space-y-4">
          <div className="relative rounded-xl overflow-hidden bg-neutral-900 aspect-4/3 flex items-center justify-center border border-neutral-200">
            <img
              src={photoPreview}
              alt="Pré-visualização da encomenda"
              className="w-full h-full object-cover"
            />
            <span className="absolute top-2 right-2 bg-black/70 text-white text-xs px-2.5 py-1 rounded-full backdrop-blur-xs font-medium">
              Foto pronta
            </span>
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleRetake}
              className="flex-1 py-3 px-4 border border-neutral-300 rounded-xl text-neutral-700 font-medium hover:bg-neutral-50 flex items-center justify-center gap-2"
            >
              <RefreshCw className="w-4 h-4" />
              Tirar Novamente
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              className="flex-1 py-3 px-4 bg-emerald-600 text-white rounded-xl font-medium hover:bg-emerald-700 flex items-center justify-center gap-2 shadow-sm shadow-emerald-200"
            >
              <Check className="w-4 h-4" />
              Usar Esta Foto
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {cameraError ? (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-sm text-amber-800 flex items-start gap-2">
              <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <span>{cameraError}</span>
            </div>
          ) : (
            <div className="relative rounded-xl overflow-hidden bg-neutral-900 aspect-4/3 flex items-center justify-center">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-cover"
              />
              <button
                type="button"
                onClick={toggleFacingMode}
                className="absolute top-3 right-3 bg-black/60 text-white p-2 rounded-full hover:bg-black/80 backdrop-blur-xs"
                title="Alternar câmera frontal / traseira"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Botão de captura grande */}
          {!cameraError && (
            <button
              type="button"
              onClick={captureFrame}
              disabled={isLoadingCamera}
              className="w-full py-3.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-semibold flex items-center justify-center gap-2 shadow-md shadow-blue-200 transition-transform active:scale-98"
            >
              <Camera className="w-5 h-5" />
              CAPTURAR FOTO
            </button>
          )}

          {/* Opções alternativas: galeria ou modelos de pacote */}
          <div className="pt-2 border-t border-neutral-100">
            <p className="text-xs text-neutral-500 mb-2 font-medium">Ou escolha uma alternativa:</p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="py-2 px-3 bg-neutral-100 hover:bg-neutral-200 text-neutral-700 text-xs font-medium rounded-lg flex items-center gap-1.5"
              >
                <Upload className="w-3.5 h-3.5" />
                Upload do Arquivo
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={handleFileUpload}
              />

              {SAMPLE_PHOTOS.map((sample, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setPhotoPreview(sample.url)}
                  className="py-2 px-3 bg-neutral-100 hover:bg-blue-50 hover:text-blue-700 text-neutral-700 text-xs font-medium rounded-lg flex items-center gap-1.5 transition-colors"
                >
                  <ImageIcon className="w-3.5 h-3.5" />
                  {sample.name}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
