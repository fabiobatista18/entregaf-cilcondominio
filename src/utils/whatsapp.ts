import type { Entrega } from '../types';

export const MENSAGEM_PADRAO_RETIRADA =
  'Prezado morador chegou uma encomenda sua aqui na portaria , favor vir retirar o mais rápido possivel.';

export interface WhatsAppRecipientSummary {
  nome: string;
  telefone: string;
  url: string;
  message: string;
}

export function formatWhatsAppNumber(phone?: string): string {
  if (!phone) return '';
  let digits = phone.replace(/\D/g, '');
  if (!digits) return '';

  // Remove zero inicial de DDD brasileiro (ex: 011999998888 -> 11999998888)
  if (digits.startsWith('0') && (digits.length === 11 || digits.length === 12)) {
    digits = digits.slice(1);
  }

  // Corrige 550 + DDD (ex: 55011999998888 -> 5511999998888)
  if (digits.startsWith('550') && (digits.length === 13 || digits.length === 14)) {
    digits = `55${digits.slice(3)}`;
  }

  if (digits.length < 10) return '';

  if (digits.length === 10 || digits.length === 11) {
    return `55${digits}`;
  }
  return digits;
}

export function buildWhatsAppMessage(): string {
  return MENSAGEM_PADRAO_RETIRADA;
}

export function buildWhatsAppLembreteParada(
  entrega: Pick<Entrega, 'empresaEntrega' | 'apartamentoNumero' | 'blocoNome' | 'dataChegada' | 'horaChegada'>,
  diasParados: number
): string {
  const diasLabel = diasParados <= 1 ? 'há 1 dia' : `há ${diasParados} dias`;
  const unidade = entrega.blocoNome
    ? `${entrega.blocoNome} - Apto ${entrega.apartamentoNumero}`
    : `Apto ${entrega.apartamentoNumero}`;
  return `Prezado morador (${unidade}), sua encomenda de ${entrega.empresaEntrega} (chegou em ${entrega.dataChegada} às ${entrega.horaChegada}) está parada na portaria ${diasLabel} aguardando retirada. Favor retirar e assinar o recebimento no aplicativo para encerrar os avisos.`;
}

export function buildWhatsAppUrl(phoneDigits: string, message: string): string {
  return `https://api.whatsapp.com/send?phone=${phoneDigits}&text=${encodeURIComponent(message)}`;
}

function isInIframe(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

function isMobileOrStandalone(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const uaMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
    navigator.userAgent || ''
  );
  const standalone =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches;
  return uaMobile || standalone;
}

/**
 * Em navegadores desktop fora de iframe, pré-abre a aba de forma síncrona durante o clique
 * para evitar que o bloqueador de pop-up barre a abertura após o await de salvamento.
 */
export function prepareWhatsAppWindow(shouldOpenSync: boolean): Window | null {
  if (!shouldOpenSync || typeof window === 'undefined') return null;
  if (isMobileOrStandalone() || isInIframe()) return null;
  try {
    return window.open('about:blank', 'entregueiai_whatsapp');
  } catch {
    return null;
  }
}

export function closePreparedWhatsAppWindow(preOpenedWin?: Window | null): void {
  try {
    if (preOpenedWin && !preOpenedWin.closed) {
      preOpenedWin.close();
    }
  } catch {
    // Ignora erro ao fechar janela auxiliar
  }
}

/**
 * Abre o WhatsApp de forma confiável:
 * 1) Desktop com aba pré-aberta no clique: redireciona a aba imediatamente.
 * 2) Celular / APK (TWA) / PWA instalado: navega direto para o App Link do WhatsApp sem bloqueio de pop-up.
 * 3) Fallback: tenta abrir nova aba e retorna com precisão se conseguiu ou se o usuário deve tocar no botão.
 */
export function triggerWhatsAppLink(url: string, preOpenedWin?: Window | null): boolean {
  if (typeof window === 'undefined' || !url) return false;

  if (preOpenedWin && !preOpenedWin.closed) {
    try {
      preOpenedWin.location.replace(url);
      return true;
    } catch {
      closePreparedWhatsAppWindow(preOpenedWin);
    }
  }

  if (isMobileOrStandalone() && !isInIframe()) {
    try {
      window.location.assign(url);
      return true;
    } catch {
      // Segue para fallback
    }
  }

  try {
    const opened = window.open(url, '_blank', 'noopener,noreferrer');
    if (opened) return true;
  } catch {
    // Bloqueado pelo navegador
  }

  return false;
}
