import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Cloud,
  Download,
  HardDrive,
  History,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Upload,
  AlertTriangle,
  X,
} from 'lucide-react';
import { Condominio, User } from '../types';
import {
  BackupStatusMeta,
  DailyBackupRecord,
  downloadDailyBackupJson,
  ensureDailyBackup,
  formatBackupDateBr,
  formatBytes,
  getLastBackupStatus,
  listDailyBackups,
  restoreDailyBackup,
  restoreFromBackupJsonFile,
} from '../services/backupService';

interface BackupDiarioPanelProps {
  currentUser: User;
  condominio: Condominio | null;
}

export const BackupDiarioPanel: React.FC<BackupDiarioPanelProps> = ({
  currentUser,
  condominio,
}) => {
  const [backups, setBackups] = useState<DailyBackupRecord[]>([]);
  const [statusMeta, setStatusMeta] = useState<BackupStatusMeta | null>(() =>
    getLastBackupStatus(currentUser.condominiumId)
  );
  const [isLoading, setIsLoading] = useState(true);
  const [isRunningBackup, setIsRunningBackup] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [isRestoring, setIsRestoring] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [confirmRestoreRecord, setConfirmRestoreRecord] = useState<DailyBackupRecord | null>(null);
  const [confirmRestoreFile, setConfirmRestoreFile] = useState<File | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadBackups = async () => {
    setIsLoading(true);
    try {
      const list = await listDailyBackups(currentUser.condominiumId);
      setBackups(list);
      setStatusMeta(getLastBackupStatus(currentUser.condominiumId));
    } catch {
      // ignore
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadBackups();
    const handleBackupUpdated = () => {
      loadBackups();
    };
    window.addEventListener('backup-updated', handleBackupUpdated);
    return () => window.removeEventListener('backup-updated', handleBackupUpdated);
  }, [currentUser.condominiumId]);

  const handleRunBackupNow = async () => {
    setIsRunningBackup(true);
    setFeedback(null);
    try {
      const result = await ensureDailyBackup(currentUser, {
        force: true,
        reason: 'MANUAL',
      });
      await loadBackups();
      if (result) {
        setFeedback({
          type: 'ok',
          text: result.hasCloudCopy
            ? 'Backup diário salvo no banco de dados e em cópia local segura.'
            : 'Backup diário salvo na cópia local do dispositivo. Aplique o SQL no Supabase para ativar o histórico na nuvem.',
        });
      }
    } catch (err: any) {
      setFeedback({
        type: 'err',
        text: err?.message || 'Não foi possível concluir o backup agora.',
      });
    } finally {
      setIsRunningBackup(false);
    }
  };

  const handleDownload = async (record: DailyBackupRecord) => {
    setDownloadingId(record.id);
    setFeedback(null);
    try {
      await downloadDailyBackupJson(record, condominio?.codigoAcesso);
      setFeedback({
        type: 'ok',
        text: `Arquivo de backup de ${formatBackupDateBr(record.dataReferencia)} baixado com sucesso.`,
      });
    } catch (err: any) {
      setFeedback({
        type: 'err',
        text: err?.message || 'Erro ao baixar arquivo de backup.',
      });
    } finally {
      setDownloadingId(null);
    }
  };

  const handleConfirmRestore = async () => {
    setIsRestoring(true);
    setFeedback(null);
    try {
      if (confirmRestoreFile) {
        const res = await restoreFromBackupJsonFile(confirmRestoreFile, currentUser);
        setConfirmRestoreFile(null);
        setFeedback({
          type: 'ok',
          text: `Dados restaurados com sucesso a partir do arquivo (${formatBackupDateBr(res.restoredDate)}).`,
        });
      } else if (confirmRestoreRecord) {
        const res = await restoreDailyBackup(confirmRestoreRecord, currentUser);
        setConfirmRestoreRecord(null);
        setFeedback({
          type: 'ok',
          text: `Backup de ${formatBackupDateBr(res.restoredDate)} restaurado com sucesso.`,
        });
      }
      await loadBackups();
    } catch (err: any) {
      setFeedback({
        type: 'err',
        text: err?.message || 'Falha ao restaurar o backup.',
      });
    } finally {
      setIsRestoring(false);
    }
  };

  const latestBackup = backups[0] || null;
  const lastTimeLabel = statusMeta?.lastBackupAt
    ? new Date(statusMeta.lastBackupAt).toLocaleString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : latestBackup
    ? new Date(latestBackup.atualizadoEm || latestBackup.criadoEm).toLocaleString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : null;

  return (
    <div className="bg-white p-6 rounded-3xl border border-neutral-200 shadow-xs space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-neutral-100 pb-4">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="p-1.5 rounded-lg bg-emerald-100 text-emerald-700">
              <ShieldCheck className="w-4 h-4" />
            </span>
            <h3 className="font-bold text-base text-neutral-950">
              Rotina de Backup Diário do Banco de Dados
            </h3>
            <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
              Ativo • Diário
            </span>
          </div>
          <p className="text-xs text-neutral-500 mt-1 leading-relaxed">
            Todos os dados salvos no condomínio (blocos, apartamentos, moradores, porteiros, entregas, assinaturas e motoristas) têm backup automático diário com retenção de até 90 dias no banco e 30 dias em cópia local.
          </p>
        </div>

        <div className="flex flex-wrap gap-2 shrink-0">
          <button
            type="button"
            onClick={handleRunBackupNow}
            disabled={isRunningBackup}
            className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRunningBackup ? 'animate-spin' : ''}`} />
            {isRunningBackup ? 'Gerando...' : 'Fazer Backup Agora'}
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) {
                setConfirmRestoreFile(file);
                setConfirmRestoreRecord(null);
              }
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="px-3.5 py-2 bg-neutral-100 hover:bg-neutral-200 text-neutral-800 rounded-xl text-xs font-bold flex items-center gap-1.5 border border-neutral-200 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            Importar JSON
          </button>
        </div>
      </div>

      {/* Resumo da última execução */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="p-3.5 rounded-2xl bg-neutral-50 border border-neutral-200">
          <span className="text-[11px] font-bold uppercase text-neutral-500 block">
            Último Backup
          </span>
          <strong className="text-sm text-neutral-950 mt-0.5 block">
            {lastTimeLabel || 'Aguardando 1º registro'}
          </strong>
        </div>

        <div className="p-3.5 rounded-2xl bg-neutral-50 border border-neutral-200">
          <span className="text-[11px] font-bold uppercase text-neutral-500 block">
            Armazenamento
          </span>
          <div className="flex items-center gap-2 mt-0.5 text-xs font-bold text-neutral-900">
            <span className="inline-flex items-center gap-1 text-blue-700">
              <Cloud className="w-3.5 h-3.5" />
              {latestBackup?.hasCloudCopy || statusMeta?.cloudSynced ? 'Banco (Nuvem)' : 'Banco pendente SQL'}
            </span>
            <span className="text-neutral-400">•</span>
            <span className="inline-flex items-center gap-1 text-emerald-700">
              <HardDrive className="w-3.5 h-3.5" />
              Local
            </span>
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-neutral-50 border border-neutral-200">
          <span className="text-[11px] font-bold uppercase text-neutral-500 block">
            Snapshots Salvos
          </span>
          <strong className="text-sm text-neutral-950 mt-0.5 block">
            {backups.length} {backups.length === 1 ? 'dia registrado' : 'dias registrados'}
          </strong>
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3 rounded-2xl text-xs font-semibold flex items-center gap-2 border ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {feedback.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Histórico dos backups diários */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-neutral-700 uppercase flex items-center gap-1.5">
            <History className="w-3.5 h-3.5 text-neutral-500" />
            Histórico de Backups Diários
          </span>
        </div>

        {isLoading ? (
          <div className="p-4 text-xs text-neutral-500 bg-neutral-50 rounded-2xl border border-neutral-200 text-center">
            Carregando histórico de backups...
          </div>
        ) : backups.length === 0 ? (
          <div className="p-5 text-xs text-neutral-500 bg-neutral-50 rounded-2xl border border-dashed border-neutral-300 text-center">
            Nenhum snapshot salvo ainda. Clique em <strong>Fazer Backup Agora</strong> para gerar o primeiro arquivo imediatamente.
          </div>
        ) : (
          <div className="divide-y divide-neutral-200 border border-neutral-200 rounded-2xl overflow-hidden bg-white max-h-80 overflow-y-auto">
            {backups.map((b) => (
              <div
                key={b.id}
                className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-neutral-50/70"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-bold text-neutral-900">
                      {formatBackupDateBr(b.dataReferencia)}
                    </span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-neutral-100 text-neutral-700">
                      {b.origem === 'MANUAL'
                        ? 'Manual'
                        : b.origem === 'CRON'
                        ? 'Agendado'
                        : 'Automático'}
                    </span>
                    {b.hasCloudCopy && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                        Banco de Dados
                      </span>
                    )}
                    {b.hasLocalCopy && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                        Cópia Local
                      </span>
                    )}
                    <span className="text-[11px] text-neutral-400">
                      {formatBytes(b.tamanhoBytes)}
                    </span>
                  </div>

                  <div className="text-[11px] text-neutral-600 flex flex-wrap gap-x-2.5 gap-y-0.5">
                    <span>{b.resumo.entregas} entregas</span>
                    <span>•</span>
                    <span>{b.resumo.usuarios} usuários</span>
                    <span>•</span>
                    <span>{b.resumo.apartamentos} aptos</span>
                    <span>•</span>
                    <span>{b.resumo.motoristas} motoristas</span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleDownload(b)}
                    disabled={downloadingId === b.id}
                    className="px-3 py-1.5 bg-white hover:bg-neutral-100 border border-neutral-300 rounded-xl text-xs font-bold text-neutral-800 flex items-center gap-1 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {downloadingId === b.id ? 'Baixando...' : 'Baixar JSON'}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setConfirmRestoreRecord(b);
                      setConfirmRestoreFile(null);
                    }}
                    className="px-3 py-1.5 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-xl text-xs font-bold text-amber-900 flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Restaurar
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Modal de confirmação de restauração */}
      {(confirmRestoreRecord || confirmRestoreFile) && (
        <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-neutral-100 pb-3">
              <div className="flex items-center gap-2 font-bold text-neutral-900">
                <AlertTriangle className="w-5 h-5 text-amber-600" />
                <span>Confirmar Restauração de Backup</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setConfirmRestoreRecord(null);
                  setConfirmRestoreFile(null);
                }}
                className="p-1 text-neutral-400 hover:text-neutral-600 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-neutral-700 leading-relaxed">
              {confirmRestoreFile ? (
                <>
                  Deseja restaurar os dados do condomínio a partir do arquivo{' '}
                  <strong>{confirmRestoreFile.name}</strong>? Registros existentes serão atualizados com os dados do backup sem apagar contas de autenticação.
                </>
              ) : (
                <>
                  Deseja restaurar o snapshot do dia{' '}
                  <strong>
                    {confirmRestoreRecord ? formatBackupDateBr(confirmRestoreRecord.dataReferencia) : ''}
                  </strong>
                  ? Os dados salvos nesse backup serão reaplicados ao condomínio.
                </>
              )}
            </p>

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                disabled={isRestoring}
                onClick={() => {
                  setConfirmRestoreRecord(null);
                  setConfirmRestoreFile(null);
                }}
                className="flex-1 py-2.5 rounded-xl border border-neutral-300 text-xs font-bold text-neutral-700 hover:bg-neutral-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isRestoring}
                onClick={handleConfirmRestore}
                className="flex-1 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-neutral-950 text-xs font-extrabold flex items-center justify-center gap-1.5"
              >
                <RotateCcw className={`w-3.5 h-3.5 ${isRestoring ? 'animate-spin' : ''}`} />
                {isRestoring ? 'Restaurando...' : 'Confirmar Restauração'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
