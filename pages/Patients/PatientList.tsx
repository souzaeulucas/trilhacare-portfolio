import React, { useEffect, useState } from 'react';
import { supabase } from '../../services/supabase';
import { Plus, Trash2, Search, Edit3, Check, Star, Activity, User, Copy, MessageCircle, CheckSquare, Square } from 'lucide-react';
import { copyToClipboard } from '../../utils/clipboard';
import { openWhatsApp } from '../../utils/whatsapp';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import ConfirmModal from '../../components/ConfirmModal';
import { useToast } from '../../contexts/ToastContext';
import PatientModal from '../../components/Modals/PatientModal';
import { formatPatientName } from '../../utils/formatters';
import { includesNormalized } from '../../utils/string';
import PatientWaitingBadge from '../../components/PatientWaitingBadge';

interface Patient {
    id: string;
    name: string;
    phone: string;
    cpf: string;
    condition?: 'none' | 'priority' | 'dpoc';
    is_sus?: boolean;
}

const PatientList: React.FC = () => {
    const location = useLocation() as any;
    const navigate = useNavigate();
    const { addToast } = useToast();
    const [patients, setPatients] = useState<Patient[]>([]);
    const [loading, setLoading] = useState(true);
    const [searchTerm, setSearchTerm] = useState(() => {
        const params = new URLSearchParams(window.location.search);
        return params.get('search') || '';
    });
    const [highlightedPatientId, setHighlightedPatientId] = useState<string | null>(() => {
        const params = new URLSearchParams(window.location.search);
        return params.get('highlightId') || null;
    });
    const [selectedIds, setSelectedIds] = useState<string[]>([]);
    const [currentPage, setCurrentPage] = useState(1);
    const ITEMS_PER_PAGE = 15;
    const [confirmModal, setConfirmModal] = useState<{
        isOpen: boolean;
        type: 'single' | 'bulk';
        id?: string;
    }>({ isOpen: false, type: 'single' });

    // Sincroniza busca/destaque quando navega pelo Quick Command estando ou não na página
    useEffect(() => {
        const params = new URLSearchParams(location.search);
        const urlSearch = params.get('search');
        const urlHighlight = params.get('highlightId');
        if (urlSearch !== null) {
            setSearchTerm(urlSearch);
        }
        if (urlHighlight) {
            setHighlightedPatientId(urlHighlight);
        }
    }, [location.search]);

    useEffect(() => {
        const timeoutId = setTimeout(() => {
            fetchPatients(searchTerm);
        }, 400);
        return () => clearTimeout(timeoutId);
    }, [searchTerm]);

    useEffect(() => {
        setCurrentPage(1);
    }, [searchTerm]);

    const fetchPatients = async (queryTerm = '') => {
        try {
            setLoading(true);
            let queryData: Patient[] = [];
            let queryError: any = null;
            const trimmed = queryTerm.trim();

            if (trimmed) {
                const digitsOnly = trimmed.replace(/\D/g, '');
                const looksLikeCpfOrPhone = digitsOnly.length >= 3 && /^[\d.\-/\s()]+$/.test(trimmed);

                if (looksLikeCpfOrPhone) {
                    // Formata parcialmente o CPF para encontrar registros salvos como "000.000.000-00" mesmo quando digitado só números
                    let formattedPartial = digitsOnly;
                    if (digitsOnly.length > 9) {
                        formattedPartial = `${digitsOnly.slice(0, 3)}.${digitsOnly.slice(3, 6)}.${digitsOnly.slice(6, 9)}-${digitsOnly.slice(9, 11)}`;
                    } else if (digitsOnly.length > 6) {
                        formattedPartial = `${digitsOnly.slice(0, 3)}.${digitsOnly.slice(3, 6)}.${digitsOnly.slice(6)}`;
                    } else if (digitsOnly.length > 3) {
                        formattedPartial = `${digitsOnly.slice(0, 3)}.${digitsOnly.slice(3)}`;
                    }

                    const { data, error } = await supabase
                        .from('patients')
                        .select('*')
                        .or(`cpf.ilike.%${trimmed}%,cpf.ilike.%${digitsOnly}%,cpf.ilike.%${formattedPartial}%,phone.ilike.%${trimmed}%`)
                        .order('name')
                        .limit(200);
                    queryData = data || [];
                    queryError = error;
                } else {
                    const { data, error } = await supabase
                        .rpc('search_patients', { search_term: trimmed })
                        .limit(200);
                    queryData = data || [];
                    queryError = error;
                }
            } else {
                // Paginar para não truncar em 200 registros e manter ordem alfabética completa A-Z
                let allPatients: Patient[] = [];
                let from = 0;
                const batchSize = 1000;
                while (from < 5000) {
                    const { data, error } = await supabase
                        .from('patients')
                        .select('*')
                        .order('name', { ascending: true })
                        .range(from, from + batchSize - 1);
                    if (error) {
                        queryError = error;
                        break;
                    }
                    if (!data || data.length === 0) break;
                    allPatients = allPatients.concat(data);
                    if (data.length < batchSize) break;
                    from += batchSize;
                }
                queryData = allPatients;
            }

            if (queryError) throw queryError;
            setPatients(queryData);
        } catch (error) {
            console.error('Error fetching patients:', error);
        } finally {
            setLoading(false);
        }
    };

    const handleDeleteClick = (e: React.MouseEvent, id: string) => {
        e.stopPropagation();
        setConfirmModal({ isOpen: true, type: 'single', id });
    };

    const handleBulkDeleteClick = () => {
        setConfirmModal({ isOpen: true, type: 'bulk' });
    };

    const executeDelete = async () => {
        const idsToDelete = confirmModal.type === 'bulk' ? selectedIds : [confirmModal.id!];

        if (idsToDelete.length === 0) return;

        try {
            const { error, count } = await supabase
                .from('patients')
                .delete({ count: 'exact' })
                .in('id', idsToDelete);

            if (error) throw error;

            if (count === 0) {
                addToast('Nenhum paciente foi excluído. Verifique se você tem permissão de administrador.', 'warning');
            } else {
                addToast(idsToDelete.length > 1 ? `${count} pacientes excluídos!` : 'Paciente excluído com sucesso!', 'success');
                setSelectedIds([]);
                fetchPatients(searchTerm);
            }
        } catch (error: any) {
            console.error('Error deleting patient:', error);
            const errorMessage = error.message || '';
            if (errorMessage.includes('foreign key constraint')) {
                addToast('Não é possível excluir: existem agendamentos ou planos vinculados a este paciente.', 'error');
            } else {
                addToast(`Erro ao excluir: ${errorMessage || 'Entre em contato com o suporte.'}`, 'error');
            }
        } finally {
            setConfirmModal({ isOpen: false, type: 'single' });
        }
    };

    const filteredPatients = React.useMemo(() => {
        const list = patients.filter(p => {
            if (!searchTerm.trim()) return true;
            const cleanSearchDigits = searchTerm.replace(/\D/g, '');
            const patientCpfDigits = (p.cpf || '').replace(/\D/g, '');
            const patientPhoneDigits = (p.phone || '').replace(/\D/g, '');

            return includesNormalized(p.name, searchTerm) ||
                (cleanSearchDigits.length > 0 && patientCpfDigits.includes(cleanSearchDigits)) ||
                (cleanSearchDigits.length > 0 && patientPhoneDigits.includes(cleanSearchDigits)) ||
                (p.cpf && p.cpf.includes(searchTerm.trim()));
        });
        return [...list].sort((a, b) =>
            (a.name || '').localeCompare(b.name || '', 'pt-BR', { sensitivity: 'base' })
        );
    }, [patients, searchTerm]);

    const paginatedPatients = React.useMemo(() => {
        const start = (currentPage - 1) * ITEMS_PER_PAGE;
        return filteredPatients.slice(start, start + ITEMS_PER_PAGE);
    }, [filteredPatients, currentPage]);

    const totalPages = Math.ceil(filteredPatients.length / ITEMS_PER_PAGE);

    const pageIds = React.useMemo(() => paginatedPatients.map(p => p.id), [paginatedPatients]);
    const selectedOnPageCount = React.useMemo(
        () => pageIds.filter(id => selectedIds.includes(id)).length,
        [pageIds, selectedIds]
    );
    const allOnPageSelected = pageIds.length > 0 && selectedOnPageCount === pageIds.length;

    const toggleSelectAll = () => {
        if (allOnPageSelected) {
            setSelectedIds(prev => prev.filter(id => !pageIds.includes(id)));
        } else {
            setSelectedIds(prev => Array.from(new Set([...prev, ...pageIds])));
        }
    };

    const toggleSelectPatient = (e: React.MouseEvent, id: string) => {
        e.stopPropagation();
        setSelectedIds(prev =>
            prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]
        );
    };

    const [modalConfig, setModalConfig] = useState<{
        isOpen: boolean;
        patientId?: string;
        initialData?: any;
        initialTab?: 'cadastro' | 'altas';
    }>({ isOpen: false });

    useEffect(() => {
        if (location.state?.action === 'new') {
            setModalConfig({ isOpen: true });
            navigate(location.pathname, { replace: true, state: {} });
        } else if (location.state?.openAltasForPatient) {
            const p = location.state.openAltasForPatient;
            setSearchTerm(p.name || '');
            setHighlightedPatientId(p.id || null);
            setModalConfig({
                isOpen: true,
                patientId: p.id,
                initialData: p,
                initialTab: 'altas'
            });
            navigate(location.pathname, { replace: true, state: {} });
        }
    }, [location.state, location.pathname, navigate]);

    const handleCreate = () => {
        setModalConfig({ isOpen: true });
    };

    const handleEdit = (e: React.MouseEvent, patient: Patient) => {
        e.stopPropagation();
        setModalConfig({
            isOpen: true,
            patientId: patient.id,
            initialData: patient
        });
    };

    const handleCloseModal = () => {
        setModalConfig({ isOpen: false });
        fetchPatients(searchTerm);
    };

    return (
        <div className="animate-in fade-in duration-500 pb-8">
            <div className="glass-panel p-5 rounded-3xl flex flex-col md:flex-row md:items-center justify-between gap-4 mb-5 relative overflow-hidden">
                <div className="absolute -right-12 -top-12 w-44 h-44 rounded-full bg-gradient-to-br from-teal-400/15 to-indigo-400/15 blur-2xl pointer-events-none" />
                <div className="relative z-10">
                    <h1 className="text-xl md:text-2xl font-extrabold text-slate-900 tracking-tight">Pacientes</h1>
                    <p className="text-slate-500 text-xs md:text-sm font-medium">Gerencie o cadastro e histórico dos pacientes</p>
                </div>
                <button
                    onClick={handleCreate}
                    className="relative z-10 flex items-center justify-center gap-2 bg-gradient-to-r from-slate-900 to-slate-800 hover:from-teal-600 hover:to-emerald-600 text-white px-5 py-2.5 rounded-2xl font-bold text-xs uppercase tracking-wider shadow-lg shadow-slate-900/15 active:scale-95 transition-all cursor-pointer border border-white/15"
                >
                    <Plus size={16} />
                    Cadastrar Paciente
                </button>
            </div>

            <div className="glass-panel rounded-3xl overflow-hidden">
                <div className="p-4 md:p-5 border-b border-white/60 flex flex-col md:flex-row gap-4 items-center justify-between bg-white/40">
                    <div className="relative w-full md:max-w-md">
                        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={17} />
                        <input
                            type="text"
                            placeholder="Buscar por nome ou CPF (com ou sem pontuação)..."
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            className="w-full pl-10 pr-4 py-2.5 bg-white border border-slate-200/80 rounded-xl focus:border-teal-500 outline-none transition-all font-semibold text-slate-700 text-xs shadow-2xs"
                        />
                    </div>

                    <div className="flex flex-wrap items-center gap-3 w-full md:w-auto justify-between md:justify-end">
                        {!loading && paginatedPatients.length > 0 && (
                            <button
                                onClick={toggleSelectAll}
                                className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white/75 hover:bg-white border border-slate-200/70 text-[10px] font-bold text-slate-600 hover:text-teal-700 uppercase tracking-wider transition-all cursor-pointer"
                                title="Seleciona todos os pacientes visíveis nesta página"
                            >
                                {allOnPageSelected ? <CheckSquare size={15} className="text-teal-600" /> : <Square size={15} className="text-slate-400" />}
                                Selecionar todos da página ({selectedOnPageCount} / {paginatedPatients.length})
                            </button>
                        )}

                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 bg-white/60 px-2.5 py-1.5 rounded-lg border border-white/80">
                            Exibindo {paginatedPatients.length} de {filteredPatients.length}
                        </span>

                        {selectedIds.length > 0 && (
                            <div className="flex items-center gap-2.5 animate-in zoom-in duration-200">
                                <button
                                    onClick={handleBulkDeleteClick}
                                    className="flex items-center justify-center gap-1.5 bg-rose-50 text-rose-600 px-4 py-2 rounded-xl font-bold text-[11px] uppercase tracking-wider hover:bg-rose-100 transition-all border border-rose-200 cursor-pointer"
                                >
                                    <Trash2 size={14} />
                                    Excluir ({selectedIds.length})
                                </button>
                            </div>
                        )}
                    </div>
                </div>

                {loading ? (
                    <div className="p-20 text-center">
                        <div className="inline-block animate-spin rounded-full h-10 w-10 border-[3px] border-slate-200 border-t-teal-600 mb-4" />
                        <p className="text-slate-400 font-bold uppercase tracking-widest text-xs">Carregando Pacientes...</p>
                    </div>
                ) : filteredPatients.length === 0 ? (
                    <div className="p-16 text-center">
                        <div className="bg-white/80 w-16 h-16 rounded-2xl flex items-center justify-center mx-auto mb-4 text-slate-300 border border-slate-200/60">
                            <Search size={32} />
                        </div>
                        <h3 className="text-lg font-extrabold text-slate-800 mb-1">Nenhum paciente encontrado</h3>
                        <p className="text-slate-500 text-xs font-medium">
                            {searchTerm ? 'Tente buscar por nome ou CPF (com ou sem pontuação).' : 'Comece cadastrando seu primeiro paciente.'}
                        </p>
                    </div>
                ) : (
                    <div className="overflow-x-auto no-scrollbar">
                        <table className="w-full text-left border-collapse">
                            <thead>
                                <tr className="bg-white/50 border-b border-slate-200/60">
                                    <th className="pl-6 pr-3 py-4 w-10">
                                        <button
                                            onClick={toggleSelectAll}
                                            title={`Selecionar todos os ${paginatedPatients.length} pacientes desta página`}
                                            className={`w-5 h-5 rounded-md border-2 transition-all flex items-center justify-center cursor-pointer ${allOnPageSelected
                                                ? 'bg-teal-600 border-teal-600 text-white'
                                                : 'bg-white border-slate-300 hover:border-teal-400'
                                                }`}
                                        >
                                            {allOnPageSelected && <Check size={12} strokeWidth={4} />}
                                        </button>
                                    </th>
                                    <th className="px-4 py-4 text-[10px] font-bold text-slate-400 uppercase tracking-[0.16em]">Nome do Paciente</th>
                                    <th className="px-4 py-4 text-[10px] font-bold text-slate-400 uppercase tracking-[0.16em]">CPF</th>
                                    <th className="px-4 py-4 text-[10px] font-bold text-slate-400 uppercase tracking-[0.16em]">Telefone de Contato</th>
                                    <th className="px-6 py-4 text-[10px] font-bold text-slate-400 uppercase tracking-[0.16em] text-right">Ações</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200/45">
                                {paginatedPatients.map((patient) => (
                                    <tr
                                        key={patient.id}
                                        onClick={(e) => handleEdit(e, patient)}
                                        className={`group cursor-pointer transition-colors ${highlightedPatientId === patient.id
                                            ? 'bg-teal-50/85 ring-2 ring-inset ring-teal-400/70'
                                            : selectedIds.includes(patient.id)
                                                ? 'bg-teal-50/60'
                                                : patient.condition === 'priority'
                                                    ? 'bg-amber-50/40 hover:bg-amber-50/75'
                                                    : patient.condition === 'dpoc'
                                                        ? 'bg-indigo-50/40 hover:bg-indigo-50/75'
                                                        : 'hover:bg-white/75'
                                            }`}
                                    >
                                        <td className="pl-6 pr-3 py-3.5" onClick={(e) => e.stopPropagation()}>
                                            <button
                                                onClick={(e) => toggleSelectPatient(e, patient.id)}
                                                className={`w-5 h-5 rounded-md border-2 transition-all flex items-center justify-center cursor-pointer ${selectedIds.includes(patient.id)
                                                    ? 'bg-teal-600 border-teal-600 text-white'
                                                    : 'bg-white border-slate-300 group-hover:border-teal-400'
                                                    }`}
                                            >
                                                {selectedIds.includes(patient.id) && <Check size={12} strokeWidth={4} />}
                                            </button>
                                        </td>
                                        <td className="px-4 py-3.5">
                                            <div className="flex flex-col">
                                                <div className="flex items-center flex-wrap gap-1.5">
                                                    <span className="font-bold text-slate-800 text-sm group-hover:text-teal-700 transition-colors">
                                                        {formatPatientName(patient.name)}
                                                    </span>
                                                    {patient.condition === 'priority' && (
                                                        <span className="flex items-center gap-1 bg-amber-100/80 text-amber-700 px-1.5 py-0.5 rounded text-[8.5px] font-bold uppercase tracking-wider border border-amber-200">
                                                            <Star size={8} fill="currentColor" />
                                                            Prioridade
                                                        </span>
                                                    )}
                                                    {patient.condition === 'dpoc' && (
                                                        <span className="flex items-center gap-1 bg-indigo-100/80 text-indigo-700 px-1.5 py-0.5 rounded text-[8.5px] font-bold uppercase tracking-wider border border-indigo-200">
                                                            <Activity size={8} />
                                                            DPOC
                                                        </span>
                                                    )}
                                                    {patient.is_sus && (
                                                        <span className="flex items-center gap-1 bg-blue-600 text-white px-1.5 py-0.5 rounded text-[8.5px] font-bold uppercase tracking-wider">
                                                            SUS
                                                        </span>
                                                    )}
                                                    <PatientWaitingBadge patientId={patient.id} patientName={patient.name} />
                                                </div>
                                                <span className="text-[10px] text-slate-400 font-semibold block md:hidden">{patient.cpf}</span>
                                            </div>
                                        </td>
                                        <td className="px-4 py-3.5">
                                            <div className="flex items-center gap-1.5 group/cpf">
                                                <span className="text-xs font-semibold text-slate-600 bg-white/80 px-2.5 py-1 rounded-lg border border-slate-200/70">
                                                    {patient.cpf || 'NÃO INFORMADO'}
                                                </span>
                                                {patient.cpf && (
                                                    <button
                                                        onClick={(e) => { e.stopPropagation(); copyToClipboard(patient.cpf, 'CPF', addToast); }}
                                                        className="opacity-70 group-hover/cpf:opacity-100 p-1 hover:bg-white rounded-md text-slate-400 hover:text-indigo-600 transition-all cursor-pointer"
                                                        title="Copiar CPF"
                                                    >
                                                        <Copy size={12} />
                                                    </button>
                                                )}
                                            </div>
                                        </td>
                                        <td className="px-4 py-3.5">
                                            <div className="flex items-center gap-2 group/phone">
                                                <span className="text-xs font-semibold text-slate-600 flex items-center gap-1.5">
                                                    <div className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                                                    {patient.phone || '-'}
                                                </span>
                                                {patient.phone && (
                                                    <div className="flex items-center gap-0.5 transition-all">
                                                        <button
                                                            onClick={(e) => { e.stopPropagation(); copyToClipboard(patient.phone, 'Telefone', addToast); }}
                                                            className="p-1 hover:bg-white rounded-md text-slate-400 hover:text-indigo-600 transition-all cursor-pointer"
                                                            title="Copiar Telefone"
                                                        >
                                                            <Copy size={12} />
                                                        </button>
                                                        <button
                                                            onClick={(e) => { e.stopPropagation(); openWhatsApp(patient.phone); }}
                                                            className="p-1 hover:bg-emerald-50 rounded-md text-emerald-500 hover:text-emerald-600 transition-all cursor-pointer"
                                                            title="Abrir WhatsApp"
                                                        >
                                                            <MessageCircle size={14} />
                                                        </button>
                                                    </div>
                                                )}
                                            </div>
                                        </td>
                                        <td className="px-6 py-3.5 text-right" onClick={(e) => e.stopPropagation()}>
                                            <div className="flex items-center justify-end gap-1">
                                                <button
                                                    onClick={(e) => handleEdit(e, patient)}
                                                    className="text-slate-400 hover:text-teal-600 p-2 rounded-xl hover:bg-teal-50/90 transition-all cursor-pointer"
                                                    title="Editar"
                                                >
                                                    <Edit3 size={16} />
                                                </button>
                                                <button
                                                    onClick={(e) => handleDeleteClick(e, patient.id)}
                                                    className="text-slate-400 hover:text-rose-600 p-2 rounded-xl hover:bg-rose-50/90 transition-all cursor-pointer"
                                                    title="Excluir"
                                                >
                                                    <Trash2 size={16} />
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>

            {/* Pagination Controls */}
            {!loading && filteredPatients.length > ITEMS_PER_PAGE && (
                <div className="mt-5 flex items-center justify-between glass-panel px-5 py-3.5 rounded-2xl">
                    <div className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                        Página {currentPage} de {totalPages} • {filteredPatients.length} pacientes
                    </div>
                    <div className="flex items-center gap-2">
                        <button
                            onClick={() => setCurrentPage(prev => Math.max(prev - 1, 1))}
                            disabled={currentPage === 1}
                            className="px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-wider border border-slate-200/80 bg-white/80 hover:bg-white text-slate-600 disabled:opacity-40 disabled:cursor-not-allowed transition-all cursor-pointer"
                        >
                            Anterior
                        </button>
                        <button
                            onClick={() => setCurrentPage(prev => Math.min(prev + 1, totalPages))}
                            disabled={currentPage === totalPages}
                            className="px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-wider bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed shadow-sm active:scale-95 transition-all cursor-pointer"
                        >
                            Próximo
                        </button>
                    </div>
                </div>
            )}

            <ConfirmModal
                isOpen={confirmModal.isOpen}
                onClose={() => setConfirmModal({ isOpen: false, type: 'single' })}
                onConfirm={executeDelete}
                title={confirmModal.type === 'bulk' ? 'Excluir Pacientes' : 'Excluir Paciente'}
                message={
                    confirmModal.type === 'bulk'
                        ? `Tem certeza que deseja excluir os ${selectedIds.length} pacientes selecionados? Esta ação é irreversível.`
                        : "Tem certeza que deseja excluir este paciente? Esta ação é irreversível."
                }
                type="danger"
            />

            <PatientModal
                isOpen={modalConfig.isOpen}
                onClose={handleCloseModal}
                patientId={modalConfig.patientId}
                initialData={modalConfig.initialData}
                initialTab={modalConfig.initialTab}
            />
        </div>
    );
};

export default PatientList;
