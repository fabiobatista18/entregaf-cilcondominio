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
  if (digits.length === 12 && digits.startsWith('0')) {
    digits = digits.slice(1);
  }
  if (digits.length === 10 || digits.length === 11) {
    return `55${digits}`;
  }
  return digits;
}

export function buildWhatsAppMessage(): string {
  return MENSAGEM_PADRAO_RETIRADA;
}

export function buildWhatsAppUrl(phoneDigits: string, message: string): string {
  return `https://wa.me/${phoneDigits}?text=${encodeURIComponent(message)}`;
}

export function triggerWhatsAppLink(url: string): boolean {
  try {
    const link = document.createElement('a');
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    return true;
  } catch {
    return false;
  }
}
