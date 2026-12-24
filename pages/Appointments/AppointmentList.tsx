/**
 * @component AppointmentList
 * @description Gestor de Fila de Espera e Agendamentos.
 * Implementa abas para triagem de pendentes, fila SUS e controle de agendados,
 * com filtros dinâmicos de especialidade e profissional.
 */
import React, { useEffect, useState, useMemo, useRef } from 'react';
import { supabase } from '../../services/supabase';
import { format, parseISO } from 'date-fns';
import { 
    Plus, Calendar, Clock, User, Stethoscope, Trash2, Edit3, SlidersHorizontal, X, CheckSquare, Square, CircleAlert, Info, Search, Star, Activity, Check, ChevronDown, ChevronUp, XCircle, AlertCircle, Eye, EyeOff, Users, FileSpreadsheet, FileText
} from 'lucide-react';
import { useNavigate, useLocation } from 'react-router-dom';
import ModernMonthPicker from '../../components/ui/ModernMonthPicker';
import ModernSelect from '../../components/ui/ModernSelect';
import { useToast } from '../../contexts/ToastContext';
import { useAuth } from '../../contexts/AuthContext';
import ConfirmModal from '../../components/ConfirmModal';
import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { arePdfAssetsReady, ensurePdfAssets, drawTrilhaCarePdfHeader, drawTrilhaCarePdfFooters, openTrilhaCarePdf, preOpenPdfTab, TRILHACARE_PDF_COLORS } from '../../utils/pdfBranding';
import { Appointment } from '../../types';
import AppointmentModal from '../../components/Modals/AppointmentModal';
import RecycleBinModal from '../../components/Modals/RecycleBinModal';
import { copyToClipboard } from '../../utils/clipboard';
import { openWhatsApp, processWhatsAppTemplate } from '../../utils/whatsapp';
import { Copy, MessageCircle } from 'lucide-react';

import { normalizeString, includesNormalized } from '../../utils/string';
import PatientWaitingBadge from '../../components/PatientWaitingBadge';

