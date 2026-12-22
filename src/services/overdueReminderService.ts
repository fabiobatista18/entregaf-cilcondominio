import { Entrega, PushNotification, User } from '../types';
import {
  getEntregas,
  getNotificacoes,
  getMoradores,
  salvarNotificacaoPush,
  triggerPushEvent,
} from './firebase';
import { getCachedPlatformSettings } from './superAdminService';

export const ONE_DAY_MS = 24 * 60 * 60 * 1000;
const SESSION_TOASTED_KEY = 'entregueiai_toasted_overdue_ids';

export function getConfiguredOverdueThresholdMs(): number {
  const horas = Number(getCachedPlatformSettings().horasAvisoEncomendaParada || 24);
  const clamped = Math.max(1, Math.min(720, Number.isFinite(horas) ? horas : 24));
  return clamped * 60 * 60 * 1000;
}

export function isEntregaParadaMaisDeUmDia(
  entrega: Pick<Entrega, 'status' | 'timestampChegada'>,
  nowMs: number = Date.now()
): boolean {
  if (entrega.status !== 'AGUARDANDO_RETIRADA') return false;
  if (!Number.isFinite(entrega.timestampChegada)) return false;
  return nowMs - entrega.timestampChegada >= getConfiguredOverdueThresholdMs();
}

export function getDiasParada(
  entrega: Pick<Entrega, 'status' | 'timestampChegada'>,
  nowMs: number = Date.now()
): number {
  if (!isEntregaParadaMaisDeUmDia(entrega, nowMs)) return 0;
  return Math.max(1, Math.floor((nowMs - entrega.timestampChegada) / ONE_DAY_MS));
}

export function getTempoParadaLabel(
  entrega: Pick<Entrega, 'status' | 'timestampChegada'>,
  nowMs: number = Date.now()
): string {
  if (!isEntregaParadaMaisDeUmDia(entrega, nowMs)) return '';
  const elapsedMs = nowMs - entrega.timestampChegada;
  if (elapsedMs < ONE_DAY_MS) {
    const horas = Math.max(1, Math.floor(elapsedMs / (60 * 60 * 1000)));
    return `Parada há ${horas}h`;
  }
  const dias = Math.max(1, Math.floor(elapsedMs / ONE_DAY_MS));
  return dias === 1 ? 'Parada há 1 dia' : `Parada há ${dias} dias`;
}

export function buildOverdueNotificationId(
  entregaId: string,
  moradorId: string,
  diasParados: number
): string {
  return `lembrete_${entregaId}_${moradorId}_d${diasParados}`;
}

