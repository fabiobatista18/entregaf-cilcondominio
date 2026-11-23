import React, { useEffect, useState } from 'react';
import { Package, X, ChevronRight, Bell } from 'lucide-react';
import { PushNotification } from '../types';
import { onPushNotificationReceived } from '../services/firebase';

interface PushNotificationToastProps {
  onOpenDelivery: (entregaId: string) => void;
  currentUserId?: string;
}

export const PushNotificationToast: React.FC<PushNotificationToastProps> = ({
  onOpenDelivery,
  currentUserId,
}) => {
  const [notification, setNotification] = useState<PushNotification | null>(null);

  useEffect(() => {
    const unsubscribe = onPushNotificationReceived((notif) => {
      // Se tiver morador específico, podemos filtrar ou exibir toast global
      setNotification(notif);

      // Reproduzir áudio suave de notificação se permitido
      try {
        const audioCtx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(587.33, audioCtx.currentTime); // D5
        osc.frequency.setValueAtTime(880, audioCtx.currentTime + 0.1); // A5
        gain.gain.setValueAtTime(0.2, audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.35);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start();
        osc.stop(audioCtx.currentTime + 0.35);
      } catch {
        // Áudio silenciado ou bloqueado pelo navegador
      }

      // Desaparecer automaticamente após 10 segundos
      const timer = setTimeout(() => {
        setNotification((prev) => (prev?.id === notif.id ? null : prev));
      }, 10000);

      return () => clearTimeout(timer);
    });

    return unsubscribe;
  }, [currentUserId]);

  if (!notification) return null;

  return (
    <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 w-full max-w-md px-4 animate-in slide-in-from-top duration-300">
      <div
        onClick={() => {
          onOpenDelivery(notification.entregaId);
          setNotification(null);
        }}
        className="cursor-pointer bg-neutral-900/95 text-white rounded-2xl p-4 shadow-2xl border border-neutral-700/80 backdrop-blur-md transition-all hover:scale-[1.01] active:scale-[0.99]"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-500/20 border border-blue-500/40 flex items-center justify-center shrink-0 text-blue-400">
            <Package className="w-5 h-5" />
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-1.5 mb-1">
              <span className="font-bold text-sm tracking-wide text-amber-400 uppercase flex items-center gap-1">
                📦 NOVA ENTREGA
              </span>
              <span className="text-xs text-neutral-400">• Agora</span>
            </div>

            <p className="text-xs text-neutral-200 font-medium leading-relaxed">
              {notification.corpo}
            </p>

            <div className="mt-2.5 pt-2 border-t border-neutral-800 flex items-center justify-between text-xs text-neutral-300">
              <div className="flex items-center gap-3">
                <span>📍 Apto: <strong>{notification.apartamentoNumero}</strong></span>
                <span>🕐 <strong>{notification.horaChegada}</strong></span>
              </div>
              <span className="text-blue-400 font-semibold flex items-center gap-0.5 hover:underline">
                Toque para ver <ChevronRight className="w-3.5 h-3.5" />
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setNotification(null);
            }}
            className="text-neutral-400 hover:text-white p-1 -mr-1 -mt-1 rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
