import React, { useState, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { supabase, MOCK_ESPECIALIDADES as specialties, MOCK_MEDICOS as doctors } from '../../services/supabase';
import { useToast } from '../../contexts/ToastContext';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { User, Calendar, Clock, CheckCircle2, XCircle, AlertCircle, Search, Activity, Plus, Save, X, Trash2, Edit3, SlidersHorizontal } from 'lucide-react';
import Portal from '../../components/Portal';
import ModernDatePicker from '../../components/ui/ModernDatePicker';
import PatientSearchSelect from '../../components/ui/PatientSearchSelect';
import ModernDoctorSelect from '../../components/ui/ModernDoctorSelect';
import ConfirmModal from '../../components/ConfirmModal';
import SearchableSelect from '../../components/ui/SearchableSelect';
import { normalizeString, includesNormalized } from '../../utils/string';

interface AttendanceAppointment {
    id: string;
    date: string;
    status: string;
    type: string;
    patient_id: string;
    patients: {
        name: string;
        phone: string;
        is_blocked: boolean;
        unexcused_absences: number;
    };
    specialty: {
        name: string;
        id: string;
    };
    doctors: {
        name: string;
        id: string;
        specialty_id: string;
    };
    treatment_plans?: {
        is_sus: boolean;
    };
}

const AttendanceManagement: React.FC = () => {
    const { addToast } = useToast();
    const location = useLocation() as any;
    const navigate = useNavigate();
    const [appointments, setAppointments] = useState<AttendanceAppointment[]>([]);
    const [loading, setLoading] = useState(true);

    // Filter State
    const [patientSearch, setPatientSearch] = useState('');
    const [selectedDoctorId, setSelectedDoctorId] = useState('');
    const [selectedSpecialtyId, setSelectedSpecialtyId] = useState('');
    const [showOnlyBlocked, setShowOnlyBlocked] = useState(false);

    const [showManualModal, setShowManualModal] = useState(false);
    const [manualLoading, setManualLoading] = useState(false);
    const [dbSpecialties, setDbSpecialties] = useState<any[]>([]);
    const [dbDoctors, setDbDoctors] = useState<any[]>([]);
    const [editingAptId, setEditingAptId] = useState<string | null>(null);

    // Initial state for manual form
    const initialManualForm = {
        patientId: '' as string | null,
        patientName: '',
        cpf: '',
        phone: '',
        date: new Date().toISOString().split('T')[0],
        doctorId: '',
        specialty: '',
        notes: '[SISTEMA] Falta registrada manualmente'
    };
    const [manualForm, setManualForm] = useState(initialManualForm);
    const [doctorSearch, setDoctorSearch] = useState('');
    const [isDocOpen, setIsDocOpen] = useState(false);
    const [activeDocIdx, setActiveDocIdx] = useState(-1);

    const formatCPF = (value: string) => {
        const v = value.replace(/\D/g, '').slice(0, 11);
        return v
            .replace(/(\d{3})(\d)/, '$1.$2')
            .replace(/(\d{3})(\d)/, '$1.$2')
            .replace(/(\d{3})(\d{1,2})/, '$1-$2')
            .replace(/(-\d{2})\d+?$/, '$1');
    };

    const formatPhone = (value: string) => {
        const v = value.replace(/\D/g, '').slice(0, 11);

        if (v.length > 10) {
            return v.replace(/^(\d\d)(\d{5})(\d{4}).*/, '($1) $2-$3');
        } else if (v.length > 5) {
            return v.replace(/^(\d\d)(\d{4})(\d{0,4}).*/, '($1) $2-$3');
        } else if (v.length > 2) {
            return v.replace(/^(\d\d)(\d{0,5}).*/, '($1) $2');
        } else {
            return v.replace(/^(\d*)/, '($1');
        }
    };

    const fetchMetadata = async () => {
        try {
            const { data: sData } = await supabase.from('specialties').select('*');
            const { data: dData } = await supabase.from('doctors').select('*, specialties!specialty_id(name)');

            if (sData) setDbSpecialties(sData);
            if (dData) setDbDoctors(dData);
        } catch (error) {
            console.error('Metadata fetch error:', error);
        }
    };

    const fetchTodayAppointments = async () => {
        try {
            setLoading(true);

            const { data, error } = await supabase
                .from('appointments')
                .select(`
                    *,
                    patients (name, phone, is_blocked, unexcused_absences, cpf),
                    specialty:specialties!specialty_id (name, id),
                    doctors:doctors!doctor_id (name, id),
                    treatment_plans (is_sus)
                `).is('deleted_at', null)
                .in('status', ['absent', 'absent_justified']) // Remove 'missed' and 'cancelled' to keep it manual/medical
                .order('date', { ascending: false });

            if (error) throw error;
            setAppointments(data as any || []);
        } catch (error: any) {
            console.error('Error fetching attendance:', error);
            const errorDetails = error.message || error.details || JSON.stringify(error);
            addToast(`Falha no Controle de Faltas: ${errorDetails}`, 'error');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchTodayAppointments();
        fetchMetadata();
    }, []);

    // Handle Escape key to close modal
    useEffect(() => {
        const handleEsc = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setShowManualModal(false);
        };
        window.addEventListener('keydown', handleEsc);
        return () => window.removeEventListener('keydown', handleEsc);
    }, []);

    const handleUpdateStatus = async (appointmentId: string, newStatus: string) => {
        try {
            const { error } = await supabase
                .from('appointments')
                .update({ status: newStatus })
                .eq('id', appointmentId);

            if (error) throw error;

            // Update local state
            setAppointments(prev => prev.map(apt =>
                apt.id === appointmentId ? { ...apt, status: newStatus } : apt
            ));

            let message = 'Presença confirmada!';
            if (newStatus === 'absent') message = 'Falta registrada (computada no limite).';
            if (newStatus === 'absent_justified') message = 'Falta justificada registrada.';

            addToast(message, 'success');

            // Re-fetch to see updated patient block status if it was a final strike
            if (newStatus === 'absent') {
                setTimeout(fetchTodayAppointments, 500);
            }
        } catch (error: any) {
            addToast(`Erro ao atualizar: ${error.message}`, 'error');
        }
    };

    const handleToggleType = async (appointmentId: string, currentType: string) => {
        try {
            const newType = currentType === 'Sessão' ? 'Avaliação' : 'Sessão';
            const { error } = await supabase
                .from('appointments')
                .update({ type: newType })
                .eq('id', appointmentId);

            if (error) throw error;

            setAppointments(prev => prev.map(apt =>
                apt.id === appointmentId ? { ...apt, type: newType } : apt
            ));
            addToast(`Alterado para ${newType}!`, 'success');
        } catch (error: any) {
            addToast(`Erro ao alterar tipo: ${error.message}`, 'error');
        }
    };

    const [deleteModal, setDeleteModal] = useState({ isOpen: false, id: '', type: '' });

    const handleDelete = (id: string, type: string) => {
        setDeleteModal({ isOpen: true, id, type });
    };

    const executeDelete = async () => {
        try {
            const { error } = await supabase
                .from('appointments')
                .update({ deleted_at: new Date().toISOString() })
                .eq('id', deleteModal.id);

            if (error) throw error;

            setAppointments(prev => prev.filter(a => a.id !== deleteModal.id));
            addToast('Registro excluído com sucesso.', 'success');
        } catch (error: any) {
            addToast(`Erro ao excluir: ${error.message}`, 'error');
        } finally {
            setDeleteModal({ isOpen: false, id: '', type: '' });
        }
    };

    const handleEdit = (apt: AttendanceAppointment) => {
        setEditingAptId(apt.id);
        const doc = dbDoctors.find(d => d.id === apt.doctors?.id);
        setManualForm({
            patientId: apt.patient_id,
            patientName: apt.patients?.name || '',
            cpf: (apt.patients as any).cpf || '',
            phone: apt.patients?.phone || '',
            date: apt.date.split('T')[0],
            doctorId: apt.doctors?.id || '',
            specialty: apt.specialty?.name || doc?.specialties?.name || '',
            notes: (apt as any).notes || '[SISTEMA] Falta registrada manualmente'
        });
        setDoctorSearch(apt.doctors?.name || '');
        setShowManualModal(true);
    };

    const handleManualSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setManualLoading(true);

        try {
            if (!manualForm.patientName.trim()) {
                addToast('Informe o nome do paciente.', 'error');
                setManualLoading(false);
                return;
            }

            let patientId = manualForm.patientId;
            const cleanCPF = manualForm.cpf.replace(/\D/g, '');

            // 1. Check for patient ONLY if we don't have patientId from autocomplete
            if (!patientId && cleanCPF) {
                const { data: cpfResults } = await supabase
                    .from('patients')
                    .select('id, is_blocked').is('deleted_at', null)
                    .or(`cpf.eq.${manualForm.cpf},cpf.eq.${cleanCPF}`)
                    .maybeSingle();

                if (cpfResults) {
                    if (cpfResults.is_blocked) {
                        addToast('Este paciente já está bloqueado por limite de faltas.', 'error');
                        setManualLoading(false);
                        return;
                    }
                    patientId = cpfResults.id;
                }
            }

            if (!patientId) {
                const broadNameSearch = manualForm.patientName.trim();

                const { data: nameResults } = await supabase
                    .rpc('search_patients', { search_term: broadNameSearch })
                    .select('id, name, is_blocked, phone');

                if (Array.isArray(nameResults) && nameResults.length > 0) {
                    // Refine with strict normalized check in JS
                    const matchedPatient = nameResults.find((p: any) =>
                        normalizeString(p.name) === normalizeString(manualForm.patientName.trim()) &&
                        (!manualForm.phone || normalizeString(p.phone) === normalizeString(manualForm.phone))
                    );

                    if (matchedPatient) {
                        if (matchedPatient.is_blocked) {
                            addToast('Este paciente já está bloqueado por limite de faltas.', 'error');
                            setManualLoading(false);
                            return;
                        }
                        patientId = matchedPatient.id;
                    }
                }
            }

            // 2. Create patient if doesn't exist
            if (!patientId) {
                const { data: newPatient, error: pError } = await supabase
                    .from('patients')
                    .insert([{
                        name: manualForm.patientName,
                        cpf: manualForm.cpf,
                        phone: manualForm.phone
                    }])
                    .select().single();
                if (pError) throw pError;
                patientId = newPatient.id;
            }

            // 3. Create 'absent' appointment
            const effectiveDoctors = dbDoctors.length > 0 ? dbDoctors : doctors;
            const doctor = effectiveDoctors.find((d: any) => d.id === manualForm.doctorId);
            const doctorSpecId = doctor?.specialty_id || doctor?.especialidade_id;

            if (editingAptId) {
                const { error: aError } = await supabase
                    .from('appointments')
                    .update({
                        patient_id: patientId,
                        doctor_id: manualForm.doctorId,
                        specialty_id: doctorSpecId,
                        date: new Date(manualForm.date + 'T12:00:00').toISOString(),
                        notes: manualForm.notes
                    })
                    .eq('id', editingAptId);

                if (aError) throw aError;
                addToast('Registro atualizado com sucesso!', 'success');
            } else {
                const { error: aError } = await supabase
                    .from('appointments')
                    .insert([{
                        patient_id: patientId,
                        doctor_id: manualForm.doctorId,
                        specialty_id: doctorSpecId,
                        date: new Date(manualForm.date + 'T12:00:00').toISOString(),
                        type: 'Retorno',
                        status: 'absent',
                        notes: manualForm.notes || '[SISTEMA] Falta registrada manualmente'
                    }]);

                if (aError) throw aError;
                addToast('Falta registrada e strike computado!', 'success');
            }

            setShowManualModal(false);
            setManualForm(initialManualForm);
            setEditingAptId(null);
            setDoctorSearch('');
            fetchTodayAppointments();
        } catch (error: any) {
            console.error('Manual error:', error);
            addToast(`Erro ao registrar falta: ${error.message}`, 'error');
        } finally {
            setManualLoading(false);
        }
    };

    // Prepare Options for Selects
    const doctorOptions = (dbDoctors.length > 0 ? dbDoctors : doctors).map((d: any) => ({
        value: d.id,
        label: d.name
    }));

    const specialtyOptions = (dbSpecialties.length > 0 ? dbSpecialties : specialties).map((s: any) => ({
        value: s.id,
        label: s.name
    }));

    useEffect(() => {
        if (location.state?.action === 'manual-absence' && location.state?.prefilledPatient) {
            const p = location.state.prefilledPatient;
            setEditingAptId(null);
            setManualForm({
                patientId: p.id || null,
                patientName: p.name || '',
                cpf: p.cpf || '',
                phone: p.phone || '',
                date: new Date().toISOString().split('T')[0],
                doctorId: '',
                specialty: '',
                notes: '[SISTEMA] Falta registrada manualmente'
            });
            setShowManualModal(true);
            navigate(location.pathname, { replace: true, state: {} });
        }
    }, [location.state, location.pathname, navigate]);

    // Search and Pagination State
    const [currentPage, setCurrentPage] = useState(1);
    const ITEMS_PER_PAGE = 16;

    // Reset page when search changes
    useEffect(() => {
        setCurrentPage(1);
    }, [patientSearch, selectedDoctorId, selectedSpecialtyId, showOnlyBlocked]);

    const filteredAppointments = appointments.filter(apt => {
        const matchesPatient = includesNormalized(apt.patients?.name || '', patientSearch);

        const matchesDoctor = selectedDoctorId
            ? (apt.doctors?.id === selectedDoctorId)
            : true;

        const matchesSpecialty = selectedSpecialtyId
            ? (apt.specialty?.id === selectedSpecialtyId)
            : true;

        const specialtyId = apt.specialty?.id || 'no-spec';
        const sameSpecialtyAbsences = appointments.filter(a => 
            a.patient_id === apt.patient_id && 
            (a.specialty?.id || 'no-spec') === specialtyId &&
            a.status === 'absent'
        );
        const isBlocked = sameSpecialtyAbsences.length >= 2;

        const matchesBlocked = showOnlyBlocked ? isBlocked : true;

        return matchesPatient && matchesDoctor && matchesSpecialty && matchesBlocked;
    });

    // Pagination Logic
    // Grouping Logic
    const groupedGroups: { [key: string]: any } = {};

    filteredAppointments.forEach(apt => {
        const key = `${apt.patient_id}-${apt.specialty?.id || 'no-spec'}`;
        if (!groupedGroups[key]) {
            groupedGroups[key] = {
                patientId: apt.patient_id,
                patient: apt.patients,
                specialty: apt.specialty,
                doctor: apt.doctors, // Show first doctor as reference
                absences: [],
                is_sus: apt.treatment_plans?.is_sus
            };
        }
        groupedGroups[key].absences.push(apt);
    });

    const groupedList = Object.values(groupedGroups);

    // Pagination Logic for grouped list
    const totalPages = Math.ceil(groupedList.length / ITEMS_PER_PAGE);

    const paginatedGroups = groupedList.slice(
        (currentPage - 1) * ITEMS_PER_PAGE,
        currentPage * ITEMS_PER_PAGE
    );

    return (
        <div className="w-full pb-8">
            <div className="glass-panel p-5 md:p-6 rounded-3xl mb-6 flex flex-col gap-5 relative z-40">
                <div className="absolute inset-0 rounded-3xl overflow-hidden pointer-events-none">
                    <div className="absolute -right-12 -top-12 w-48 h-48 rounded-full bg-gradient-to-br from-rose-400/10 to-indigo-400/15 blur-2xl" />
                </div>
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 relative z-10">
                    <div>
                        <h1 className="text-xl md:text-2xl font-extrabold text-slate-900 tracking-tight">Controle de Faltas</h1>
                        <p className="text-slate-500 text-xs md:text-sm font-medium">Gestão de presença e limite de faltas por paciente</p>
                    </div>

                    <button
                        onClick={() => {
                            setEditingAptId(null);
                            setManualForm(initialManualForm);
                            setDoctorSearch('');
                            setShowManualModal(true);
                        }}
                        className="bg-gradient-to-r from-indigo-600 to-blue-600 text-white px-5 py-2.5 rounded-2xl font-bold text-xs uppercase tracking-wider flex items-center gap-2 hover:from-indigo-500 hover:to-blue-500 transition-all shadow-md shadow-indigo-500/25 cursor-pointer border border-white/20"
                    >
                        <Plus size={16} />
                        Registrar Falta
                    </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 relative z-30">
                    <div className="relative group">
                        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-indigo-500 transition-colors" size={16} />
                        <input
                            type="text"
                            placeholder="Buscar paciente..."
                            className="pl-10 pr-4 py-2.5 bg-white/80 border border-slate-200/80 focus:border-indigo-500 focus:bg-white rounded-xl outline-none font-semibold text-slate-700 transition-all text-xs w-full"
                            value={patientSearch}
                            onChange={(e) => setPatientSearch(e.target.value)}
                        />
                    </div>

                    <SearchableSelect
                        options={doctorOptions}
                        value={selectedDoctorId}
                        onChange={setSelectedDoctorId}
                        onClear={() => setSelectedDoctorId('')}
                        placeholder="Filtrar por Médico..."
                    />

                    <SearchableSelect
                        options={specialtyOptions}
                        value={selectedSpecialtyId}
                        onChange={setSelectedSpecialtyId}
                        onClear={() => setSelectedSpecialtyId('')}
                        placeholder="Filtrar por Especialidade..."
                    />
                </div>

                <div className="flex items-center justify-end relative z-10">
                    <button
                        onClick={() => setShowOnlyBlocked(!showOnlyBlocked)}
                        className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-[10px] font-bold uppercase tracking-wider transition-all border cursor-pointer ${showOnlyBlocked
                            ? 'bg-gradient-to-r from-rose-600 to-rose-500 text-white border-rose-600 shadow-md shadow-rose-500/25'
                            : 'bg-white/75 text-slate-500 border-slate-200/80 hover:border-rose-300 hover:text-rose-600'
                            }`}
                    >
                        {showOnlyBlocked ? <XCircle size={13} /> : <SlidersHorizontal size={13} />}
                        {showOnlyBlocked ? 'Ver Todos' : 'Ver Apenas Bloqueados'}
                    </button>
                </div>
            </div>

            {loading ? (
                <div className="py-20 text-center">
                    <div className="w-10 h-10 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
                    <p className="text-slate-400 text-xs font-bold uppercase tracking-widest">Sincronizando agendamentos...</p>
                </div>
            ) : filteredAppointments.length === 0 ? (
                <div className="glass-panel rounded-3xl p-16 text-center">
                    <Calendar size={42} className="text-slate-300 mx-auto mb-4" />
                    <h3 className="text-slate-900 font-extrabold text-lg mb-1">Nenhum agendamento encontrado</h3>
                    <p className="text-slate-400 text-xs font-medium">Tente buscar por outro termo ou registre uma falta.</p>
                </div>
            ) : (
                <>
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 relative z-10">
                        {paginatedGroups.map((group: any) => {
                            const mainApt = group.absences[0];
                            const lastAbsence = group.absences[0]; // Already ordered by date desc in query
                            const unexcusedCount = group.absences.filter((a: any) => a.status === 'absent').length;

                            return (
                                <div
                                    key={`${group.patientId}-${group.specialty?.id}`}
                                    onMouseMove={(e) => {
                                        const rect = e.currentTarget.getBoundingClientRect();
                                        e.currentTarget.style.setProperty('--mx', `${e.clientX - rect.left}px`);
                                        e.currentTarget.style.setProperty('--my', `${e.clientY - rect.top}px`);
                                    }}
                                    className={`glass-spotlight glass-card glass-card-hover rounded-2xl p-5 flex items-center justify-between gap-4 relative overflow-hidden ${unexcusedCount >= 2 ? 'border-l-[4px] border-l-rose-500 bg-rose-50/35' : ''}`}
                                >
                                    <div className="flex items-center gap-4 min-w-0">
                                        <div className="lumen-absence-avatar w-12 h-12 rounded-2xl flex items-center justify-center shrink-0">
                                            <User size={22} />
                                        </div>
                                        <div className="min-w-0">
                                            <h3 className="font-extrabold text-slate-900 text-[15px] leading-tight truncate">{group.patient?.name || 'Paciente Desconhecido'}</h3>
                                            <div className="flex flex-wrap items-center gap-1.5 mt-1">
                                                <span className="text-[9.5px] text-slate-500 font-medium">
                                                    Última: {format(new Date(lastAbsence.date), 'dd/MM/yyyy')}
                                                </span>
                                                <span className="text-[8.5px] text-teal-700 bg-teal-50/75 border border-teal-200/50 px-1.5 py-0.5 rounded font-semibold uppercase tracking-wider truncate">
                                                    {group.specialty?.name || 'Sem Especialidade'}
                                                </span>
                                                {group.is_sus && (
                                                    <span className="bg-teal-100/75 text-teal-700 px-1.5 py-0.5 rounded text-[8px] font-semibold uppercase tracking-wider border border-teal-200/70">SUS</span>
                                                )}
                                            </div>

                                            <div className="flex flex-wrap gap-1.5 mt-2">
                                                {unexcusedCount > 0 && (
                                                    <div className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[8.5px] font-bold uppercase tracking-wider ${unexcusedCount >= 2 ? 'lumen-urgent-pill bg-rose-600 text-white shadow-xs' : 'bg-amber-100/90 text-amber-700 border border-amber-200/70'}`}>
                                                        <AlertCircle size={9} />
                                                        {unexcusedCount} Falta{unexcusedCount > 1 ? 's' : ''}
                                                    </div>
                                                )}
                                                {unexcusedCount >= 2 && (
                                                    <div className="lumen-urgent-pill inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-600 text-white text-[8.5px] font-bold uppercase tracking-wider shadow-xs">
                                                        <XCircle size={9} />
                                                        BLOQUEADO
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    </div>

                                    <div className="flex items-center gap-1 shrink-0">
                                        <button
                                            onClick={() => handleEdit(mainApt)}
                                            className="p-2.5 text-slate-400 hover:text-teal-600 hover:bg-teal-50/90 rounded-xl transition-all cursor-pointer"
                                            title="Gerenciar Faltas"
                                        >
                                            <Edit3 size={17} />
                                        </button>
                                        <button
                                            onClick={() => handleDelete(mainApt.id, mainApt.type)}
                                            className="p-2.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50/90 rounded-xl transition-all cursor-pointer"
                                            title="Excluir Última"
                                        >
                                            <Trash2 size={17} />
                                        </button>
                                    </div>
                                </div>
                            );
                        })}
                    </div>

                    {/* Pagination Controls */}
                    {groupedList.length > ITEMS_PER_PAGE && (
                        <div className="flex items-center justify-between glass-panel px-5 py-3.5 rounded-2xl mt-6">
                            <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                                Página {currentPage} de {totalPages}
                            </span>
                            <div className="flex items-center gap-2">
                                <button
                                    onClick={() => setCurrentPage(prev => Math.max(prev - 1, 1))}
                                    disabled={currentPage === 1}
                                    className="px-4 py-2 bg-white/80 hover:bg-white border border-slate-200/80 rounded-xl text-slate-600 font-bold text-xs uppercase tracking-wider disabled:opacity-40 disabled:cursor-not-allowed transition-all cursor-pointer"
                                >
                                    Anterior
                                </button>
                                <button
                                    onClick={() => setCurrentPage(prev => Math.min(prev + 1, totalPages))}
                                    disabled={currentPage === totalPages}
                                    className="px-4 py-2 bg-slate-900 hover:bg-slate-800 rounded-xl text-white font-bold text-xs uppercase tracking-wider disabled:opacity-40 disabled:cursor-not-allowed transition-all cursor-pointer"
                                >
                                    Próxima
                                </button>
                            </div>
                        </div>
                    )}
                </>
            )}

            <ConfirmModal
                isOpen={deleteModal.isOpen}
                onClose={() => setDeleteModal({ isOpen: false, id: '', type: '' })}
                onConfirm={executeDelete}
                title="Excluir Registro de Presença"
                message="Tem certeza que deseja excluir este registro? A ação não pode ser desfeita e afetará o histórico do paciente."
                type="danger"
            />

            {/* Manual Absence Modal com Portal e Liquid Glass */}
            {showManualModal && (
                <Portal>
                    <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 glass-modal-backdrop lumen-backdrop-enter">
                        <div
                            className="glass-modal lumen-modal-enter w-full max-w-xl rounded-3xl overflow-visible"
                            onKeyDown={(e) => {
                                if (e.key !== 'Enter' || e.defaultPrevented || e.shiftKey || e.ctrlKey || e.altKey || e.metaKey) return;
                                const target = e.target as HTMLElement | null;
                                if (!target || ['TEXTAREA', 'BUTTON', 'A', 'SUMMARY'].includes(target.tagName)) return;
                                if (e.currentTarget.querySelector('.glass-dropdown')) return;
                                const form = e.currentTarget.querySelector('form');
                                if (form) {
                                    e.preventDefault();
                                    form.requestSubmit();
                                }
                            }}
                        >
                            <div className="px-6 py-4 flex items-center justify-between glass-modal-header rounded-t-3xl">
                                <div>
                                    <h3 className="text-lg font-extrabold text-slate-900">{editingAptId ? 'Editar Falta' : 'Registrar Falta'}</h3>
                                    <p className="text-slate-400 text-[10px] font-bold uppercase tracking-widest mt-0.5">Manual (Urgência ou Histórico)</p>
                                </div>
                                <button onClick={() => { setShowManualModal(false); setEditingAptId(null); }} className="p-2 bg-white/80 hover:bg-rose-50 border border-slate-200/70 hover:border-rose-200 rounded-xl text-slate-400 hover:text-rose-500 transition-all cursor-pointer">
                                    <X size={18} />
                                </button>
                            </div>

                            <form onSubmit={handleManualSubmit} className="p-6 space-y-5">
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <div className="md:col-span-2">
                                        <PatientSearchSelect
                                            label="Nome do Paciente"
                                            value={manualForm.patientName}
                                            onChange={(val) => setManualForm({ ...manualForm, patientName: val })}
                                            onSelect={(p) => setManualForm({
                                                ...manualForm,
                                                patientId: p.id,
                                                patientName: p.name,
                                                cpf: p.cpf || '',
                                                phone: p.phone || ''
                                            })}
                                            placeholder="Digite o nome ou sobrenome..."
                                            required
                                        />
                                    </div>
                                    <div className="space-y-1">
                                        <label className="text-[10px] font-bold text-slate-400 ml-1 uppercase tracking-widest">CPF</label>
                                        <input
                                            type="text"
                                            className="w-full px-4 py-2.5 rounded-xl bg-white border border-slate-200 focus:border-indigo-500 outline-none transition-all font-bold text-slate-700 text-xs"
                                            placeholder="000.000.000-00"
                                            maxLength={14}
                                            value={manualForm.cpf}
                                            onChange={e => setManualForm({ ...manualForm, cpf: formatCPF(e.target.value) })}
                                        />
                                    </div>
                                    <div className="space-y-1">
                                        <label className="text-[10px] font-bold text-slate-400 ml-1 uppercase tracking-widest">Telefone</label>
                                        <input
                                            type="text"
                                            className="w-full px-4 py-2.5 rounded-xl bg-white border border-slate-200 focus:border-indigo-500 outline-none transition-all font-bold text-slate-700 text-xs"
                                            placeholder="(00) 00000-0000"
                                            maxLength={15}
                                            value={manualForm.phone}
                                            onChange={e => setManualForm({ ...manualForm, phone: formatPhone(e.target.value) })}
                                        />
                                    </div>
                                    <ModernDatePicker
                                        label="Data da Consulta"
                                        required
                                        value={manualForm.date}
                                        onChange={date => setManualForm({ ...manualForm, date })}
                                    />
                                    <ModernDoctorSelect
                                        label="Médico"
                                        options={doctorOptions}
                                        value={manualForm.doctorId}
                                        onChange={(val) => {
                                            const dr = dbDoctors.find(d => d.id === val);
                                            setManualForm({
                                                ...manualForm,
                                                doctorId: val,
                                                specialty: dr?.specialties?.name || ''
                                            });
                                        }}
                                        placeholder="Busque o médico..."
                                        required
                                    />

                                    {manualForm.doctorId && (
                                        <div className="md:col-span-2 px-3.5 py-2 rounded-xl bg-indigo-50/80 border border-indigo-200/70 flex items-center gap-2 animate-in fade-in slide-in-from-top-2">
                                            <Activity size={12} className="text-indigo-500" />
                                            <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-700">
                                                {manualForm.specialty}
                                            </span>
                                        </div>
                                    )}
                                </div>

                                <button
                                    type="submit"
                                    disabled={manualLoading || !manualForm.patientName || !manualForm.date || !manualForm.doctorId}
                                    className="w-full bg-gradient-to-r from-blue-800 to-indigo-700 hover:from-blue-700 hover:to-indigo-600 text-white py-3.5 rounded-2xl font-bold text-xs uppercase tracking-widest border border-blue-400/25 shadow-[0_0_16px_rgba(37,99,235,0.28)] active:scale-[0.99] transition-all flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                                >
                                    <Save size={16} />
                                    {manualLoading ? 'Salvando...' : 'Salvar Registro de Falta'}
                                </button>
                            </form>
                        </div>
                    </div>
                </Portal>
            )}
        </div>
    );
};

export default AttendanceManagement;