const AppointmentList: React.FC = () => {
    const { addToast } = useToast();
    const { isAdmin, profile } = useAuth();
    const navigate = useNavigate();
    const location = useLocation() as any;
    const [appointments, setAppointments] = useState<Appointment[]>([]);
    const [queueAppointments, setQueueAppointments] = useState<any[]>([]);
    const [doctors, setDoctors] = useState<any[]>([]);
    const [specialties, setSpecialties] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const [selectedIds, setSelectedIds] = useState<string[]>([]);
    const [completingIds, setCompletingIds] = useState<string[]>([]);
    const [activeTab, setActiveTab] = useState<'pending' | 'official' | 'sus'>('pending');
    const [sortOrder, setSortOrder] = useState<'oldest' | 'newest' | 'az' | 'za'>('oldest');
    const [currentPage, setCurrentPage] = useState(1);
    const [highlightId, setHighlightId] = useState<string | null>(null);
    const [globalCounts, setGlobalCounts] = useState({ pending: 0, official: 0, sus: 0 }); // Global counts
    const [systemSettings, setSystemSettings] = useState<Record<string, string>>({});
    const ITEMS_PER_PAGE = 15;

    const [confirmModal, setConfirmModal] = useState<{
        isOpen: boolean;
        title: string;
        message: string;
        onConfirm: () => void;
        type: 'danger' | 'info' | 'warning';
    }>({
        isOpen: false,
        title: '',
        message: '',
        onConfirm: () => { },
        type: 'danger'
    });

    // Filters state (Lazy Init from URL to ensure immediate application)
    const [filters, setFilters] = useState(() => {
        const params = new URLSearchParams(window.location.search);
        return {
            month: '',
            doctor: params.get('doctor_id') || '',
            specialty: '',
            search: '',
            type: '',
            onlyUrgent: false,
            hideInternal: false
        };
    });

    const [specialtySearch, setSpecialtySearch] = useState('');
    const [doctorSearch, setDoctorSearch] = useState('');
    const [isSpecDropdownOpen, setIsSpecDropdownOpen] = useState(false);
    const [isDocDropdownOpen, setIsDocDropdownOpen] = useState(false);
    const [activeSpecIndex, setActiveSpecIndex] = useState(-1);
    const [activeDocIndex, setActiveDocIndex] = useState(-1);

    // Filtragem para Dropbox (Dropdowns)
    const filteredSpecialtiesList = useMemo(() => {
        return specialties.filter(s =>
            includesNormalized(s.name, specialtySearch)
        );
    }, [specialties, specialtySearch]);

    const filteredDoctorsList = useMemo(() => {
        return doctors.filter(d =>
            includesNormalized(d.name, doctorSearch)
        );
    }, [doctors, doctorSearch]);

    const [searchTerm, setSearchTerm] = useState('');
    const [isPending, startTransition] = React.useTransition();

    const specRef = useRef<HTMLDivElement>(null);
    const docRef = useRef<HTMLDivElement>(null);

    // Scroll active item into view
    useEffect(() => {
        if (isSpecDropdownOpen && activeSpecIndex !== -1) {
            const el = document.getElementById(`spec-option-${activeSpecIndex}`);
            el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        }
    }, [activeSpecIndex, isSpecDropdownOpen]);

    useEffect(() => {
        if (isDocDropdownOpen && activeDocIndex !== -1) {
            const el = document.getElementById(`doc-option-${activeDocIndex}`);
            el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        }
    }, [activeDocIndex, isDocDropdownOpen]);

    // Click outside handler
    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (specRef.current && !specRef.current.contains(event.target as Node)) {
                setIsSpecDropdownOpen(false);
                // Revert to selected or clear
                if (!filters.specialty) {
                    setSpecialtySearch('');
                } else {
                    const sel = specialties.find(s => s.id === filters.specialty);
                    if (sel) setSpecialtySearch(sel.name);
                }
            }
            if (docRef.current && !docRef.current.contains(event.target as Node)) {
                setIsDocDropdownOpen(false);
                // Revert to selected or clear
                if (!filters.doctor) {
                    setDoctorSearch('');
                } else {
                    const sel = doctors.find(d => d.id === filters.doctor);
                    if (sel) setDoctorSearch(sel.name);
                }
            }
        };

        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, [filters.specialty, filters.doctor, specialties, doctors]);



    // seen ids for notification badges
    const [seenIds, setSeenIds] = useState<{ pending: string[], official: string[] }>(() => {
        const saved = localStorage.getItem('clinicafacil_seen_ids');
        return saved ? JSON.parse(saved) : { pending: [], official: [] };
    });

    // Mark as seen effect
    useEffect(() => {
        if (appointments.length === 0) return;

        const currentTabIds = appointments
            .filter(a => {
                if (activeTab === 'official') return a.status === 'official';
                if (activeTab === 'sus') return a.status === 'waiting_sus';
                return a.status !== 'official' && a.status !== 'waiting_sus';
            })
            .map(a => a.id);

        if (currentTabIds.length > 0) {
            const key = activeTab === 'pending' ? 'pending' : 'official';
            const allAptIds = appointments.map(a => a.id);

            setSeenIds(prev => {
                // Check if we actually have new seen IDs
                const alreadySeen = currentTabIds.every(id => prev[key].includes(id));
                if (alreadySeen) return prev;

                const updated = {
                    pending: Array.from(new Set([...prev.pending, ...(activeTab === 'pending' ? currentTabIds : [])])),
                    official: Array.from(new Set([...prev.official, ...(activeTab === 'official' ? currentTabIds : [])]))
                };

                // Cleanup: remove IDs that no longer exist in the system
                updated.pending = updated.pending.filter(id => allAptIds.includes(id));
                updated.official = updated.official.filter(id => allAptIds.includes(id));

                localStorage.setItem('clinicafacil_seen_ids', JSON.stringify(updated));
                return updated;
            });
        }
    }, [activeTab, appointments]);

    // Reset pagination and fetch when tab or filters change
    useEffect(() => {
        setCurrentPage(1);
        const timeoutId = setTimeout(() => {
            fetchData();
        }, 400);
        return () => clearTimeout(timeoutId);
    }, [activeTab, filters.search, filters.month, filters.doctor, filters.specialty, filters.type, filters.onlyUrgent, sortOrder]); // Added sortOrder here

    // Debug Effect and Strict Sync
    useEffect(() => {
        const params = new URLSearchParams(location.search);
        const doctorId = params.get('doctor_id');

        // If URL has doctor_id but state is empty, force sync
        if (doctorId && filters.doctor !== doctorId) {
            setFilters(prev => ({ ...prev, doctor: doctorId }));
            // Temporary debug toast
            // addToast(`Filtro aplicado para ID: ${doctorId}`, 'info');
        }
    }, [location.search, filters.doctor]);

    // Handle filters from location state (Legacy/Actions)
    useEffect(() => {
        let hasChanges = false;

        if (location.state?.searchTerm) {
            const term = location.state.searchTerm;
            setSearchTerm(term);
            startTransition(() => {
                setFilters(prev => ({ ...prev, search: term }));
            });
            hasChanges = true;
        }

        let nextTab = activeTab;
        if (location.state?.targetTab && ['pending', 'official', 'sus'].includes(location.state.targetTab)) {
            nextTab = location.state.targetTab;
            setActiveTab(nextTab);
            hasChanges = true;
        }

        if (location.state?.highlightId) {
            setHighlightId(location.state.highlightId);
            setTimeout(() => setHighlightId(null), 7000);
            hasChanges = true;
        }

        if (location.state?.refreshKey && nextTab === activeTab) {
            fetchData();
            fetchGlobalCounts();
            hasChanges = true;
        } else if (location.state?.refreshKey) {
            fetchGlobalCounts();
            hasChanges = true;
        }

        // Clear location state ONLY if there was something to clear, to avoid infinite loops
        if (hasChanges) {
            navigate(location.pathname + location.search, { replace: true, state: {} });
        }
    }, [location.state, navigate, location.pathname, location.search]);

    // Clear selected cards on ESC or click outside
    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape' && selectedIds.length > 0) {
                setSelectedIds([]);
            }
        };

        const handleClickOutside = (e: MouseEvent) => {
            const target = e.target as HTMLElement;
            if (!target.closest('[id^="apt-"]') && !target.closest('.fixed') && selectedIds.length > 0) {
                setSelectedIds([]);
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        document.addEventListener('mousedown', handleClickOutside);

        return () => {
            window.removeEventListener('keydown', handleKeyDown);
            document.removeEventListener('mousedown', handleClickOutside);
        };
    }, [selectedIds.length]);

    // Sincronizar campos de busca quando os filtros mudam via navegação
    useEffect(() => {
        if (filters.doctor && filters.doctor !== 'unassigned' && doctors.length > 0) {
            const doc = doctors.find(d => d.id === filters.doctor);
            if (doc) setDoctorSearch(doc.name);
        } else if (filters.doctor === 'unassigned') {
            setDoctorSearch('Sem Médico Definido');
        } else if (!filters.doctor) {
            setDoctorSearch('');
        }

        if (filters.specialty && specialties.length > 0) {
            const spec = specialties.find(s => s.id === filters.specialty);
            if (spec) setSpecialtySearch(spec.name);
        } else if (!filters.specialty) {
            setSpecialtySearch('');
        }
    }, [filters.doctor, filters.specialty, doctors, specialties]);

    // Auto-fix stuck SUS appointments for admin
    useEffect(() => {
        if (!isAdmin) return;
        const fixData = async () => {
            const fixed = localStorage.getItem('clinicafacil_sus_fixed_2');
            if (fixed) return;
            try {
                const { data: apts } = await supabase.from('appointments').select('id, specialty_id').eq('status', 'waiting_sus');
                if (!apts || apts.length === 0) {
                    localStorage.setItem('clinicafacil_sus_fixed_2', 'true');
                    return;
                }
                const { data: specs } = await supabase.from('specialties').select('id, is_sus_exclusive');
                const specMap = new Map(specs?.map(s => [s.id, s.is_sus_exclusive]));
                
                const toFix = apts.filter(a => !specMap.get(a.specialty_id));
                if (toFix.length > 0) {
                    const ids = toFix.map(a => a.id);
                    await supabase.from('appointments').update({ status: 'scheduled' }).in('id', ids);
                    console.log(`Fixed ${ids.length} appointments.`);
                }
                localStorage.setItem('clinicafacil_sus_fixed_2', 'true');
            } catch (e) {
                console.error('Failed to auto-fix SUS:', e);
            }
        };
        fixData();
    }, [isAdmin]);

    // Fetch Global Counts independently
    const fetchGlobalCounts = React.useCallback(async () => {
        try {
            const [pendingCountRes, officialCountRes, susCountRes] = await Promise.all([
                supabase.from('appointments').select('*', { count: 'exact', head: true }).is('deleted_at', null).neq('status', 'official').neq('status', 'waiting_sus').is('treatment_plan_id', null),
                supabase.from('appointments').select('*', { count: 'exact', head: true }).is('deleted_at', null).eq('status', 'official'),
                supabase.from('appointments').select('*', { count: 'exact', head: true }).is('deleted_at', null).eq('status', 'waiting_sus')
            ]);
            setGlobalCounts({
                pending: pendingCountRes.count || 0,
                official: officialCountRes.count || 0,
                sus: susCountRes.count || 0
            });
        } catch (e) {
            console.error('Failed to fetch counts:', e);
        }
    }, []);

    // Fetch Static Data independently
    const fetchStaticData = React.useCallback(async () => {
        try {
            const [docRes, specRes, settingsData] = await Promise.all([
                supabase.from('doctors').select('id, name').order('name'),
                supabase.from('specialties').select('id, name').order('name'),
                supabase.from('system_settings').select('key, value')
            ]);
            
            if (docRes.data) setDoctors(docRes.data);
            if (specRes.data) setSpecialties(specRes.data);
            if (settingsData.data) {
                const settingsMap = settingsData.data.reduce((acc: any, s: any) => ({ ...acc, [s.key]: s.value }), {});
                setSystemSettings(settingsMap);
            }
        } catch (e) {
            console.error('Failed to fetch static data:', e);
        }
    }, []);

    // Fetch static data and initial counts on mount
    useEffect(() => {
        fetchStaticData();
        fetchGlobalCounts();
    }, [fetchStaticData, fetchGlobalCounts]);

    // 4. Fetch dynamic appointments list
    const fetchData = React.useCallback(async () => {
        try {
            setLoading(true);

            // Resolve matching IDs if search is present to allow server-side filtering
            let resolvedIds: { pIds: string[], dIds: string[], sIds: string[] } | null = null;
            if (filters.search) {
                const search = filters.search.trim().replace(/[%_]/g, '');
                if (search) {
                    const pattern = `%${search}%`;
                    const [pRes, dRes, sRes] = await Promise.all([
                        supabase.rpc('search_patients', { search_term: search }).select('id').limit(100),
                        supabase.from('doctors').select('id').ilike('name', pattern).limit(50),
                        supabase.from('specialties').select('id').ilike('name', pattern).limit(50)
                    ]);

                    resolvedIds = {
                        pIds: Array.isArray(pRes.data) ? pRes.data.map((p: any) => p.id) : [],
                        dIds: dRes.data?.map((d: any) => d.id) || [],
                        sIds: sRes.data?.map((s: any) => s.id) || []
                    };
                }
            }

            const buildAppointmentsQuery = () => {
                let query = supabase
                    .from('appointments')
                    .select(`
                        id, date, type, status, patient_id, doctor_id, specialty_id, notes, created_at, treatment_plan_id,
                        is_internal_referral, is_sus,
                        patients (id, name, phone, cpf, birth_date, condition, is_sus, unexcused_absences, is_blocked),
                        doctors (id, name, specialty_id, spec:specialties (name)),
                        specialty:specialties!specialty_id (name),
                        creator:profiles!created_by (full_name, email),
                        treatment_plans (id, is_sus)
                    `)
                    .is('deleted_at', null);

                // Apply Server-side filters
                if (activeTab === 'official') {
                    query = query.eq('status', 'official');
                } else if (activeTab === 'sus') {
                    query = query.eq('status', 'waiting_sus');
                } else {
                    // Modified: Exclude appointments that are part of a treatment plan or are recorded absences
                    query = query
                        .neq('status', 'official')
                        .neq('status', 'waiting_sus')
                        .neq('status', 'absent')
                        .neq('status', 'absent_justified')
                        .is('treatment_plan_id', null);
                }

                if (filters.month) {
                    const startDate = `${filters.month}-01`;
                    const endDate = new Date(new Date(startDate).setMonth(new Date(startDate).getMonth() + 1)).toISOString().split('T')[0];
                    query = query.gte('date', startDate).lt('date', endDate);
                }

                if (filters.doctor) {
                    if (filters.doctor === 'unassigned') {
                        query = query.is('doctor_id', null);
                    } else {
                        query = query.eq('doctor_id', filters.doctor);
                    }
                }
                if (filters.specialty) query = query.eq('specialty_id', filters.specialty);
                if (filters.type) query = query.eq('type', filters.type);
                if (filters.onlyUrgent) query = query.eq('status', 'urgent');

                if (resolvedIds) {
                    const orConditions: string[] = [];
                    if (resolvedIds.pIds.length > 0) orConditions.push(`patient_id.in.(${resolvedIds.pIds.join(',')})`);
                    if (resolvedIds.dIds.length > 0) orConditions.push(`doctor_id.in.(${resolvedIds.dIds.join(',')})`);
                    if (resolvedIds.sIds.length > 0) orConditions.push(`specialty_id.in.(${resolvedIds.sIds.join(',')})`);

                    if (orConditions.length > 0) {
                        query = query.or(orConditions.join(','));
                    } else {
                        // No matches found for the search term, force an empty result set
                        query = query.eq('id', '00000000-0000-0000-0000-000000000000');
                    }
                }

                // Ordering - Always use assignment date for consistency as requested
                return query.order('date', { ascending: sortOrder === 'oldest' });
            };

            let fetchedAppointments: any[] = [];
            if (activeTab === 'official') {
                const { data, error } = await buildAppointmentsQuery().limit(1000);
                if (error) throw error;
                fetchedAppointments = (data as any) || [];
            } else {
                // Paginate pending/SUS waitlists so Postgrest's 1000-row cap never drops newer priority cards
                let from = 0;
                const batchSize = 1000;
                const maxRows = 5000;
                while (from < maxRows) {
                    const { data, error } = await buildAppointmentsQuery().range(from, from + batchSize - 1);
                    if (error) throw error;
                    if (!data || data.length === 0) break;
                    fetchedAppointments = fetchedAppointments.concat(data);
                    if (data.length < batchSize) break;
                    from += batchSize;
                }
            }
            setAppointments(fetchedAppointments);

            // Extract unique specialty IDs from fetched appointments
            const specialtyIds = Array.from(new Set(fetchedAppointments.map((a: any) => a.specialty_id).filter(Boolean)));

            if (specialtyIds.length > 0) {
                // Fetch queue appointments dynamically for these specialties using pagination to bypass Postgrest 1000-row limit
                let allQueueData: any[] = [];
                let from = 0;
                let to = 999;
                let hasMore = true;

                while (hasMore) {
                    const { data: queueData, error: queueError } = await supabase
                        .from('appointments')
                        .select('id, date, status, specialty_id, type, is_internal_referral, treatment_plan_id, created_at')
                        .is('deleted_at', null)
                        .eq('type', 'Primeira Consulta')
                        .neq('status', 'official')
                        .in('specialty_id', specialtyIds)
                        .range(from, to);

                    if (queueError) throw queueError;

                    if (queueData && queueData.length > 0) {
                        allQueueData = [...allQueueData, ...queueData];
                        if (queueData.length < 1000) {
                            hasMore = false;
                        } else {
                            from += 1000;
                            to += 1000;
                        }
                    } else {
                        hasMore = false;
                    }
                }

                setQueueAppointments(allQueueData);
            } else {
                setQueueAppointments([]);
            }

        } catch (error: any) {
            console.error('Error fetching data:', error);
            const msg = error.message || '';
            if (msg.includes('JWT') || msg.includes('jwt')) {
                addToast('Sessão expirada. Redirecionando...', 'error');
                supabase.auth.signOut().catch(() => {}).finally(() => {
                    window.location.reload();
                });
            } else {
                addToast(`Erro ao carregar agendamentos: ${msg}`, 'error');
            }
        } finally {
            setLoading(false);
        }
    }, [addToast, activeTab, filters, sortOrder]); // Added dependencies to useCallback

    // 5. Filter Logic (Memoized)
    const getPriorityRank = (apt: { status?: string; is_internal_referral?: boolean }, ignoreStatusPriority = false) => {
        if (!ignoreStatusPriority && apt.status === 'try_sooner') return 3;
        if (apt.is_internal_referral) return 2;
        if (!ignoreStatusPriority && apt.status === 'urgent') return 1;
        return 0;
    };

    const filteredAppointments = useMemo(() => {
        // Most filtering is now server-side, but we keep client-side search for doctors/specialties 
        // if needed or as a fallback. For simplicity, we trust server-side results here.
        return appointments.filter(apt => {
            // 1. Client-side status filter (Top priority for immediate UI sync)
            if (activeTab === 'official') {
                if (apt.status !== 'official') return false;
            } else if (activeTab === 'sus') {
                if (apt.status !== 'waiting_sus') return false;
            } else {
                if (apt.status === 'official' || apt.status === 'waiting_sus') return false;
            }

            // 2. Search filter
            if (filters.search) {
                const search = filters.search;
                const patientName = apt.patients?.name || '';
                const doctorName = apt.doctors?.name || '';
                const specialtyName = apt.specialty?.name || apt.doctors?.spec?.name || '';

                if (!includesNormalized(patientName, search) &&
                    !includesNormalized(doctorName, search) &&
                    !includesNormalized(specialtyName, search)) return false;
            }

            // 3. Hide internal referrals filter
            if (filters.hideInternal && apt.is_internal_referral) {
                return false;
            }

            return true;
        }).sort((a, b) => {
            // Priority 1: Tentar Antes -> Priority 2: Médico Interno -> Priority 3: Urgente -> Demais
            const rankDiff = getPriorityRank(b, activeTab === 'official') - getPriorityRank(a, activeTab === 'official');
            if (rankDiff !== 0) return rankDiff;

            // Priority 3: Date & Created At tie-breaker
            const dateA = new Date(a.date).getTime();
            const dateB = new Date(b.date).getTime();
            const createdAtA = a.created_at ? new Date(a.created_at).getTime() : 0;
            const createdAtB = b.created_at ? new Date(b.created_at).getTime() : 0;

            switch (sortOrder) {
                case 'newest': {
                    if (dateB !== dateA) return dateB - dateA;
                    if (createdAtB !== createdAtA) return createdAtB - createdAtA;
                    return (b.id || '').localeCompare(a.id || '');
                }
                case 'oldest': {
                    if (dateA !== dateB) return dateA - dateB;
                    if (createdAtA !== createdAtB) return createdAtA - createdAtB;
                    return (a.id || '').localeCompare(b.id || '');
                }
                case 'az': {
                    const nameComp = (a.patients?.name || '').localeCompare(b.patients?.name || '');
                    if (nameComp !== 0) return nameComp;
                    if (dateA !== dateB) return dateA - dateB;
                    return createdAtA - createdAtB;
                }
                case 'za': {
                    const nameComp = (b.patients?.name || '').localeCompare(a.patients?.name || '');
                    if (nameComp !== 0) return nameComp;
                    if (dateA !== dateB) return dateA - dateB;
                    return createdAtA - createdAtB;
                }
                default: {
                    if (dateB !== dateA) return dateB - dateA;
                    if (createdAtB !== createdAtA) return createdAtB - createdAtA;
                    return (b.id || '').localeCompare(a.id || '');
                }
            }
        });
    }, [appointments, filters.search, filters.hideInternal, activeTab, sortOrder]);

    const getQueuePosition = React.useCallback((aptId: string, specialtyId: string, aptType?: string) => {
        if (!specialtyId) return null;
        if (activeTab === 'official') return null; // No queue for official
        if (aptType && aptType !== 'Primeira Consulta') return null;

        // Filter the raw queueAppointments array by the same logical queue, only counting first-time patients
        const queue = queueAppointments.filter(a => {
            if (activeTab === 'sus' && a.status !== 'waiting_sus') return false;
            if (activeTab === 'pending' && (a.status === 'official' || a.status === 'waiting_sus')) return false;
            if (a.specialty_id !== specialtyId) return false;
            if (a.type !== 'Primeira Consulta') return false;
            return true;
        });

        // Sort by strict queue rules: Tentar Antes -> Médico Interno -> Urgente -> Demais
        queue.sort((a, b) => {
            const rankDiff = getPriorityRank(b) - getPriorityRank(a);
            if (rankDiff !== 0) return rankDiff;

            // Priority 3: Date (oldest first ALWAYS for queue position)
            const dateA = new Date(a.date).getTime();
            const dateB = new Date(b.date).getTime();
            if (dateA !== dateB) return dateA - dateB;

            // Priority 4: Creation timestamp tie-breaker
            const createdAtA = a.created_at ? new Date(a.created_at).getTime() : 0;
            const createdAtB = b.created_at ? new Date(b.created_at).getTime() : 0;
            if (createdAtA !== createdAtB) return createdAtA - createdAtB;

            // Priority 5: Fallback ID tie-breaker
            return (a.id || '').localeCompare(b.id || '');
        });

        const pos = queue.findIndex(a => a.id === aptId);
        if (pos === -1) return null;
        return { pos: pos + 1, total: queue.length };
    }, [queueAppointments, activeTab]);

    const paginatedAppointments = useMemo(() => {
        const start = (currentPage - 1) * ITEMS_PER_PAGE;
        return filteredAppointments.slice(start, start + ITEMS_PER_PAGE);
    }, [filteredAppointments, currentPage]);

    const totalPages = Math.ceil(filteredAppointments.length / ITEMS_PER_PAGE);

    // Auto-scroll and paginate to highlighted item
    useEffect(() => {
        if (highlightId && filteredAppointments.length > 0) {
            const index = filteredAppointments.findIndex(a => a.id === highlightId);
            if (index !== -1) {
                const targetPage = Math.floor(index / ITEMS_PER_PAGE) + 1;
                if (currentPage !== targetPage) {
                    setCurrentPage(targetPage);
                }
                
                setTimeout(() => {
                    const el = document.getElementById(`apt-${highlightId}`);
                    if (el) {
                        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    }
                }, 100);
            }
        }
    }, [highlightId, filteredAppointments, ITEMS_PER_PAGE, currentPage]);

    // 6. Callbacks
    const handleFilterChange = React.useCallback((key: keyof typeof filters, value: string) => {
        startTransition(() => {
            setFilters(prev => ({ ...prev, [key]: value }));
        });
    }, []);

    const clearFilters = React.useCallback(() => {
        setSearchTerm('');
        setSpecialtySearch('');
        setDoctorSearch('');
        startTransition(() => {
            setFilters({ month: '', doctor: '', specialty: '', search: '', type: '', onlyUrgent: false, hideInternal: false });
        });
    }, []);

    const toggleSelect = React.useCallback((id: string) => {
        setSelectedIds(prev => prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]);
    }, []);

    const pageIds = useMemo(() => paginatedAppointments.map(a => a.id), [paginatedAppointments]);
    const selectedOnPageCount = useMemo(
        () => pageIds.filter(id => selectedIds.includes(id)).length,
        [pageIds, selectedIds]
    );
    const allOnPageSelected = pageIds.length > 0 && selectedOnPageCount === pageIds.length;

    const toggleSelectAll = React.useCallback(() => {
        if (allOnPageSelected) {
            setSelectedIds(prev => prev.filter(id => !pageIds.includes(id)));
        } else {
            setSelectedIds(prev => Array.from(new Set([...prev, ...pageIds])));
        }
    }, [allOnPageSelected, pageIds]);

    const handleEdit = React.useCallback((apt: Appointment) => {
        navigate('/agendamentos/novo', { state: { appointment: apt } });
    }, [navigate]);

    const handleMarkOfficial = React.useCallback(async (id: string, currentStatus: string) => {
        if (completingIds.includes(id)) return;
        const apt = appointments.find(a => a.id === id);
        const isSus = apt?.is_sus || apt?.patients?.is_sus;
        const newStatus = currentStatus === 'official' ? (isSus ? 'waiting_sus' : 'scheduled') : 'official';

        // Inicia micro-animação suave do card sendo agendado
        setCompletingIds(prev => [...prev, id]);

        try {
            const [{ error }] = await Promise.all([
                supabase.from('appointments').update({ status: newStatus }).eq('id', id),
                new Promise(resolve => setTimeout(resolve, 380))
            ]);
            if (error) throw error;

            // Remove após a transição suave
            setAppointments(prev => prev.filter(item => item.id !== id));
            setSelectedIds(prev => prev.filter(selectedId => selectedId !== id));

            // Update global counts locally for immediate feedback
            setGlobalCounts(prev => {
                const newCounts = { ...prev };
                if (newStatus === 'official') {
                    if (activeTab === 'sus') newCounts.sus = Math.max(0, prev.sus - 1);
                    else newCounts.pending = Math.max(0, prev.pending - 1);
                    newCounts.official += 1;
                } else {
                    newCounts.official = Math.max(0, prev.official - 1);
                    if (apt?.is_sus || apt?.patients?.is_sus) newCounts.sus += 1;
                    else newCounts.pending += 1;
                }
                return newCounts;
            });

            // Add notification when returning to pending
            if (newStatus === 'scheduled' && apt) {
                await supabase.from('notifications').insert([{
                    content: `O paciente ${apt.patients.name} voltou para a lista de pendentes.`,
                    type: 'scheduled',
                    is_read: false
                }]);
            }

            addToast(newStatus === 'official' ? 'Agendamento confirmado!' : 'Movido de volta para pendentes.', 'success');
        } catch (err: any) {
            addToast('Erro ao atualizar status.', 'error');
        } finally {
            setCompletingIds(prev => prev.filter(itemId => itemId !== id));
        }
    }, [addToast, appointments, activeTab, completingIds]);

    const executeDelete = React.useCallback(async (id: string) => {
        try {
            const { error } = await supabase.from('appointments').update({ deleted_at: new Date().toISOString() }).eq('id', id);
            if (error) throw error;
            setAppointments(prev => prev.filter(apt => apt.id !== id));
            setSelectedIds(prev => prev.filter(selectedId => selectedId !== id));
            addToast('Agendamento excluído!', 'success');
        } catch (err: any) {
            addToast('Erro ao excluir.', 'error');
        }
    }, [addToast]);

    const handleDelete = React.useCallback((id: string) => {
        if (!isAdmin) {
            addToast('Apenas administradores podem excluir registros.', 'error');
            return;
        }
        setConfirmModal({
            isOpen: true,
            title: 'Mover para a Lixeira',
            message: 'Tem certeza que deseja mover este agendamento para a lixeira?',
            type: 'danger',
            onConfirm: () => executeDelete(id)
        });
    }, [executeDelete, isAdmin, addToast]);

    const executeBulkDelete = React.useCallback(async () => {
        setLoading(true);
        try {
            const { error } = await supabase.from('appointments').update({ deleted_at: new Date().toISOString() }).in('id', selectedIds);
            if (error) throw error;
            setAppointments(prev => prev.filter(apt => !selectedIds.includes(apt.id)));
            addToast(`${selectedIds.length} agendamentos excluídos!`, 'success');
            setSelectedIds([]);
        } catch (err) {
            addToast('Erro ao excluir em massa.', 'error');
        } finally {
            setLoading(false);
        }
    }, [selectedIds, addToast]);

    const handleBulkDelete = React.useCallback(() => {
        if (!isAdmin) return;
        if (selectedIds.length === 0) return;
        setConfirmModal({
            isOpen: true,
            title: 'Mover para a Lixeira',
            message: `Você tem certeza que deseja mover ${selectedIds.length} agendamentos para a lixeira?`,
            type: 'danger',
            onConfirm: executeBulkDelete
        });
    }, [selectedIds.length, executeBulkDelete, isAdmin]);

    // Data Export
    const exportToExcel = () => {
        const data = filteredAppointments.map(apt => ({
            Data: format(parseISO(apt.date), 'dd/MM/yyyy'),
            Paciente: apt.patients?.name || 'Desconhecido',
            Telefone: apt.patients?.phone || 'Não informado',
            Medico: apt.doctors?.name || 'Geral',
            Especialidade: apt.specialty?.name || apt.doctors?.spec?.name || 'Geral',
            Tipo: apt.type,
            Status: apt.status === 'official' ? 'Oficial' : (apt.status === 'urgent' ? 'Urgente' : 'Pendente'),
            Notas: apt.notes || ''
        }));

        const ws = XLSX.utils.json_to_sheet(data);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, "Agendamentos");
        XLSX.writeFile(wb, `TrilhaCare_Agendamentos_${activeTab}.xlsx`);
        addToast('Arquivo Excel gerado com sucesso!', 'success');
    };

    const exportToPDF = async () => {
        if (filteredAppointments.length === 0) {
            addToast('Não há dados para exportar.', 'warning');
            return;
        }

        const assetsReady = arePdfAssetsReady();
        const pdfTab = assetsReady ? null : preOpenPdfTab();
        try {
            if (!assetsReady) await ensurePdfAssets();
            const doc = new jsPDF();

            const statusLabel = activeTab === 'pending'
                ? 'PENDENTES'
                : activeTab === 'sus'
                    ? 'FILA SUS'
                    : activeTab === 'official'
                        ? 'AGENDADOS'
                        : 'LIXEIRA';

            const startY = drawTrilhaCarePdfHeader(doc, {
                title: 'Relatório de Agendamentos',
                subtitle: `STATUS: ${statusLabel}  |  ${filteredAppointments.length} REGISTRO(S)`
            });

            const tableColumn = ["Data", "Paciente", "Médico", "Especialidade", "Tipo", "Pagamento"];
            const tableRows = filteredAppointments.map(apt => [
                format(parseISO(apt.date), 'dd/MM/yyyy'),
                apt.patients?.name || 'Desconhecido',
                apt.doctors?.name || 'Geral',
                apt.specialty?.name || apt.doctors?.spec?.name || 'Geral',
                apt.type,
                apt.is_paid ? 'Sim' : 'Não'
            ]);

            autoTable(doc, {
                head: [tableColumn],
                body: tableRows,
                startY: startY + 2,
                theme: 'grid',
                headStyles: {
                    fillColor: TRILHACARE_PDF_COLORS.tableHeadFill,
                    textColor: [255, 255, 255],
                    fontSize: 9.5,
                    fontStyle: 'bold',
                    halign: 'center'
                },
                alternateRowStyles: { fillColor: TRILHACARE_PDF_COLORS.alternateRow },
                styles: {
                    fontSize: 8.5,
                    cellPadding: 5,
                    valign: 'middle',
                    lineColor: TRILHACARE_PDF_COLORS.border
                },
                margin: { bottom: 18 }
            });

            drawTrilhaCarePdfFooters(doc);

            openTrilhaCarePdf(doc, `TrilhaCare_Agendamentos_${activeTab}.pdf`, pdfTab);
            addToast('PDF gerado com sucesso!', 'success');
        } catch (error) {
            if (pdfTab && !pdfTab.closed) pdfTab.close();
            console.error('Erro ao gerar PDF:', error);
            addToast('Erro ao gerar o arquivo PDF.', 'error');
        }
    };

    // 7. Effects
    useEffect(() => {
        fetchData();

        const channel = supabase
            .channel('appointments-changes')
            .on('postgres_changes', { event: '*', schema: 'public', table: 'appointments' }, () => {
                fetchData();
                fetchGlobalCounts();
            })
            .subscribe();
        return () => { supabase.removeChannel(channel); };
    }, [fetchData, fetchGlobalCounts]);

    useEffect(() => {
        const timer = setTimeout(() => {
            handleFilterChange('search', searchTerm);
        }, 400);
        return () => clearTimeout(timer);
    }, [searchTerm, handleFilterChange]);

    const activeFiltersCount = [filters.doctor, filters.specialty, filters.search, filters.type, filters.onlyUrgent].filter(Boolean).length;


    // Modal State
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [isRecycleBinOpen, setIsRecycleBinOpen] = useState(false);
    const [modalMode, setModalMode] = useState<'create' | 'edit'>('create');
    const [selectedAppointment, setSelectedAppointment] = useState<any>(undefined);
    const [initialType, setInitialType] = useState<any>(undefined);
    const [returnTo, setReturnTo] = useState<string | undefined>(undefined);

    // Handle Open Modal from Navigation State
    useEffect(() => {
        if (location.state?.action === 'new') {
            setModalMode('create');
            setReturnTo(location.state.returnTo);

            // Construct prefilled data
            const prefilledData: any = {};
            if (location.state.prefilledPatient) {
                const p = location.state.prefilledPatient;
                prefilledData.patient_id = p.id;
                prefilledData.patients = p;
            }
            if (location.state.prefilledDoctor || location.state.selectedDoctorId) {
                prefilledData.doctor_id = location.state.prefilledDoctor || location.state.selectedDoctorId;
                if (location.state.prefilledDoctorName) {
                    prefilledData.doctors = { name: location.state.prefilledDoctorName }; // Mock join for display
                }
            }
            if (location.state.prefilledSpecialty) {
                // If needed, though doctor selection usually sets specialty
            }
            if (location.state.preSelectedDate) {
                prefilledData.date = location.state.preSelectedDate;
            }

            setSelectedAppointment(Object.keys(prefilledData).length > 0 ? prefilledData : undefined);

            // Handle Type
            if (location.state.targetTab) {
                const typeMap: Record<string, string> = {
                    'retorno': 'Retorno',
                    'primeira': 'Primeira Consulta',
                    'sessao': 'Sessão'
                };
                setInitialType(typeMap[location.state.targetTab] || undefined);
            } else {
                setInitialType(undefined);
            }

            setIsModalOpen(true);
            // Clear state
            navigate(location.pathname, { replace: true, state: {} });
        }
        if (location.state?.appointment) {
            setModalMode('edit');
            setSelectedAppointment(location.state.appointment);
            setInitialType(undefined);
            setIsModalOpen(true);
            navigate(location.pathname, { replace: true, state: {} });
        }
    }, [location.state, navigate, location.pathname]);

    const handleOpenNew = () => {
        setModalMode('create');
        setSelectedAppointment(undefined);
        setInitialType(undefined);
        setIsModalOpen(true);
    };

    return (
        <div className="w-full pb-8">
            {/* Header Liquid Glass */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-5 mb-5 glass-panel p-5 rounded-3xl relative overflow-hidden">
                <div className="absolute -right-12 -top-12 w-48 h-48 rounded-full bg-gradient-to-br from-teal-400/15 to-indigo-400/15 blur-2xl pointer-events-none" />
                <div className="flex-1 relative z-10">
                    <div className="flex flex-wrap items-center gap-2.5 mb-1">
                        <h1 className="text-xl md:text-2xl font-extrabold text-slate-900 tracking-tight">
                            {activeTab === 'pending' && 'Solicitações Pendentes'}
                            {activeTab === 'sus' && 'Fila de Espera SUS'}
                            {activeTab === 'official' && 'Agendados & Confirmados'}
                        </h1>
                        <span className={`px-2.5 py-0.5 rounded-full text-[9.5px] font-bold uppercase tracking-wider border backdrop-blur-sm ${
                            activeTab === 'pending' ? 'bg-amber-100/80 text-amber-800 border-amber-200/80' :
                            activeTab === 'sus' ? 'bg-blue-100/80 text-blue-800 border-blue-200/80' :
                            'bg-emerald-100/80 text-emerald-800 border-emerald-200/80'
                        }`}>
                            {activeTab === 'pending' && 'Pendentes'}
                            {activeTab === 'sus' && 'Aguardando SUS'}
                            {activeTab === 'official' && 'Agendados'}
                        </span>
                    </div>
                    <p className="text-slate-500 text-xs md:text-sm font-medium">
                        {activeTab === 'pending' && 'Controle de retornos e solicitações pendentes de agendamento na fila de espera geral'}
                        {activeTab === 'sus' && 'Pacientes aguardando encaminhamento ou vaga no Sistema Único de Saúde (SUS)'}
                        {activeTab === 'official' && 'Histórico e gestão de agendamentos confirmados e convertidos'}
                    </p>
                </div>

                <div className="flex flex-wrap sm:flex-nowrap glass-pill p-1.5 rounded-2xl shrink-0 relative z-10 gap-1.5">
                    <button
                        onClick={() => { setActiveTab('pending'); setSelectedIds([]); }}
                        className={`flex-1 sm:flex-none whitespace-nowrap px-3.5 sm:px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer lumen-tab-btn ${activeTab === 'pending' ? 'lumen-tab-btn-active text-slate-900' : 'lumen-tab-btn-inactive text-slate-500 hover:text-slate-800'}`}
                    >
                        Pendentes
                        {globalCounts.pending > 0 && (
                            <span className="lumen-pending-count bg-amber-500 text-white text-[10px] font-bold px-2 py-0.5 rounded-full">
                                {globalCounts.pending}
                            </span>
                        )}
                    </button>
                    <button
                        onClick={() => { setActiveTab('sus'); setSelectedIds([]); }}
                        className={`flex-1 sm:flex-none whitespace-nowrap px-3.5 sm:px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer lumen-tab-btn ${activeTab === 'sus' ? 'lumen-tab-btn-active text-slate-900' : 'lumen-tab-btn-inactive text-slate-500 hover:text-slate-800'}`}
                    >
                        Fila SUS
                        {globalCounts.sus > 0 && (
                            <span className="lumen-sus-count bg-blue-600 text-white text-[10px] font-bold px-2 py-0.5 rounded-full">
                                {globalCounts.sus}
                            </span>
                        )}
                    </button>
                    <button
                        onClick={() => { setActiveTab('official'); setSelectedIds([]); }}
                        className={`flex-1 sm:flex-none whitespace-nowrap px-3.5 sm:px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer lumen-tab-btn ${activeTab === 'official' ? 'lumen-tab-btn-active text-slate-900' : 'lumen-tab-btn-inactive text-slate-500 hover:text-slate-800'}`}
                    >
                        Agendados
                        {globalCounts.official > 0 && (
                            <span className={`lumen-official-count bg-emerald-600 text-white text-[10px] font-bold px-2 py-0.5 rounded-full ${appointments.some(a => a.status === 'official' && !seenIds.official.includes(a.id)) ? 'animate-pulse' : ''}`}>
                                {globalCounts.official}
                            </span>
                        )}
                    </button>
                </div>
            </div>

            {/* Export & Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 mb-4">
                <div className="flex flex-wrap items-center gap-2">
                    <button
                        onClick={exportToExcel}
                        className="bg-emerald-50/85 text-emerald-700 px-3 py-2 rounded-xl text-[11px] font-bold uppercase tracking-wider border border-emerald-200/70 hover:bg-emerald-100/90 transition-colors flex items-center gap-1.5 shadow-2xs cursor-pointer whitespace-nowrap"
                    >
                        <FileSpreadsheet size={14} />
                        Excel
                    </button>
                    <button
                        onClick={exportToPDF}
                        className="bg-rose-50/85 text-rose-700 px-3 py-2 rounded-xl text-[11px] font-bold uppercase tracking-wider border border-rose-200/70 hover:bg-rose-100/90 transition-colors flex items-center gap-1.5 shadow-2xs cursor-pointer whitespace-nowrap"
                    >
                        <FileText size={14} />
                        PDF
                    </button>

                    <div className="h-6 w-px bg-slate-300/60 mx-0.5 hidden sm:block" />

                    <button
                        onClick={() => setIsRecycleBinOpen(true)}
                        className="bg-white/75 text-slate-500 hover:text-slate-800 px-3 py-2 rounded-xl text-[11px] font-bold uppercase tracking-wider border border-slate-200/80 hover:bg-slate-200/75 hover:border-slate-300 transition-colors flex items-center gap-1.5 shadow-2xs cursor-pointer whitespace-nowrap"
                        title="Lixeira de Agendamentos"
                    >
                        <Trash2 size={13} />
                        Lixeira
                    </button>

                    <button
                        onClick={() => setFilters(prev => ({ ...prev, onlyUrgent: !prev.onlyUrgent }))}
                        className={`px-3 py-2 rounded-xl text-[11px] font-bold uppercase tracking-wider transition-colors flex items-center gap-1.5 shadow-2xs border cursor-pointer whitespace-nowrap ${filters.onlyUrgent
                            ? 'bg-gradient-to-r from-rose-600 to-rose-500 text-white border-rose-500 shadow-rose-500/20'
                            : 'bg-white/75 text-slate-500 border-slate-200/80 hover:bg-rose-50/90 hover:text-rose-600 hover:border-rose-300'
                            }`}
                    >
                        <CircleAlert size={13} />
                        Urgências
                    </button>

                    <button
                        onClick={() => setFilters(prev => ({ ...prev, hideInternal: !prev.hideInternal }))}
                        className={`px-3 py-2 rounded-xl text-[11px] font-bold uppercase tracking-wider transition-colors flex items-center gap-1.5 shadow-2xs border cursor-pointer whitespace-nowrap ${filters.hideInternal
                            ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-white border-amber-400 shadow-amber-500/20'
                            : 'bg-white/75 text-slate-500 border-slate-200/80 hover:bg-amber-50/90 hover:text-amber-700 hover:border-amber-300'
                            }`}
                        title={filters.hideInternal ? "Mostrar Pacientes Internos" : "Ocultar Pacientes Internos"}
                    >
                        {filters.hideInternal ? <EyeOff size={13} /> : <Eye size={13} />}
                        Internos
                    </button>
                </div>

                <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
                    <button
                        onClick={handleOpenNew}
                        className="flex items-center gap-1.5 bg-gradient-to-r from-indigo-600 to-blue-600 text-white px-3.5 py-2 rounded-xl text-[11px] font-bold uppercase tracking-wider shadow-md shadow-indigo-500/25 hover:from-indigo-500 hover:to-blue-500 transition-all active:scale-95 cursor-pointer border border-white/20 whitespace-nowrap"
                    >
                        <Plus size={15} />
                        Novo
                    </button>
                    <div className="glass-pill p-1 rounded-xl flex flex-wrap items-center gap-0.5">
                        {[
                            { id: 'oldest', label: 'Data: Antiga' },
                            { id: 'newest', label: 'Data: Recente' },
                            { id: 'az', label: 'Pac: A-Z' },
                            { id: 'za', label: 'Pac: Z-A' }
                        ].map(opt => (
                            <button
                                key={opt.id}
                                onClick={() => setSortOrder(opt.id as any)}
                                className={`px-2 sm:px-2.5 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-all cursor-pointer whitespace-nowrap ${sortOrder === opt.id
                                    ? 'bg-white text-indigo-600 shadow-xs ring-1 ring-slate-200/70'
                                    : 'text-slate-500 hover:text-slate-800'
                                    }`}
                            >
                                {opt.label}
                            </button>
                        ))}
                    </div>
                    <p className="text-[10px] text-slate-500 font-bold uppercase tracking-[0.12em] bg-white/60 px-2.5 py-1.5 rounded-lg border border-white/80 whitespace-nowrap">
                        Exibindo {paginatedAppointments.length} de {filteredAppointments.length} registros
                    </p>
                </div>
            </div>

            {/* Filters Bar Liquid Glass (unificado, sem caixa dentro de caixa) */}
            <div className="glass-panel p-4 md:p-5 rounded-3xl mb-5 relative z-20">
                <div className="flex items-center justify-between mb-3.5">
                    <div className="flex items-center gap-2 text-slate-700 font-bold text-[11px] uppercase tracking-widest leading-none">
                        <SlidersHorizontal size={13} className="text-teal-600" />
                        Refinar Busca
                        {(activeFiltersCount > 0 || filters.month !== '') && (
                            <span className="bg-teal-500 text-white px-1.5 py-0.5 rounded-md text-[10px] animate-in zoom-in">
                                {filters.month ? activeFiltersCount + 1 : activeFiltersCount}
                            </span>
                        )}
                        {isPending && (
                            <div className="w-3 h-3 border-2 border-teal-500 border-t-transparent rounded-full animate-spin" />
                        )}
                    </div>
                    {(activeFiltersCount > 0 || filters.month !== '') && (
                        <button
                            onClick={clearFilters}
                            className="text-[10px] font-bold text-rose-600 hover:text-rose-700 uppercase tracking-wider flex items-center gap-1 transition-colors cursor-pointer"
                        >
                            <X size={12} />
                            Limpar Filtros
                        </button>
                    )}
                </div>
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                        {/* Row 1 */}
                        <div className="md:col-span-6">
                            <div className="relative">
                                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={20} />
                                <input
                                    type="text"
                                    placeholder="Buscar por paciente, médico ou especialidade..."
                                    className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:ring-2 focus:ring-blue-500 outline-none transition-all"
                                    value={searchTerm}
                                    onChange={(e) => setSearchTerm(e.target.value)}
                                />
                            </div>
                        </div>
                        <div className="md:col-span-3">
                            <ModernMonthPicker
                                value={filters.month}
                                onChange={(val) => handleFilterChange('month', val)}
                            />
                        </div>
                        <div className="md:col-span-3">
                            <ModernSelect
                                value={filters.type || 'all'}
                                options={[
                                    { value: 'all', label: 'Todos os Tipos' },
                                    { value: 'Primeira Consulta', label: 'Primeira Consulta' },
                                    { value: 'Retorno', label: 'Retorno' },
                                    { value: 'Sessão', label: 'Sessão' },
                                ]}
                                onChange={(val) => handleFilterChange('type', val === 'all' ? '' : val)}
                                placeholder="Tipo"
                            />
                        </div>

                        <div className="md:col-span-6" ref={specRef}>
                            <div className="relative">
                                <Stethoscope className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                                <input
                                    type="text"
                                    placeholder="Buscar Especialidade..."
                                    className="w-full pl-10 pr-10 py-2.5 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:ring-2 focus:ring-blue-500 outline-none transition-all text-sm font-medium"
                                    value={specialtySearch}
                                    onChange={(e) => {
                                        setSpecialtySearch(e.target.value);
                                        setIsSpecDropdownOpen(true);
                                        setActiveSpecIndex(0); // Reset to first item on search
                                    }}
                                    onFocus={() => setIsSpecDropdownOpen(true)}
                                    onKeyDown={(e) => {
                                        if (!isSpecDropdownOpen) return;
                                        if (e.key === 'ArrowDown') {
                                            e.preventDefault();
                                            setActiveSpecIndex(prev => (prev < filteredSpecialtiesList.length - 1 ? prev + 1 : prev));
                                        } else if (e.key === 'ArrowUp') {
                                            e.preventDefault();
                                            setActiveSpecIndex(prev => (prev > -1 ? prev - 1 : prev));
                                        } else if (e.key === 'Enter') {
                                            e.preventDefault();
                                            if (activeSpecIndex >= 0 && activeSpecIndex < filteredSpecialtiesList.length) {
                                                const selected = filteredSpecialtiesList[activeSpecIndex];
                                                handleFilterChange('specialty', selected.id);
                                                setSpecialtySearch(selected.name);
                                                setIsSpecDropdownOpen(false);
                                            } else if (activeSpecIndex === -1) {
                                                // "Todas" selected
                                                handleFilterChange('specialty', '');
                                                setSpecialtySearch('');
                                                setIsSpecDropdownOpen(false);
                                            }
                                        } else if (e.key === 'Escape') {
                                            e.preventDefault();
                                            setIsSpecDropdownOpen(false);
                                            // Revert
                                            if (!filters.specialty) {
                                                setSpecialtySearch('');
                                            } else {
                                                const sel = specialties.find(s => s.id === filters.specialty);
                                                if (sel) setSpecialtySearch(sel.name);
                                            }
                                        } else if (e.key === 'Tab') {
                                            setIsSpecDropdownOpen(false);
                                            // on Tab out, ensure we don't leave mess
                                            if (!filters.specialty) {
                                                setSpecialtySearch('');
                                            } else {
                                                const sel = specialties.find(s => s.id === filters.specialty);
                                                if (sel) setSpecialtySearch(sel.name);
                                            }
                                        }
                                    }}
                                />
                                <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-1">
                                    {(filters.specialty || specialtySearch) && (
                                        <button
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                handleFilterChange('specialty', '');
                                                setSpecialtySearch('');
                                                setIsSpecDropdownOpen(false);
                                            }}
                                            className="p-1 hover:bg-slate-200 rounded-full text-slate-400 transition-colors"
                                        >
                                            <X size={14} />
                                        </button>
                                    )}
                                    {isSpecDropdownOpen ? <ChevronUp size={16} className="text-slate-400" /> : <ChevronDown size={16} className="text-slate-400" />}
                                </div>

                                {isSpecDropdownOpen && (
                                    <div className="absolute z-[110] left-0 right-0 mt-1 glass-dropdown lumen-modal-enter rounded-xl max-h-60 overflow-y-auto overflow-x-hidden">
                                        <div className="p-1.5 space-y-0.5">
                                            <button
                                                tabIndex={-1}
                                                onClick={() => {
                                                    handleFilterChange('specialty', '');
                                                    setSpecialtySearch('');
                                                    setIsSpecDropdownOpen(false);
                                                }}
                                                className={`lumen-dropdown-item w-full text-left px-3.5 py-2 text-xs font-bold text-slate-600 rounded-lg uppercase tracking-widest cursor-pointer ${activeSpecIndex === -1 ? 'lumen-dropdown-item-active' : ''}`}
                                            >
                                                Todas Especialidades
                                            </button>
                                            {filteredSpecialtiesList.map((spec, index) => (
                                                <button
                                                    key={spec.id}
                                                    tabIndex={-1}
                                                    id={`spec-option-${index}`}
                                                    onClick={() => {
                                                        handleFilterChange('specialty', spec.id);
                                                        setSpecialtySearch(spec.name);
                                                        setIsSpecDropdownOpen(false);
                                                    }}
                                                    className={`lumen-dropdown-item w-full text-left px-3.5 py-2.5 text-sm rounded-lg flex items-center justify-between cursor-pointer ${filters.specialty === spec.id || index === activeSpecIndex ? 'lumen-dropdown-item-active' : 'text-slate-800'}`}
                                                >
                                                    {spec.name}
                                                </button>
                                            ))}
                                            {filteredSpecialtiesList.length === 0 && (
                                                <div className="px-4 py-3 text-xs text-slate-400 italic">Nenhuma especialidade encontrada</div>
                                            )}
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                        <div className="md:col-span-6" ref={docRef}>
                            <div className="relative">
                                <User className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                                <input
                                    type="text"
                                    placeholder="Buscar Médico..."
                                    className="w-full pl-10 pr-10 py-2.5 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:ring-2 focus:ring-blue-500 outline-none transition-all text-sm font-medium"
                                    value={doctorSearch}
                                    onChange={(e) => {
                                        setDoctorSearch(e.target.value);
                                        setIsDocDropdownOpen(true);
                                        setActiveDocIndex(0);
                                    }}
                                    onFocus={() => setIsDocDropdownOpen(true)}
                                    onKeyDown={(e) => {
                                        if (!isDocDropdownOpen) return;
                                        if (e.key === 'ArrowDown') {
                                            e.preventDefault();
                                            setActiveDocIndex(prev => (prev < filteredDoctorsList.length - 1 ? prev + 1 : prev));
                                        } else if (e.key === 'ArrowUp') {
                                            e.preventDefault();
                                            setActiveDocIndex(prev => (prev > -2 ? prev - 1 : prev));
                                        } else if (e.key === 'Enter') {
                                            e.preventDefault();
                                            if (activeDocIndex >= 0 && activeDocIndex < filteredDoctorsList.length) {
                                                const selected = filteredDoctorsList[activeDocIndex];
                                                handleFilterChange('doctor', selected.id);
                                                setDoctorSearch(selected.name);
                                                setIsDocDropdownOpen(false);
                                            } else if (activeDocIndex === -1) {
                                                handleFilterChange('doctor', '');
                                                setDoctorSearch('');
                                                setIsDocDropdownOpen(false);
                                            } else if (activeDocIndex === -2) {
                                                handleFilterChange('doctor', 'unassigned');
                                                setDoctorSearch('Sem Médico Definido');
                                                setIsDocDropdownOpen(false);
                                            }
                                        } else if (e.key === 'Escape') {
                                            e.preventDefault();
                                            setIsDocDropdownOpen(false);
                                            if (!filters.doctor) setDoctorSearch('');
                                            else {
                                                const sel = doctors.find(d => d.id === filters.doctor);
                                                if (sel) setDoctorSearch(sel.name);
                                            }
                                        } else if (e.key === 'Tab') {
                                            setIsDocDropdownOpen(false);
                                            if (!filters.doctor) setDoctorSearch('');
                                            else {
                                                const sel = doctors.find(d => d.id === filters.doctor);
                                                if (sel) setDoctorSearch(sel.name);
                                            }
                                        }
                                    }}
                                />
                                <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-1">
                                    {(filters.doctor || doctorSearch) && (
                                        <button
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                handleFilterChange('doctor', '');
                                                setDoctorSearch('');
                                                setIsDocDropdownOpen(false);
                                            }}
                                            className="p-1 hover:bg-slate-200 rounded-full text-slate-400 transition-colors"
                                        >
                                            <X size={14} />
                                        </button>
                                    )}
                                    {isDocDropdownOpen ? <ChevronUp size={16} className="text-slate-400" /> : <ChevronDown size={16} className="text-slate-400" />}
                                </div>

                                {isDocDropdownOpen && (
                                    <div className="absolute z-[110] left-0 right-0 mt-1 glass-dropdown lumen-modal-enter rounded-xl max-h-60 overflow-y-auto overflow-x-hidden">
                                        <div className="p-1.5 space-y-0.5">
                                            <button
                                                tabIndex={-1}
                                                onClick={() => {
                                                    handleFilterChange('doctor', '');
                                                    setDoctorSearch('');
                                                    setIsDocDropdownOpen(false);
                                                }}
                                                className={`lumen-dropdown-item w-full text-left px-3.5 py-2 text-xs font-bold text-slate-600 rounded-lg uppercase tracking-widest cursor-pointer ${activeDocIndex === -1 ? 'lumen-dropdown-item-active' : ''}`}
                                            >
                                                Todos os Médicos
                                            </button>
                                            <button
                                                tabIndex={-1}
                                                onClick={() => {
                                                    handleFilterChange('doctor', 'unassigned');
                                                    setDoctorSearch('Sem Médico Definido');
                                                    setIsDocDropdownOpen(false);
                                                }}
                                                className={`lumen-dropdown-item w-full text-left px-3.5 py-2 text-xs font-bold text-rose-500 rounded-lg uppercase tracking-widest cursor-pointer ${activeDocIndex === -2 ? 'lumen-dropdown-item-active' : ''}`}
                                            >
                                                Sem Médico Definido (Qualquer Um)
                                            </button>
                                            {filteredDoctorsList.map((doc, index) => (
                                                <button
                                                    key={doc.id}
                                                    tabIndex={-1}
                                                    id={`doc-option-${index}`}
                                                    onClick={() => {
                                                        handleFilterChange('doctor', doc.id);
                                                        setDoctorSearch(doc.name);
                                                        setIsDocDropdownOpen(false);
                                                    }}
                                                    className={`lumen-dropdown-item w-full text-left px-3.5 py-2.5 text-sm rounded-lg flex items-center justify-between cursor-pointer ${filters.doctor === doc.id || index === activeDocIndex ? 'lumen-dropdown-item-active' : 'text-slate-800'}`}
                                                >
                                                    {doc.name}
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Row 3: Advanced Date Filters */}
                    </div>
                </div>

                {/* List Header with Select All (Página atual - 15 por página) */}
                {!loading && paginatedAppointments.length > 0 && (
                    <div className="flex items-center justify-between px-4 py-2.5 mb-3 glass-panel rounded-2xl">
                        <button
                            onClick={toggleSelectAll}
                            className="flex items-center gap-2.5 text-[10px] font-bold text-slate-600 uppercase tracking-[0.14em] hover:text-teal-700 transition-colors cursor-pointer"
                        >
                            {allOnPageSelected ? <CheckSquare size={16} className="text-teal-600" /> : <Square size={16} className="text-slate-400" />}
                            Selecionar todos da página ({selectedOnPageCount} / {paginatedAppointments.length})
                        </button>
                        <span className="text-[10px] font-semibold text-slate-400">
                            Página {currentPage} de {Math.max(totalPages, 1)}
                        </span>
                    </div>
                )}

                {/* List */}
                <div className="space-y-3">
                    {loading ? (
                        <div className="text-center py-20">
                            <div className="inline-block w-8 h-8 border-4 border-teal-500 border-t-transparent rounded-full animate-spin mb-4" />
                            <p className="text-slate-400 text-xs font-bold uppercase tracking-[0.25em]">Sincronizando Banco de Dados...</p>
                        </div>
                    ) : filteredAppointments.length === 0 ? (
                        <div className="glass-panel rounded-3xl p-16 text-center">
                            <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-slate-100/80 text-slate-300 mb-5">
                                <Calendar size={34} />
                            </div>
                            <h3 className="text-lg font-extrabold text-slate-900 mb-2">Nada por aqui!</h3>
                            <button onClick={clearFilters} className="bg-slate-900 text-white px-6 py-2.5 rounded-xl font-bold text-xs uppercase tracking-wider hover:bg-slate-800 transition-colors cursor-pointer">Limpar Filtros</button>
                        </div>
                    ) : (
                        paginatedAppointments.map((apt) => (
                                <AppointmentItem
                                    key={apt.id}
                                    apt={apt}
                                    isSelected={selectedIds.includes(apt.id)}
                                    isCompleting={completingIds.includes(apt.id)}
                                    isHighlighted={highlightId === apt.id}
                                    onToggle={toggleSelect}
                                    onEdit={(a) => {
                                        setModalMode('edit');
                                        setSelectedAppointment(a);
                                        setIsModalOpen(true);
                                    }}
                                    onDelete={handleDelete}
                                    onMarkOfficial={handleMarkOfficial}
                                    addToast={addToast}
                                    isAdmin={isAdmin}
                                    systemSettings={systemSettings}
                                    activeTab={activeTab}
                                    queueInfo={getQueuePosition(apt.id, apt.specialty_id, apt.type)}
                                />
                        ))
                    )}
                </div>

                {/* Pagination Controls */}
                {!loading && filteredAppointments.length > ITEMS_PER_PAGE && (
                    <div className="mt-6 flex items-center justify-between glass-panel px-5 py-3.5 rounded-2xl">
                        <div className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                            Página {currentPage} de {totalPages} • {filteredAppointments.length} no total
                        </div>
                        <div className="flex items-center gap-2">
                            <button onClick={() => setCurrentPage(prev => Math.max(prev - 1, 1))} disabled={currentPage === 1} className="px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-wider bg-white/80 hover:bg-white border border-slate-200/80 text-slate-600 disabled:opacity-40 cursor-pointer transition-all">Anterior</button>
                            <button onClick={() => setCurrentPage(prev => Math.min(prev + 1, totalPages))} disabled={currentPage === totalPages} className="px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-wider bg-slate-900 hover:bg-slate-800 text-white disabled:opacity-40 cursor-pointer transition-all shadow-sm">Próximo</button>
                        </div>
                    </div>
                )}

                {/* Floating Bulk Action Bar */}
                {selectedIds.length > 0 && isAdmin && (
                    <div className="fixed bottom-10 left-0 right-0 z-[100] flex justify-center px-4 pointer-events-none">
                        <div className="pointer-events-auto bg-[#0f172a] text-white h-14 px-6 rounded-full shadow-2xl flex items-center gap-6 border border-white/10">
                            <span className="text-[10px] font-black uppercase tracking-widest">{selectedIds.length} Selecionados</span>
                            <div className="w-px h-6 bg-white/10" />
                            <button onClick={() => setSelectedIds([])} className="text-[10px] font-black uppercase text-slate-400 hover:text-white">Descartar</button>
                            <button onClick={handleBulkDelete} className="bg-rose-600 text-white h-10 px-6 rounded-full font-black text-[10px] uppercase hover:bg-rose-500 flex items-center gap-2">
                                <Trash2 size={14} /> Excluir
                            </button>
                        </div>
                    </div>
                )}

                <AppointmentModal
                    isOpen={isModalOpen}
                    onClose={() => {
                        setIsModalOpen(false);
                        setModalMode('create');
                        setSelectedAppointment(null);
                    }}
                    mode={modalMode}
                    appointmentId={selectedAppointment?.id}
                    initialType={initialType || selectedAppointment?.type}
                    initialData={selectedAppointment}
                    onSuccess={async (returnedId?: string, returnedDate?: string, returnedStatus?: string) => {
                        setIsModalOpen(false);
                        
                        let targetTab = activeTab;
                        if (returnedStatus) {
                            targetTab = returnedStatus === 'official' ? 'official' : (returnedStatus === 'waiting_sus' ? 'sus' : 'pending');
                            if (activeTab !== targetTab) {
                                setActiveTab(targetTab);
                                // await a small tick for the state to flush so that fetchData fetches the right tab
                                await new Promise(r => setTimeout(r, 50));
                            }
                        }

                        // We await fetchData so that the appointment is loaded locally
                        await fetchData();

                        if (returnTo && returnedId) {
                            navigate(returnTo, { state: { highlightId: returnedId, highlightDate: returnedDate } });
                        } else if (returnedId) {
                            setHighlightId(returnedId);
                            setTimeout(() => setHighlightId(null), 7000);
                        }
                    }}
                />

                <RecycleBinModal
                    isOpen={isRecycleBinOpen}
                    onClose={() => setIsRecycleBinOpen(false)}
                    onRestored={fetchData}
                />

                <ConfirmModal
                    isOpen={confirmModal.isOpen}
                    onClose={() => setConfirmModal(prev => ({ ...prev, isOpen: false }))}
                    onConfirm={confirmModal.onConfirm}
                    title={confirmModal.title}
                    message={confirmModal.message}
                    type={confirmModal.type}
                />
        </div>
    );
};


const AppointmentItem = React.memo<{
    apt: Appointment;
    isSelected: boolean;
    isCompleting?: boolean;
    isHighlighted: boolean;
    onToggle: (id: string) => void;
    onEdit: (apt: Appointment) => void;
    onDelete: (id: string) => void;
    onMarkOfficial: (id: string, currentStatus: string) => void;
    addToast: (msg: string, type: 'success' | 'error' | 'info' | 'warning') => void;
    isAdmin: boolean;
    systemSettings: Record<string, string>;
    activeTab: string;
    queueInfo?: { pos: number; total: number } | null;
}>(({ apt, isSelected, isCompleting = false, isHighlighted, onToggle, onEdit, onDelete, onMarkOfficial, addToast, isAdmin, systemSettings, activeTab, queueInfo }) => {
    
    const handleWhatsApp = (e: React.MouseEvent) => {
        e.stopPropagation();
        const rawPhone = apt.patients?.phone;
        if (!rawPhone) return;

        // Ensure we only use the first number if multiple are present
        const phone = rawPhone.split('/')[0].trim();

        // Only use template for 'pending' or 'sus' tabs (Waitlist/Queue)
        if (activeTab === 'pending' || activeTab === 'sus') {
            const template = systemSettings['whatsapp_template_vaga_disponivel'] || 
                "Olá, falo em nome do {clinica}\n\nPaciente {paciente} deixou o nome na lista de espera para {especialidade}. Tivemos uma desistência com o médico {medico}, no dia {data} às {hora} horas. Tem interesse na consulta?";
            
            const message = processWhatsAppTemplate(template, {
                paciente: apt.patients?.name || '',
                especialidade: apt.specialty?.name || apt.doctors?.spec?.name || '',
                medico: apt.doctors?.name || '',
                data: format(parseISO(apt.date), 'dd/MM/yyyy'),
                hora: format(parseISO(apt.date), 'HH:mm'),
                horas: format(parseISO(apt.date), 'HH:mm'),
                clinica: systemSettings['clinic_name'] || 'CIS - Centro Integrado de Saúde'
            });

            openWhatsApp(phone, message);
        } else {
            // Default blank chat for other tabs
            openWhatsApp(phone);
        }
    };

    const showChecked = apt.status === 'official' || isCompleting;

    return (
        <div
            id={`apt-${apt.id}`}
            onClick={() => onToggle(apt.id)}
            onMouseMove={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                e.currentTarget.style.setProperty('--mx', `${e.clientX - rect.left}px`);
                e.currentTarget.style.setProperty('--my', `${e.clientY - rect.top}px`);
            }}
            className={`glass-spotlight group flex flex-col md:flex-row md:items-center justify-between p-4 md:px-5 md:py-4 rounded-2xl cursor-pointer relative overflow-hidden ${
                isCompleting
                ? 'apt-completing border border-emerald-400 bg-emerald-50/90'
                : isHighlighted
                ? 'glass-card lumen-card-highlighted scale-[1.008] animate-in slide-in-from-top-2 duration-500'
                : isSelected
                ? 'glass-card border-teal-400 bg-teal-50/45 ring-1 ring-teal-500/30 translate-x-0.5'
                : apt.status === 'absent_justified'
                ? 'glass-card glass-card-hover border-amber-200/80 bg-amber-50/50'
                : apt.status === 'absent'
                ? 'glass-card glass-card-hover border-rose-200/80 bg-rose-50/50'
                : 'glass-card glass-card-hover'
            } ${apt.status === 'urgent' ? 'lumen-urgent-card' : ''}`}
        >
            <div className="flex items-start gap-3.5 min-w-0 flex-1">
                {/* Checkbox de Agendamento com micro-animação */}
                <div
                    className="mt-1 shrink-0"
                    onClick={e => { e.stopPropagation(); onMarkOfficial(apt.id, apt.status); }}
                    title={apt.status === 'official' ? 'Marcar como Pendente' : 'Marcar como Agendado'}
                >
                    <div className={`w-6 h-6 rounded-lg flex items-center justify-center transition-all duration-200 ${
                        showChecked
                            ? 'bg-gradient-to-br from-teal-500 to-emerald-600 text-white shadow-md shadow-teal-500/30 scale-105'
                            : 'bg-white/90 text-slate-300 border-2 border-slate-200/90 group-hover:border-teal-400 group-hover:bg-teal-50/80 group-hover:scale-105'
                    }`}>
                        <Check size={14} strokeWidth={3} className={`transition-all duration-200 ${showChecked ? 'opacity-100 scale-100' : 'opacity-0 scale-50 group-hover:opacity-40 group-hover:text-teal-500'}`} />
                    </div>
                </div>

                <div className="flex-1 min-w-0">
                    {/* Linha 1: Nome em destaque + Tags secundárias bem discretas */}
                    <div className="flex items-center flex-wrap gap-1.5 mb-1.5">
                        <div className="flex items-center gap-1.5 mr-1 group/name">
                            <h3 className="font-extrabold text-slate-900 text-[15.5px] leading-tight tracking-tight">
                                {apt.patients?.name || `Paciente sem nome (ID: ${apt.id.slice(0, 8)})`}
                            </h3>
                            <button
                                onClick={(e) => { e.stopPropagation(); copyToClipboard(apt.patients?.name || '', 'Nome', addToast); }}
                                className="p-1 hover:bg-white/80 rounded-md transition-all text-slate-400 hover:text-indigo-600"
                                title="Copiar Nome"
                            >
                                <Copy size={11} />
                            </button>
                        </div>
                        {isHighlighted && (
                            <span className="flex items-center gap-1 bg-emerald-500 text-white px-2 py-0.5 rounded-full text-[8.5px] font-black uppercase tracking-wider shadow-[0_0_12px_rgba(16,185,129,0.5)] animate-pulse">
                                Agendado Agora
                            </span>
                        )}
                        {apt.patients?.condition === 'priority' && (
                            <span className="flex items-center gap-1 bg-amber-100/75 text-amber-700 px-1.5 py-0.5 rounded text-[8px] font-semibold uppercase tracking-wider border border-amber-200/70">
                                <Star size={7.5} fill="currentColor" />
                                Prioridade
                            </span>
                        )}
                        {apt.is_internal_referral && (
                            <span className="lumen-internal-badge flex items-center gap-1 px-1.5 py-0.5 rounded text-[8px] font-semibold uppercase tracking-wider">
                                <Star size={7.5} fill="currentColor" />
                                Médico Interno
                            </span>
                        )}
                        {apt.patients?.condition === 'dpoc' && (
                            <span className="flex items-center gap-1 bg-indigo-100/75 text-indigo-700 px-1.5 py-0.5 rounded text-[8px] font-semibold uppercase tracking-wider border border-indigo-200/70">
                                <Activity size={7.5} />
                                DPOC
                            </span>
                        )}
                        {queueInfo && (
                            <span className="flex items-center gap-1 bg-sky-50/85 text-sky-700 px-1.5 py-0.5 rounded text-[8px] font-semibold uppercase tracking-wider border border-sky-200/50" title={`Posição ${queueInfo.pos} de ${queueInfo.total} na fila para esta especialidade`}>
                                <Users size={7.5} />
                                Posição {queueInfo.pos}/{queueInfo.total}
                            </span>
                        )}
                        {(apt.treatment_plans?.is_sus || apt.patients?.is_sus) && (
                            <span className="flex items-center gap-1 bg-teal-100/75 text-teal-700 px-1.5 py-0.5 rounded text-[8px] font-semibold uppercase tracking-wider border border-teal-200/70">
                                SUS
                            </span>
                        )}
                        <PatientWaitingBadge patientId={apt.patient_id} currentAppointmentId={apt.id} patientName={apt.patients?.name || ''} />
                        <span className={`px-1.5 py-0.5 rounded text-[8px] font-semibold uppercase tracking-wider border ${apt.type === 'Avaliação' ? 'bg-amber-50/90 text-amber-700 border-amber-200/70' : apt.type === 'Primeira Consulta' ? 'bg-indigo-50/75 text-indigo-700 border-indigo-200/50' : 'bg-emerald-50/75 text-emerald-700 border-emerald-200/50'}`}>
                            {apt.type}
                        </span>
                        {Boolean(apt.patients?.unexcused_absences && apt.patients.unexcused_absences > 0) && (
                            <span className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-100/75 text-rose-700 text-[8px] font-semibold uppercase tracking-wider border border-rose-200/70" title={`Paciente com ${apt.patients?.unexcused_absences} falta(s) registrada(s)`}>
                                <AlertCircle size={8.5} className="text-rose-600" />
                                {apt.patients?.unexcused_absences} Falta{apt.patients?.unexcused_absences && apt.patients.unexcused_absences > 1 ? 's' : ''}
                            </span>
                        )}
                        {apt.status === 'urgent' && (
                            <span className="lumen-urgent-pill flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-500 text-white text-[8px] font-semibold uppercase tracking-wider shadow-xs">
                                <CircleAlert size={8.5} />
                                Urgente
                            </span>
                        )}
                        {apt.status === 'try_sooner' && (
                            <span className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500 text-white text-[8px] font-semibold uppercase tracking-wider shadow-xs">
                                <Clock size={8.5} />
                                Tentar Antes
                            </span>
                        )}
                        {apt.status === 'official' && (
                            <span className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-indigo-600 text-white text-[8px] font-semibold uppercase tracking-wider shadow-xs">
                                <Check size={8.5} />
                                Confirmado
                            </span>
                        )}
                        {apt.status === 'absent' && (
                            <span className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-600 text-white text-[8px] font-semibold uppercase tracking-wider shadow-xs">
                                <XCircle size={8.5} />
                                Falta
                            </span>
                        )}
                        {apt.status === 'absent_justified' && (
                            <span className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500 text-white text-[8px] font-semibold uppercase tracking-wider shadow-xs">
                                <AlertCircle size={8.5} />
                                Falta Justificada
                            </span>
                        )}
                    </div>

                    {/* Linha 2: Dados Pessoais mais sutis em tom cinza */}
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mb-2">
                        {apt.patients?.birth_date && (
                            <div className="flex items-center gap-1 group/birth">
                                <span className="text-[8.5px] font-semibold text-slate-400 uppercase tracking-wider">Nasc:</span>
                                <span className="text-[10.5px] font-medium text-slate-500">{apt.patients.birth_date.split('-').reverse().join('/')}</span>
                                <button
                                    onClick={(e) => { e.stopPropagation(); copyToClipboard(apt.patients?.birth_date?.split('-').reverse().join('/') || '', 'Data de Nascimento', addToast); }}
                                    className="p-0.5 hover:bg-white rounded transition-all text-slate-400 hover:text-indigo-600"
                                    title="Copiar Data"
                                >
                                    <Copy size={10} />
                                </button>
                            </div>
                        )}
                        {apt.patients?.cpf && (
                            <div className="flex items-center gap-1 group/cpf">
                                <span className="text-[8.5px] font-semibold text-slate-400 uppercase tracking-wider">CPF:</span>
                                <span className="text-[10.5px] font-medium text-slate-500">{apt.patients.cpf}</span>
                                <button
                                    onClick={(e) => { e.stopPropagation(); copyToClipboard(apt.patients?.cpf || '', 'CPF', addToast); }}
                                    className="p-0.5 hover:bg-white rounded transition-all text-slate-400 hover:text-indigo-600"
                                    title="Copiar CPF"
                                >
                                    <Copy size={10} />
                                </button>
                            </div>
                        )}
                        {apt.patients?.phone && (
                            <div className="flex items-center gap-1 group/phone">
                                <span className="text-[8.5px] font-semibold text-slate-400 uppercase tracking-wider">Tel:</span>
                                <span className="text-[10.5px] font-medium text-slate-500">{apt.patients.phone}</span>
                                <div className="flex items-center gap-0.5">
                                    <button
                                        onClick={(e) => { e.stopPropagation(); copyToClipboard(apt.patients?.phone || '', 'Telefone', addToast); }}
                                        className="p-0.5 hover:bg-white rounded text-slate-400 hover:text-indigo-600 transition-all"
                                        title="Copiar Telefone"
                                    >
                                        <Copy size={10} />
                                    </button>
                                    <button
                                        onClick={handleWhatsApp}
                                        className="p-1 hover:bg-emerald-50 rounded-md text-emerald-500 hover:text-emerald-600 transition-all"
                                        title="Abrir WhatsApp"
                                    >
                                        <MessageCircle size={12} />
                                    </button>
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Linha 3: Profissional e Especialidade mais discretos */}
                    <div className="space-y-1">
                        <div className="flex items-center flex-wrap gap-1.5">
                            <div className="flex items-center gap-1 bg-white/65 border border-slate-200/60 px-1.5 py-0.5 rounded text-[9.5px] font-medium text-slate-500">
                                <Stethoscope size={10} className="text-slate-400" />
                                {apt.doctors?.name || 'Profissional Geral'}
                            </div>
                            <span className="text-teal-700 font-semibold uppercase text-[8.5px] tracking-wider bg-teal-50/70 px-1.5 py-0.5 rounded border border-teal-200/50">
                                {apt.specialty?.name || apt.doctors?.spec?.name}
                            </span>
                        </div>

                        {isSelected && (
                            <div className="flex items-center gap-4 text-[9px] text-slate-500 font-medium uppercase tracking-wider pt-1 animate-in fade-in duration-200">
                                <span className="flex items-center gap-1">
                                    <User size={10} className="text-slate-400" />
                                    Cadastrado por: <span className="text-slate-700 font-semibold">{apt.creator?.full_name?.split(' ')[0] || apt.creator?.email?.split('@')[0] || 'Sistema'}</span>
                                </span>
                                <span className="flex items-center gap-1">
                                    <Clock size={10} className="text-slate-400" />
                                    Inserido em: <span className="text-slate-700 font-semibold">{format(parseISO(apt.created_at), 'dd/MM/yyyy')}</span>
                                </span>
                            </div>
                        )}
                    </div>

                    {/* Observações compactas */}
                    {apt.notes && (() => {
                        const hasSeparator = apt.notes.includes('\n\nObservação: ');
                        const parts = apt.notes.split('\n\nObservação: ');
                        
                        let systemNotes = hasSeparator ? parts[0] : '';
                        let userNotes = hasSeparator ? parts[1] : parts[0];

                        if (!hasSeparator && (
                            apt.notes.startsWith('Consulta base realizada em:') || 
                            apt.notes.startsWith('[Encaminhamento Automático:') ||
                            apt.notes.includes('[SISTEMA]') || 
                            apt.notes.includes('Falta registrada manualmente')
                        )) {
                            systemNotes = apt.notes;
                            userNotes = '';
                        }

                        return (
                            <div className="mt-2 space-y-1">
                                {userNotes && (
                                    <div className="bg-amber-50/85 border border-amber-200/70 border-l-[3px] border-l-amber-500 px-2.5 py-1.5 rounded-r-lg animate-in fade-in slide-in-from-left-2 duration-300">
                                        <div className="flex items-center gap-1 mb-0.5">
                                            <Info size={10} className="text-amber-600" />
                                            <span className="text-[8px] font-bold text-amber-700 uppercase tracking-wider">Observação</span>
                                        </div>
                                        <p className="text-slate-800 text-[10.5px] font-bold leading-snug whitespace-pre-wrap">
                                            {userNotes}
                                        </p>
                                    </div>
                                )}
                                {systemNotes && (() => {
                                    const isSystemAlert = systemNotes.includes('[SISTEMA]') || systemNotes.includes('Falta registrada manualmente');
                                    return (
                                        <div className={`px-2 py-1 rounded-lg flex items-start gap-1.5 leading-snug ${
                                            isSystemAlert 
                                            ? 'bg-rose-50/70 border border-rose-200/60 text-rose-600 font-semibold text-[9px]' 
                                            : userNotes ? 'text-[9px] text-slate-400 font-medium' : 'text-[9.5px] text-slate-500 bg-white/60 border border-slate-200/50 italic'
                                        }`}>
                                            {!userNotes && <Info size={10} className={isSystemAlert ? 'text-rose-500 shrink-0 mt-0.5' : 'text-teal-500 shrink-0 mt-0.5'} />}
                                            <span className="whitespace-pre-wrap">
                                                {systemNotes
                                                    .replace('[SISTEMA]', '🚩')
                                                    .replace('Consulta base realizada em:', '📅 Base em:')
                                                    .replace('Período de retorno:', '⏳ Retorno:')}
                                            </span>
                                        </div>
                                    );
                                })()}
                            </div>
                        );
                    })()}
                </div>
            </div>

            <div className="flex items-center justify-between md:justify-end gap-5 mt-3.5 md:mt-0 pt-3 md:pt-0 border-t border-slate-100/80 md:border-none pl-9 md:pl-4 shrink-0">
                <div className="md:text-right">
                    <div className="text-[8px] font-bold text-slate-400 uppercase tracking-[0.14em] mb-0.5">
                        {apt.type === 'Primeira Consulta' ? 'Inclusão' : 'Previsão'}
                    </div>
                    <div className="text-[12.5px] font-bold text-slate-700 flex items-center gap-1.5 md:justify-end">
                        <Calendar size={12} className="text-teal-500" />
                        {format(parseISO(apt.date), 'dd/MM/yyyy')}
                    </div>
                </div>

                <div className="flex items-center gap-1" onClick={e => e.stopPropagation()}>
                    <button
                        onClick={() => onEdit(apt)}
                        className="p-2 text-slate-400 hover:text-teal-600 hover:bg-teal-50/90 rounded-xl transition-all active:scale-95 cursor-pointer"
                        title="Editar"
                    >
                        <Edit3 size={17} />
                    </button>
                    {isAdmin && (
                        <button
                            onClick={() => onDelete(apt.id)}
                            className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50/90 rounded-xl transition-all active:scale-95 cursor-pointer"
                            title="Mover para lixeira"
                        >
                            <Trash2 size={17} />
                        </button>
                    )}
                </div>
            </div>
        </div>
    );
});

export default AppointmentList;