function getSessionToastedSet(): Set<string> {
  try {
    if (typeof sessionStorage === 'undefined') return new Set();
    const raw = sessionStorage.getItem(SESSION_TOASTED_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

function markSessionToasted(id: string): void {
  try {
    if (typeof sessionStorage === 'undefined') return;
    const current = getSessionToastedSet();
    current.add(id);
    sessionStorage.setItem(SESSION_TOASTED_KEY, JSON.stringify(Array.from(current).slice(-100)));
  } catch {
    // Ignora falha de sessionStorage
  }
}

function tryShowBrowserNotification(notif: PushNotification): void {
  try {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (Notification.permission === 'granted') {
      new Notification(notif.titulo, {
        body: notif.corpo,
        tag: notif.id,
      });
    }
  } catch {
    // Navegador sem suporte ou em modo restrito
  }
}

export interface OverdueProcessingResult {
  paradasCount: number;
  notificacoesCriadas: PushNotification[];
}

/**
 * Gera notificações diárias automáticas para todas as encomendas paradas há 1 dia ou mais
 * que ainda não foram retiradas com assinatura no aplicativo.
 */
export async function processarAvisosEncomendasParadas(
  currentUser: User,
  nowMs: number = Date.now()
): Promise<OverdueProcessingResult> {
  if (!currentUser?.condominiumId) {
    return { paradasCount: 0, notificacoesCriadas: [] };
  }

  const [allEntregas, existingNotifs, moradores] = await Promise.all([
    getEntregas(),
    getNotificacoes(currentUser.role === 'MORADOR' ? currentUser.id : undefined),
    getMoradores().catch(() => [] as User[]),
  ]);

  const entregasEscopo = allEntregas.filter((e) => {
    if (e.condominiumId !== currentUser.condominiumId) return false;
    if (!isEntregaParadaMaisDeUmDia(e, nowMs)) return false;

    if (currentUser.role === 'MORADOR') {
      const sameApto = currentUser.apartamentoId && e.apartamentoId === currentUser.apartamentoId;
      const linked = e.moradorIds?.includes(currentUser.id);
      return Boolean(sameApto || linked);
    }
    return true;
  });

  if (entregasEscopo.length === 0) {
    return { paradasCount: 0, notificacoesCriadas: [] };
  }

  const existingIds = new Set(existingNotifs.map((n) => n.id));
  const sessionToasted = getSessionToastedSet();
  const created: PushNotification[] = [];
  let toastAlreadyDispatched = false;

  const nowDate = new Date(nowMs);
  const dataAgora = nowDate.toLocaleDateString('pt-BR');
  const horaAgora = nowDate.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

  for (const entrega of entregasEscopo) {
    const diasParados = getDiasParada(entrega, nowMs);
    if (diasParados < 1) continue;

    // Resolve destinatários ativos da unidade caso moradorIds não esteja preenchido
    let targetMoradorIds = Array.isArray(entrega.moradorIds) ? entrega.moradorIds.filter(Boolean) : [];
    if (targetMoradorIds.length === 0 && entrega.apartamentoId) {
      targetMoradorIds = moradores
        .filter((m) => m.apartamentoId === entrega.apartamentoId && m.status !== 'INATIVO')
        .map((m) => m.id);
    }
    if (currentUser.role === 'MORADOR' && !targetMoradorIds.includes(currentUser.id)) {
      targetMoradorIds = [...targetMoradorIds, currentUser.id];
    }

    const recipientsToProcess =
      currentUser.role === 'MORADOR' ? [currentUser.id] : targetMoradorIds;

    for (const mId of recipientsToProcess) {
      const notifId = buildOverdueNotificationId(entrega.id, mId, diasParados);
      const diasText = diasParados === 1 ? '1 dia' : `${diasParados} dias`;

      const existingNotif = existingNotifs.find((n) => n.id === notifId);
      if (existingNotif) {
        // Se já foi criada (ex: pela portaria) mas ainda não foi lida nem retirada, exibe toast no aparelho do usuário
        const isUnreadPending = !existingNotif.lida && !sessionToasted.has(notifId);
        const shouldToastHere =
          isUnreadPending &&
          !toastAlreadyDispatched &&
          (currentUser.role !== 'MORADOR' || mId === currentUser.id);

        if (shouldToastHere) {
          toastAlreadyDispatched = true;
          markSessionToasted(notifId);
          triggerPushEvent(existingNotif);
          tryShowBrowserNotification(existingNotif);
        }
        continue;
      }

      if (existingIds.has(notifId)) continue;

      const moradorAlvo = moradores.find((m) => m.id === mId);
      const nomeDestinatario =
        moradorAlvo?.nome || entrega.moradorPrincipalNome || 'Morador';

      const notif: PushNotification = {
        id: notifId,
        entregaId: entrega.id,
        moradorId: mId,
        condominiumId: entrega.condominiumId,
        titulo: `⚠️ ENCOMENDA PARADA HÁ ${diasParados === 1 ? '1 DIA' : `${diasParados} DIAS`}`,
        corpo: `Olá, ${nomeDestinatario}! Sua encomenda de ${entrega.empresaEntrega} (chegou em ${entrega.dataChegada} às ${entrega.horaChegada}) segue na portaria há ${diasText}. Os avisos continuam diariamente até você retirar e assinar a retirada no aplicativo.`,
        dataHora: `${dataAgora} às ${horaAgora}`,
        timestamp: nowMs,
        lida: false,
        apartamentoNumero: entrega.apartamentoNumero,
        empresaEntrega: entrega.empresaEntrega,
        horaChegada: entrega.horaChegada,
        fotoUrl: entrega.fotoUrl,
      };

      const shouldEmitToast =
        !toastAlreadyDispatched &&
        (currentUser.role !== 'MORADOR' || mId === currentUser.id);

      await salvarNotificacaoPush(notif, shouldEmitToast);
      existingIds.add(notifId);
      created.push(notif);

      if (shouldEmitToast) {
        toastAlreadyDispatched = true;
        markSessionToasted(notifId);
        tryShowBrowserNotification(notif);
      }
    }
  }

  return {
    paradasCount: entregasEscopo.length,
    notificacoesCriadas: created,
  };
}
