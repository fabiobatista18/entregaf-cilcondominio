import React, { useState, useEffect, useMemo } from 'react';
import {
  Truck,
  Search,
  UserCheck,
  X,
  CheckCircle2,
  Clock,
  IdCard,
  Car,
  Building2,
  History,
  UserPlus,
  AlertCircle,
} from 'lucide-react';
import { Motorista, RegistroMotorista, User } from '../types';
import {
  consultarMotoristaPorDocumento,
  getMotoristas,
  getRegistrosMotoristas,
  normalizeDocumento,
  registrarEntregaMotorista,
} from '../services/firebase';

interface MotoristaCadastroModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: User;
}

const EMPRESAS_MOTORISTA = [
  'Mercado Livre',
  'Shopee',
  'Amazon',
  'Correios',
  'Loggi',
  'Jadlog',
  'Total Express',
  'Magazine Luiza',
  'iFood',
];

export const MotoristaCadastroModal: React.FC<MotoristaCadastroModalProps> = ({
  isOpen,
  onClose,
  currentUser,
}) => {
  const [activeTab, setActiveTab] = useState<'CADASTRO' | 'HISTORICO'>('CADASTRO');

  // Campos de consulta e cadastro
  const [consultaDoc, setConsultaDoc] = useState('');
  const [isConsultando, setIsConsultando] = useState(false);
  const [motoristaEncontrado, setMotoristaEncontrado] = useState<Motorista | null>(null);
  const [buscaRealizadaSemSucesso, setBuscaRealizadaSemSucesso] = useState(false);

  const [nome, setNome] = useState('');
  const [documento, setDocumento] = useState('');
  const [placaVeiculo, setPlacaVeiculo] = useState('');
  const [empresa, setEmpresa] = useState('');

  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Dados carregados para consulta rápida e histórico
  const [motoristas, setMotoristas] = useState<Motorista[]>([]);
  const [registros, setRegistros] = useState<RegistroMotorista[]>([]);
  const [historicoFiltro, setHistoricoFiltro] = useState('');

  const carregarDadosMotoristas = async () => {
    try {
      const [mList, rList] = await Promise.all([
        getMotoristas(),
        getRegistrosMotoristas(),
      ]);
      setMotoristas(mList);
      setRegistros(rList);
    } catch (err) {
      console.error('Erro ao carregar motoristas:', err);
    }
  };

  useEffect(() => {
    if (isOpen) {
      carregarDadosMotoristas();
      setActiveTab('CADASTRO');
      setErrorMsg('');
      setSuccessMsg('');
    }
  }, [isOpen]);

  // Identificação automática enquanto digita o documento (consulta local imediata)
  useEffect(() => {
    const norm = normalizeDocumento(consultaDoc);
    if (!norm) {
      setMotoristaEncontrado(null);
      setBuscaRealizadaSemSucesso(false);
      return;
    }

    const match = motoristas.find((m) => m.documentoNormalizado === norm);
    if (match) {
      setMotoristaEncontrado(match);
      setBuscaRealizadaSemSucesso(false);
      setNome(match.nome);
      setDocumento(match.documento);
      setPlacaVeiculo(match.placaVeiculo);
      setEmpresa(match.empresa);
    } else {
      setMotoristaEncontrado(null);
      setBuscaRealizadaSemSucesso(false);
    }
  }, [consultaDoc, motoristas]);

  // Consultar documento explicitamente (inclui consulta no Firestore se configurado)
  const handleConsultarDocumento = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const docParaBuscar = (consultaDoc || documento).trim();
    if (!docParaBuscar) return;

    setIsConsultando(true);
    setErrorMsg('');
    setSuccessMsg('');
    try {
      const encontrado = await consultarMotoristaPorDocumento(docParaBuscar);
      if (encontrado) {
        setMotoristaEncontrado(encontrado);
        setBuscaRealizadaSemSucesso(false);
        setNome(encontrado.nome);
        setDocumento(encontrado.documento);
        setPlacaVeiculo(encontrado.placaVeiculo);
        setEmpresa(encontrado.empresa);
      } else {
        setMotoristaEncontrado(null);
        setBuscaRealizadaSemSucesso(true);
        if (!documento.trim()) {
          setDocumento(docParaBuscar);
        }
      }
    } catch (err) {
      console.error('Erro ao consultar documento do motorista:', err);
    } finally {
      setIsConsultando(false);
    }
  };

  // Limpar formulário para novo cadastro
  const handleLimparFormulario = () => {
    setConsultaDoc('');
    setMotoristaEncontrado(null);
    setBuscaRealizadaSemSucesso(false);
    setNome('');
    setDocumento('');
    setPlacaVeiculo('');
    setEmpresa('');
    setErrorMsg('');
    setSuccessMsg('');
  };

  // Salvar motorista e registrar entrega daquele dia no banco de dados
  const handleSalvarMotorista = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    if (!nome.trim() || !documento.trim() || !placaVeiculo.trim() || !empresa.trim()) {
      setErrorMsg('Preencha Nome, Documento, Placa do Veículo e Empresa para salvar.');
      return;
    }

    setIsSaving(true);
    try {
      const { motorista, registro, isRecorrente } = await registrarEntregaMotorista({
        nome,
        documento,
        placaVeiculo,
        empresa,
        registradoPor: currentUser,
      });

      await carregarDadosMotoristas();
      setMotoristaEncontrado(motorista);
      setConsultaDoc(motorista.documento);
      setSuccessMsg(
        isRecorrente
          ? `Motorista identificado! Nova entrega registrada hoje às ${registro.hora} (${motorista.totalEntregas}ª entrega).`
          : `Motorista cadastrado no banco de dados e entrega registrada hoje às ${registro.hora}!`
      );
    } catch (err) {
      console.error('Erro ao salvar motorista:', err);
      setErrorMsg('Erro ao salvar cadastro do motorista. Tente novamente.');
    } finally {
      setIsSaving(false);
    }
  };

  const registrosFiltrados = useMemo(() => {
    const q = historicoFiltro.trim().toLowerCase();
    if (!q) return registros;
    const qNorm = normalizeDocumento(q);
    return registros.filter(
      (r) =>
        r.nome.toLowerCase().includes(q) ||
        r.documento.toLowerCase().includes(q) ||
        (qNorm && normalizeDocumento(r.documento).includes(qNorm)) ||
        r.placaVeiculo.toLowerCase().includes(q) ||
        r.empresa.toLowerCase().includes(q)
    );
  }, [registros, historicoFiltro]);

  const hojeStr = new Date().toLocaleDateString('pt-BR');
  const totalHoje = registros.filter((r) => r.data === hojeStr).length;

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white w-full sm:max-w-xl rounded-t-3xl sm:rounded-3xl max-h-[94vh] flex flex-col shadow-2xl overflow-hidden animate-in slide-in-from-bottom sm:zoom-in-95 duration-200">
        {/* Header */}
        <div className="bg-neutral-900 text-white p-4 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-amber-500 text-neutral-950 flex items-center justify-center shrink-0">
              <Truck className="w-5 h-5 stroke-[2.2]" />
            </div>
            <div>
              <h3 className="font-bold text-base leading-tight">Cadastro Motorista</h3>
              <p className="text-xs text-neutral-400">
                Identificação por documento e registro diário de entregas
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-neutral-400 hover:text-white rounded-lg"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Abas internas do modal */}
        <div className="bg-neutral-100 p-1.5 flex gap-1.5 border-b border-neutral-200 shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('CADASTRO')}
            className={`flex-1 py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
              activeTab === 'CADASTRO'
                ? 'bg-white text-neutral-900 shadow-xs'
                : 'text-neutral-600 hover:text-neutral-900'
            }`}
          >
            <UserPlus className="w-4 h-4 text-amber-600" />
            Consultar / Cadastrar
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('HISTORICO')}
            className={`flex-1 py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all ${
              activeTab === 'HISTORICO'
                ? 'bg-white text-neutral-900 shadow-xs'
                : 'text-neutral-600 hover:text-neutral-900'
            }`}
          >
            <History className="w-4 h-4 text-blue-600" />
            Registros ({registros.length}) • Hoje: {totalHoje}
          </button>
        </div>

        {/* Conteúdo com scroll */}
        <div className="p-4 overflow-y-auto flex-1 space-y-4">
          {activeTab === 'CADASTRO' && (
            <>
              {/* BLOCO 1: CONSULTAR MOTORISTA POR DOCUMENTO */}
              <form
                onSubmit={handleConsultarDocumento}
                className="bg-amber-50/70 border border-amber-200 rounded-2xl p-3.5 space-y-2.5"
              >
                <div className="flex items-center justify-between">
                  <label className="text-xs font-extrabold text-amber-950 uppercase flex items-center gap-1.5">
                    <Search className="w-4 h-4 text-amber-600" />
                    Consultar Documento do Motorista
                  </label>
                  {(consultaDoc || motoristaEncontrado || nome) && (
                    <button
                      type="button"
                      onClick={handleLimparFormulario}
                      className="text-[11px] font-semibold text-neutral-600 hover:text-neutral-900 underline"
                    >
                      Limpar tudo
                    </button>
                  )}
                </div>

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={consultaDoc}
                    onChange={(e) => setConsultaDoc(e.target.value)}
                    placeholder="Digite CPF, RG ou CNH para identificar no banco..."
                    className="flex-1 px-3.5 py-2.5 bg-white border border-amber-300 rounded-xl text-sm font-mono focus:ring-2 focus:ring-amber-500 focus:outline-hidden"
                  />
                  <button
                    type="submit"
                    disabled={isConsultando || !consultaDoc.trim()}
                    className="px-4 py-2.5 bg-neutral-900 hover:bg-neutral-800 disabled:opacity-50 text-white rounded-xl text-xs font-bold shrink-0 flex items-center gap-1.5"
                  >
                    <Search className="w-3.5 h-3.5" />
                    {isConsultando ? 'Buscando...' : 'Consultar'}
                  </button>
                </div>

                {/* Card de motorista encontrado */}
                {motoristaEncontrado && (
                  <div className="bg-emerald-50 border border-emerald-300 rounded-xl p-3 space-y-1.5 animate-in fade-in duration-150">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-emerald-800 flex items-center gap-1.5">
                        <UserCheck className="w-4 h-4 text-emerald-600" />
                        Motorista Identificado no Banco de Dados!
                      </span>
                      <span className="text-[10px] font-bold bg-emerald-600 text-white px-2 py-0.5 rounded-full">
                        {motoristaEncontrado.totalEntregas} entrega{motoristaEncontrado.totalEntregas !== 1 ? 's' : ''}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-emerald-950 pt-1">
                      <div>
                        <span className="text-emerald-700">Nome:</span>{' '}
                        <strong>{motoristaEncontrado.nome}</strong>
                      </div>
                      <div>
                        <span className="text-emerald-700">Doc:</span>{' '}
                        <strong className="font-mono">{motoristaEncontrado.documento}</strong>
                      </div>
                      <div>
                        <span className="text-emerald-700">Placa:</span>{' '}
                        <strong className="font-mono">{motoristaEncontrado.placaVeiculo}</strong>
                      </div>
                      <div>
                        <span className="text-emerald-700">Empresa:</span>{' '}
                        <strong>{motoristaEncontrado.empresa}</strong>
                      </div>
                    </div>
                    <div className="text-[11px] text-emerald-700 pt-1 border-t border-emerald-200 flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      Última entrega: {motoristaEncontrado.ultimaEntregaData} às{' '}
                      {motoristaEncontrado.ultimaEntregaHora}
                    </div>
                  </div>
                )}

                {buscaRealizadaSemSucesso && !motoristaEncontrado && (
                  <div className="bg-white border border-amber-200 rounded-xl p-2.5 text-xs text-amber-900 font-medium">
                    Documento ainda não cadastrado. Preencha os campos abaixo para salvar este motorista no banco de dados.
                  </div>
                )}
              </form>

              {/* BLOCO 2: FORMULÁRIO DE CADASTRO / REGISTRO DA ENTREGA DO DIA */}
              <form onSubmit={handleSalvarMotorista} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-bold text-neutral-700 uppercase mb-1">
                    Nome do Motorista *
                  </label>
                  <input
                    type="text"
                    value={nome}
                    onChange={(e) => setNome(e.target.value)}
                    placeholder="Ex: Marcos Antônio da Silva"
                    className="w-full px-3.5 py-2.5 bg-neutral-50 border border-neutral-300 rounded-xl text-sm font-medium focus:bg-white focus:ring-2 focus:ring-amber-500 focus:outline-hidden"
                    required
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-neutral-700 uppercase mb-1 flex items-center gap-1">
                      <IdCard className="w-3.5 h-3.5 text-neutral-500" />
                      Documento (CPF / RG / CNH) *
                    </label>
                    <input
                      type="text"
                      value={documento}
                      onChange={(e) => setDocumento(e.target.value)}
                      placeholder="Ex: 123.456.789-00"
                      className="w-full px-3.5 py-2.5 bg-neutral-50 border border-neutral-300 rounded-xl text-sm font-mono focus:bg-white focus:ring-2 focus:ring-amber-500 focus:outline-hidden"
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-neutral-700 uppercase mb-1 flex items-center gap-1">
                      <Car className="w-3.5 h-3.5 text-neutral-500" />
                      Placa do Veículo *
                    </label>
                    <input
                      type="text"
                      value={placaVeiculo}
                      onChange={(e) => setPlacaVeiculo(e.target.value.toUpperCase())}
                      placeholder="Ex: ABC-1D23"
                      maxLength={10}
                      className="w-full px-3.5 py-2.5 bg-neutral-50 border border-neutral-300 rounded-xl text-sm font-mono uppercase focus:bg-white focus:ring-2 focus:ring-amber-500 focus:outline-hidden"
                      required
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-neutral-700 uppercase mb-1 flex items-center gap-1">
                    <Building2 className="w-3.5 h-3.5 text-neutral-500" />
                    Empresa que está entregando *
                  </label>
                  <input
                    type="text"
                    value={empresa}
                    onChange={(e) => setEmpresa(e.target.value)}
                    placeholder="Ex: Mercado Livre, Shopee, Correios, Jadlog..."
                    className="w-full px-3.5 py-2.5 bg-neutral-50 border border-neutral-300 rounded-xl text-sm font-medium focus:bg-white focus:ring-2 focus:ring-amber-500 focus:outline-hidden"
                    required
                  />
                  {/* Atalhos rápidos de empresas */}
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {EMPRESAS_MOTORISTA.map((emp) => (
                      <button
                        key={emp}
                        type="button"
                        onClick={() => setEmpresa(emp)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-all ${
                          empresa === emp
                            ? 'bg-neutral-900 text-white border-neutral-900'
                            : 'bg-neutral-50 text-neutral-700 border-neutral-200 hover:border-neutral-300'
                        }`}
                      >
                        {emp}
                      </button>
                    ))}
                  </div>
                </div>

                {errorMsg && (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{errorMsg}</span>
                  </div>
                )}

                {successMsg && (
                  <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-300 text-emerald-800 text-xs font-bold flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>{successMsg}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isSaving}
                  className="w-full py-3.5 px-5 bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-neutral-950 font-extrabold text-sm rounded-2xl shadow-md flex items-center justify-center gap-2 transition-transform active:scale-[0.98]"
                >
                  {isSaving ? (
                    <>
                      <div className="w-4 h-4 border-2 border-neutral-900 border-t-transparent rounded-full animate-spin" />
                      Salvando no Banco de Dados...
                    </>
                  ) : motoristaEncontrado ? (
                    <>
                      <UserCheck className="w-5 h-5" />
                      Confirmar Entrega Hoje (Motorista Identificado)
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-5 h-5" />
                      Salvar Motorista e Registrar Entrega Hoje
                    </>
                  )}
                </button>
              </form>
            </>
          )}

          {activeTab === 'HISTORICO' && (
            <div className="space-y-3">
              <div className="relative">
                <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400" />
                <input
                  type="text"
                  value={historicoFiltro}
                  onChange={(e) => setHistoricoFiltro(e.target.value)}
                  placeholder="Filtrar por documento, nome, placa ou empresa..."
                  className="w-full pl-10 pr-4 py-2.5 bg-neutral-100 rounded-xl text-xs text-neutral-900 placeholder-neutral-500 focus:bg-white focus:ring-2 focus:ring-amber-500 focus:outline-hidden"
                />
              </div>

              {registrosFiltrados.length === 0 ? (
                <div className="py-10 text-center bg-neutral-50 rounded-2xl border border-dashed border-neutral-300">
                  <Truck className="w-8 h-8 text-neutral-300 mx-auto mb-2" />
                  <p className="text-sm font-semibold text-neutral-700">
                    Nenhum motorista registrado ainda
                  </p>
                  <p className="text-xs text-neutral-500 mt-1">
                    Os motoristas cadastrados na aba "Consultar / Cadastrar" aparecerão aqui.
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {registrosFiltrados.map((reg) => (
                    <div
                      key={reg.id}
                      className="bg-neutral-50 border border-neutral-200 rounded-2xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-sm text-neutral-900">{reg.nome}</span>
                          <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-amber-100 text-amber-900">
                            {reg.empresa}
                          </span>
                        </div>
                        <div className="flex items-center gap-3 text-xs text-neutral-600 flex-wrap">
                          <span className="font-mono">Doc: {reg.documento}</span>
                          <span>•</span>
                          <span className="font-mono font-bold text-neutral-800">
                            Placa: {reg.placaVeiculo}
                          </span>
                        </div>
                        <div className="text-[11px] text-neutral-500 flex items-center gap-1.5">
                          <Clock className="w-3 h-3" />
                          <span>
                            {reg.data} às {reg.hora}
                          </span>
                          <span>•</span>
                          <span>Porteiro: {reg.registradoPorNome}</span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          setConsultaDoc(reg.documento);
                          setActiveTab('CADASTRO');
                        }}
                        className="px-3 py-1.5 bg-white hover:bg-neutral-100 border border-neutral-300 rounded-xl text-xs font-bold text-neutral-800 shrink-0 self-start sm:self-center"
                      >
                        Selecionar
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
