import React, { useState, useEffect } from 'react';
import { supabase } from '../services/supabase';
import { Save, User, X, Tag, Plus, Calendar, AlertCircle, Pencil, Copy, MessageCircle } from 'lucide-react';
import { Especialidade } from '../types';
import { useToast } from '../contexts/ToastContext';
import ModernDatePicker from './ui/ModernDatePicker';
import PatientSearchSelect from './ui/PatientSearchSelect';
import { copyToClipboard } from '../utils/clipboard';
import { openWhatsApp } from '../utils/whatsapp';
import PatientModal from './Modals/PatientModal';
import { formatPatientName } from '../utils/formatters';
import { normalizeString, includesNormalized } from '../utils/string';

interface Doctor {
  id: string;
  name: string;
  specialty_id: string;
}

interface FormPrimeiraConsultaProps {
  initialData?: any;
  syncedDraft?: {
    nonce: number;
    patientId: string;
    patientName: string;
    cpf: string;
    phone: string;
    phone2: string;
    birthDate: string;
    is_sus: boolean;
    condition?: string;
    notes: string;
  } | null;
  onSuccess?: (createdId?: string, createdDate?: string, createdStatus?: string) => void;
  isModal?: boolean;
}

interface SelectionRow {
  id: string;
  specialtyId: string;
  doctorId: string;
  specialtySearch: string;
  doctorSearch: string;
  isSpecOpen: boolean;
  isDocOpen: boolean;
  activeSpecIdx: number;
  activeDocIdx: number;
  filteredDoctors: Doctor[];
}

const FormPrimeiraConsulta = React.forwardRef<any, FormPrimeiraConsultaProps>(({ initialData, syncedDraft, onSuccess, isModal }, ref) => {
  const { addToast } = useToast();

  const [loading, setLoading] = useState(false);
  const [specialties, setSpecialties] = useState<Especialidade[]>([]);
  const [doctors, setDoctors] = useState<Doctor[]>([]);

  // Unified Selection State

  const [rows, setRows] = useState<SelectionRow[]>([{
    id: Math.random().toString(36).substr(2, 9),
    specialtyId: '',
    doctorId: '',
    specialtySearch: '',
    doctorSearch: '',
    isSpecOpen: false,
    isDocOpen: false,
    activeSpecIdx: -1,
    activeDocIdx: -1,
    filteredDoctors: []
  }]);

  // Patient and metadata state
  const [confirmConflictModal, setConfirmConflictModal] = useState<{
    isOpen: boolean;
    appointment: any;
    onConfirm: () => void;
  }>({ isOpen: false, appointment: null, onConfirm: () => {} });

  React.useImperativeHandle(ref, () => ({
    getFormData: () => formData
  }));

  const [formData, setFormData] = useState({
    patientId: '',
    patientName: '',
    phone: '',
    phone2: '',
    cpf: '',
    status: 'scheduled',
    notes: '',
    selectedDate: new Date().toISOString().split('T')[0],
    birthDate: '',
    condition: 'none' as 'none' | 'priority' | 'dpoc',
    is_sus: false,
    is_internal_referral: false
  });

  const calculatedAge = React.useMemo(() => {
    if (!formData.birthDate) return null;
    try {
      const birth = new Date(formData.birthDate);
      const today = new Date();
      let age = today.getFullYear() - birth.getFullYear();
      const m = today.getMonth() - birth.getMonth();
      if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) {
        age--;
      }
      return age;
    } catch (e) {
      return null;
    }
  }, [formData.birthDate]);

  const [showPhone2, setShowPhone2] = useState(false);
  const [isBlocked, setIsBlocked] = useState(false);

  // Sincroniza dados do paciente/observações quando usuário troca de aba no modal
  useEffect(() => {
    if (!syncedDraft) return;
    setFormData(prev => ({
      ...prev,
      patientId: syncedDraft.patientId || prev.patientId,
      patientName: syncedDraft.patientName || prev.patientName,
      cpf: syncedDraft.cpf || prev.cpf,
      phone: syncedDraft.phone || prev.phone,
      phone2: syncedDraft.phone2 || prev.phone2,
      birthDate: syncedDraft.birthDate || prev.birthDate,
      is_sus: syncedDraft.is_sus,
      condition: (syncedDraft.condition as any) || prev.condition,
      notes: syncedDraft.notes || prev.notes
    }));
    if (syncedDraft.phone2) setShowPhone2(true);
  }, [syncedDraft?.nonce]);
  const [patientAbsences, setPatientAbsences] = useState<{ [key: string]: number }>({});
  const [duplicateAlerts, setDuplicateAlerts] = useState<Array<{
    appointmentId: string;
    specialtyId: string;
    specialtyName: string;
    doctorName?: string;
    date: string;
    status: string;
    pos: number;
    total: number;
  }>>([]);
  const [showSusExclusive, setShowSusExclusive] = useState(false);
  const [isPatientModalOpen, setIsPatientModalOpen] = useState(false);

  // Global filtering based on search terms (will be used inside the mapped rows)
  const getFilteredSpecialties = (search: string, currentRowId: string) => {
    // Find IDs already selected in OTHER rows
    const alreadySelectedIds = rows
      .filter(r => r.id !== currentRowId && r.specialtyId)
      .map(r => r.specialtyId);

    return specialties.filter(s =>
      includesNormalized(s.name, search) &&
      !alreadySelectedIds.includes(s.id) &&
      (!s.is_sus_exclusive || showSusExclusive)
    );
  };

  const getFilteredDoctors = (row: SelectionRow) => {
    return row.filteredDoctors.filter(d =>
      includesNormalized(d.name, row.doctorSearch)
    );
  };

  useEffect(() => {
    fetchData();
  }, []);

  useEffect(() => {
    if (!formData.patientId) {
      setPatientAbsences({});
      return;
    }
    const fetchPatientAbsences = async () => {
      try {
        const { data, error } = await supabase
          .from('appointments')
          .select('specialty_id')
          .eq('patient_id', formData.patientId)
          .eq('status', 'absent')
          .is('deleted_at', null);
        if (!error && data) {
          const counts: { [key: string]: number } = {};
          data.forEach((a: any) => {
            if (a.specialty_id) {
              counts[a.specialty_id] = (counts[a.specialty_id] || 0) + 1;
            }
          });
          setPatientAbsences(counts);
        }
      } catch (err) {
        console.error('Error fetching patient absences:', err);
      }
    };
    fetchPatientAbsences();
  }, [formData.patientId]);

  const computeQueuePositionForEntry = async (appointmentId: string, specialtyId: string, status: string) => {
    try {
      let q = supabase
        .from('appointments')
        .select('id, status, is_internal_referral, date, created_at')
        .eq('specialty_id', specialtyId)
        .eq('type', 'Primeira Consulta')
        .is('deleted_at', null);

      if (status === 'waiting_sus') {
        q = q.eq('status', 'waiting_sus');
      } else {
        q = q.in('status', ['scheduled', 'urgent', 'try_sooner']);
      }

      const { data: queue } = await q;
      if (!queue || queue.length === 0) return { pos: 1, total: 1 };

      const getPriorityRank = (item: { status?: string; is_internal_referral?: boolean }) => {
        if (item.status === 'try_sooner') return 3;
        if (item.is_internal_referral) return 2;
        if (item.status === 'urgent') return 1;
        return 0;
      };
      queue.sort((a: any, b: any) => {
        const rankDiff = getPriorityRank(b) - getPriorityRank(a);
        if (rankDiff !== 0) return rankDiff;
        const dateDiff = new Date(a.date).getTime() - new Date(b.date).getTime();
        if (dateDiff !== 0) return dateDiff;
        const createdDiff = (a.created_at ? new Date(a.created_at).getTime() : 0) - (b.created_at ? new Date(b.created_at).getTime() : 0);
        if (createdDiff !== 0) return createdDiff;
        return (a.id || '').localeCompare(b.id || '');
      });

      const idx = queue.findIndex((item: any) => item.id === appointmentId);
      return { pos: idx === -1 ? queue.length : idx + 1, total: queue.length };
    } catch {
      return { pos: 1, total: 1 };
    }
  };

  const selectedSpecialtySignature = rows.map(r => r.specialtyId).filter(Boolean).join(',');

  // Verificação em tempo real de duplicidade na lista de espera (por Paciente selecionado ou CPF digitado)
  useEffect(() => {
    let active = true;
    const cleanCPF = formData.cpf.replace(/\D/g, '');
    if (!selectedSpecialtySignature || (!formData.patientId && cleanCPF.length !== 11)) {
      setDuplicateAlerts([]);
      return;
    }

    const timer = setTimeout(async () => {
      try {
        let resolvedPatientId = formData.patientId;
        if (!resolvedPatientId && cleanCPF.length === 11) {
          const { data: cpfMatches } = await supabase
            .from('patients')
            .select('id')
            .or(`cpf.eq.${formData.cpf},cpf.eq.${cleanCPF}`)
            .limit(1);
          if (cpfMatches && cpfMatches.length > 0) {
            resolvedPatientId = cpfMatches[0].id;
          }
        }

        if (!resolvedPatientId || !active) {
          if (active) setDuplicateAlerts([]);
          return;
        }

        let query = supabase
          .from('appointments')
          .select('id, specialty_id, doctor_id, date, status, doctors(name), specialty:specialties(name)')
          .eq('patient_id', resolvedPatientId)
          .is('deleted_at', null)
          .is('treatment_plan_id', null)
          .in('status', ['scheduled', 'urgent', 'waiting_sus', 'try_sooner']);

        if (initialData?.id) {
          query = query.neq('id', initialData.id);
        }

        const { data: pendingApts } = await query;
        if (!active || !pendingApts) return;

        const selectedSpecs = selectedSpecialtySignature.split(',');
        const matches = pendingApts.filter((apt: any) => selectedSpecs.includes(apt.specialty_id));

        const detailedAlerts = await Promise.all(
          matches.map(async (apt: any) => {
            const { pos, total } = await computeQueuePositionForEntry(apt.id, apt.specialty_id, apt.status);
            return {
              appointmentId: apt.id,
              specialtyId: apt.specialty_id,
              specialtyName: apt.specialty?.name || specialties.find(s => s.id === apt.specialty_id)?.name || 'Especialidade',
              doctorName: apt.doctors?.name,
              date: apt.date,
              status: apt.status,
              pos,
              total
            };
          })
        );

        if (active) setDuplicateAlerts(detailedAlerts);
      } catch (err) {
        console.error('Erro ao verificar duplicidade na fila:', err);
      }
    }, 250);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [formData.patientId, formData.cpf, selectedSpecialtySignature, initialData?.id, specialties]);

  useEffect(() => {
    if (initialData) {
      const rawPhone = initialData.patients?.phone || '';
      const [p1, p2] = rawPhone.split(' / ');

      setFormData({
        patientId: initialData.patient_id || '',
        patientName: initialData.patients?.name || '',
        phone: p1 || '',
        phone2: p2 || '',
        cpf: initialData.patients?.cpf || '',
        status: initialData.status || 'scheduled',
        notes: initialData.notes || '',
        selectedDate: initialData.date ? initialData.date.split('T')[0] : new Date().toISOString().split('T')[0],
        birthDate: initialData.patients?.birth_date || '',
        condition: initialData.patients?.condition || 'none',
        is_sus: initialData.patients?.is_sus || false,
        is_internal_referral: initialData.is_internal_referral || false
      });
      if (p2) setShowPhone2(true);

      // Restore the "Liberar SUS" visual toggle if the appointment itself was SUS but the patient is not.
      if (initialData.is_sus && !initialData.patients?.is_sus) {
        setShowSusExclusive(true);
      } else {
        setShowSusExclusive(false);
      }

      // Handle initial selection for editing (only one row is supported for editing)
      const specId = initialData.specialty_id || initialData.doctors?.specialty_id || '';
      const docId = initialData.doctor_id || '';

      // Try to get names directly from initialData relationships to avoid dependency on loaded lists
      // Fallback to searching lists if available, but don't add them to dependency array
      const specName = initialData.specialty?.name
        || initialData.doctors?.spec?.name
        || (specId ? specialties.find(s => s.id === specId)?.name : '')
        || '';

      const docName = initialData.doctors?.name || '';

      // Only filter if we have the list loaded, otherwise empty is fine (will be filled when list loads if we kept logic? No, better to just set ID)
      // Actually, filteredDoctors is derived. If we set it to empty, the dropdown won't show anything until user interacts?
      // Better: we can trust the current 'doctors' state if available.

      setRows([{
        id: 'edit-row',
        specialtyId: specId,
        doctorId: docId,
        specialtySearch: specName,
        doctorSearch: docName,
        isSpecOpen: false,
        isDocOpen: false,
        activeSpecIdx: -1,
        activeDocIdx: -1,
        filteredDoctors: [] // Will be populated on interaction or we could compute it if 'doctors' is stable, but removing dependency is safer.
      }]);
    }
  }, [initialData]);

  // Helper to update a row
  const updateRow = (id: string, updates: Partial<SelectionRow>) => {
    setRows(prev => prev.map(row => row.id === id ? { ...row, ...updates } : row));
  };

  // Helper to add a row
  const addRow = () => {
    setRows(prev => [...prev, {
      id: Math.random().toString(36).substr(2, 9),
      specialtyId: '',
      doctorId: '',
      specialtySearch: '',
      doctorSearch: '',
      isSpecOpen: false,
      isDocOpen: false,
      activeSpecIdx: -1,
      activeDocIdx: -1,
      filteredDoctors: []
    }]);
  };

  // Helper to remove a row
  const removeRow = (id: string) => {
    if (rows.length > 1) {
      setRows(prev => prev.filter(row => row.id !== id));
    }
  };

  const fetchData = async () => {
    try {
      const [specRes, docRes] = await Promise.all([
        supabase.from('specialties').select('*').order('name'),
        supabase.from('doctors').select('*').order('name')
      ]);

      if (specRes.data) {
        setSpecialties(specRes.data.map(s => ({
          id: s.id,
          name: s.name,
          is_sus_exclusive: s.is_sus_exclusive
        })));
      }
      if (docRes.data) {
        setDoctors(docRes.data);
      }
    } catch (error) {
      console.error('Error fetching data:', error);
      addToast('Erro ao carregar dados iniciais.', 'error');
    }
  };

  const handlePhoneChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    let value = e.target.value.replace(/\D/g, '');
    if (value.length > 11) value = value.slice(0, 11);

    if (value.length > 2) {
      value = `(${value.slice(0, 2)}) ${value.slice(2)}`;
    }
    if (value.length > 10) {
      value = `${value.slice(0, 10)}-${value.slice(10)}`;
    }

    setFormData(prev => ({ ...prev, phone: value }));
  };

  const handlePhone2Change = (e: React.ChangeEvent<HTMLInputElement>) => {
    let value = e.target.value.replace(/\D/g, '');
    if (value.length > 11) value = value.slice(0, 11);

    if (value.length > 2) {
      value = `(${value.slice(0, 2)}) ${value.slice(2)}`;
    }
    if (value.length > 10) {
      value = `${value.slice(0, 10)}-${value.slice(10)}`;
    }

    setFormData(prev => ({ ...prev, phone2: value }));
  };

  const handleCPFChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    let value = e.target.value.replace(/\D/g, '');
    if (value.length > 11) value = value.slice(0, 11);

    if (value.length > 3) value = `${value.slice(0, 3)}.${value.slice(3)}`;
    if (value.length > 7) value = `${value.slice(0, 7)}.${value.slice(7)}`;
    if (value.length > 11) value = `${value.slice(0, 11)}-${value.slice(11)}`;

    setFormData(prev => ({ ...prev, cpf: value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;

    // Check if any row has a specialty selected
    const validRows = rows.filter(r => r.specialtyId);
    if (validRows.length === 0) {
      addToast('Por favor, selecione pelo menos uma especialidade.', 'error');
      return;
    }

    if (!formData.patientName.trim()) {
      addToast('Por favor, informe o nome do paciente.', 'error');
      return;
    }

    const finalPhone = [formData.phone, formData.phone2].filter(p => p.trim()).join(' / ');
    const cleanCPF = formData.cpf.replace(/\D/g, '');
    const finalCPF = cleanCPF ? formData.cpf : null;
    const finalPatientName = formData.patientName.trim();

    setLoading(true);

    try {
      let patientId = formData.patientId || initialData?.patient_id;

      if (initialData?.id && patientId) {
        const { error: updateError } = await supabase
          .from('patients')
          .update({
            name: finalPatientName,
            phone: finalPhone,
            cpf: finalCPF,
            birth_date: formData.birthDate || null,
            condition: formData.condition,
            is_sus: formData.is_sus
          })
          .eq('id', patientId);
        if (updateError) throw updateError;
      } else {
        // Try to find patient by CPF
        if (cleanCPF) {
          const { data: cpfResults } = await supabase
            .from('patients')
            .select('id, name, cpf, is_blocked')
            // Removendo aspas duplas desnecessárias que podem causar erro em algumas versões do PostgREST
            .or(`cpf.eq.${formData.cpf},cpf.eq.${cleanCPF}`);

          if (cpfResults && cpfResults.length > 0) {
            const existing = cpfResults[0];
            patientId = existing.id;
            addToast(`Paciente já cadastrado como ${existing.name}. Usando cadastro existente.`, 'success');
            const { error: patientUpdateError } = await supabase
              .from('patients')
              .update({ name: finalPatientName, phone: finalPhone, cpf: finalCPF, birth_date: formData.birthDate || null, condition: formData.condition, is_sus: formData.is_sus })
              .eq('id', patientId);
            if (patientUpdateError) throw patientUpdateError;
          }
        }

        // If still no patientId, try by name and phone (robust match)
        if (!patientId) {
          const broadNameSearch = finalPatientName;

          const { data: nameResults } = await supabase
            .rpc('search_patients', { search_term: finalPatientName })
            .select('id, name, is_blocked, phone');

          if (Array.isArray(nameResults) && nameResults.length > 0) {
            const matchedPatient = nameResults.find((p: any) =>
              normalizeString(p.name) === normalizeString(finalPatientName) &&
              (!finalPhone || normalizeString(p.phone) === normalizeString(finalPhone))
            );

            if (matchedPatient) {
              patientId = matchedPatient.id;
              await supabase
                .from('patients')
                .update({
                  name: finalPatientName,
                  phone: finalPhone,
                  cpf: finalCPF,
                  birth_date: formData.birthDate || null,
                  condition: formData.condition,
                  is_sus: formData.is_sus
                })
                .eq('id', patientId);
            }
          }
        }

        // Still no patient? Create new.
        if (!patientId) {
          const { data: patient, error: patientError } = await supabase
            .from('patients')
            .insert([{
              name: finalPatientName,
              phone: finalPhone,
              cpf: finalCPF,
              birth_date: formData.birthDate || null,
              condition: formData.condition,
              is_sus: formData.is_sus
            }])
            .select().single();

          if (patientError) {
            if (patientError.code === '23505') {
              const { data: lastChance } = await supabase
                .from('patients')
                .select('id, name')
                .or(`cpf.eq."${formData.cpf}",cpf.eq."${cleanCPF}"`)
                .maybeSingle();

              if (lastChance) {
                patientId = lastChance.id;
                addToast(`Paciente já cadastrado como ${lastChance.name}.`, 'success');
              } else throw patientError;
            } else throw patientError;
          } else {
            patientId = patient.id;
          }
        }
      }

      if (patientId) {
        const { data: patientAbs } = await supabase
          .from('appointments')
          .select('specialty_id')
          .eq('patient_id', patientId)
          .eq('status', 'absent')
          .is('deleted_at', null);

        const counts: { [key: string]: number } = {};
        if (patientAbs) {
          patientAbs.forEach((a: any) => {
            if (a.specialty_id) counts[a.specialty_id] = (counts[a.specialty_id] || 0) + 1;
          });
        }

        const blockedRow = validRows.find(row => row.specialtyId && counts[row.specialtyId] >= 2);
        if (blockedRow) {
          const specName = specialties.find(s => s.id === blockedRow.specialtyId)?.name || 'esta especialidade';
          setIsBlocked(true);
          addToast(`Este paciente está bloqueado para agendamentos em ${specName} por excesso de faltas.`, 'error');
          setLoading(false);
          return;
        }
      }

      // Create appointments for each valid row
      const appointmentsPromises = validRows.map(async (row) => {
        let dupQuery = supabase
          .from('appointments')
          .select('id, specialty_id, doctor_id, status, date')
          .is('deleted_at', null)
          .is('treatment_plan_id', null)
          .eq('patient_id', patientId)
          .in('status', ['scheduled', 'urgent', 'waiting_sus', 'try_sooner']);

        if (initialData?.id) {
          dupQuery = dupQuery.neq('id', initialData.id);
        }

        const { data: pendingAppointments } = await dupQuery;

        const existingDup = pendingAppointments?.find(apt =>
          (apt.specialty_id === row.specialtyId && row.specialtyId !== '') ||
          (apt.doctor_id === row.doctorId && row.doctorId !== '')
        );

        if (existingDup) {
          const specName = specialties.find(s => s.id === row.specialtyId)?.name || 'esta especialidade';
          const { pos, total } = await computeQueuePositionForEntry(existingDup.id, existingDup.specialty_id, existingDup.status);
          addToast(`Paciente já está na lista de espera de ${specName} (Posição #${pos} de ${total}).`, 'warning');
          return null;
        }

        const initialDateOnly = initialData?.date ? initialData.date.split('T')[0] : null;
        const dateISO = (initialData?.id && initialDateOnly === formData.selectedDate)
          ? initialData.date
          : new Date(formData.selectedDate + 'T12:00:00').toISOString();

        const spec = specialties.find(s => s.id === row.specialtyId);
        const isSusSpec = spec?.is_sus_exclusive;
        const finalStatus = isSusSpec ? 'waiting_sus' : formData.status;

        return {
          patient_id: patientId,
          doctor_id: row.doctorId || null,
          specialty_id: row.specialtyId,
          type: 'Primeira Consulta',
          date: dateISO,
          status: finalStatus,
          notes: formData.notes,
          is_sus: formData.is_sus || !!isSusSpec,
          is_internal_referral: formData.is_internal_referral
        };
      });

      const results = await Promise.all(appointmentsPromises);
      const appointmentsToInsert = results.filter(a => a !== null);

      if (appointmentsToInsert.length === 0 && !initialData) {
        setLoading(false);
        return;
      }

      let createdId: string | undefined = initialData?.id;
      let createdDate: string | undefined = initialData?.date;
      let createdStatus: string | undefined = initialData?.status;

      if (initialData?.id) {
        const fallbackSpecId = validRows.length > 0 ? validRows[0].specialtyId : (initialData.specialty_id || initialData.doctors?.specialty_id);
        const fallbackSpec = specialties.find(s => s.id === fallbackSpecId);
        const finalStatus = fallbackSpec?.is_sus_exclusive ? 'waiting_sus' : formData.status;
        const initialDateOnly = initialData.date ? initialData.date.split('T')[0] : null;
        const resolvedDateISO = initialDateOnly === formData.selectedDate
          ? initialData.date
          : new Date(formData.selectedDate + 'T12:00:00').toISOString();

        const updatePayload = appointmentsToInsert.length > 0 ? appointmentsToInsert[0] : {
          date: resolvedDateISO,
          status: finalStatus,
          notes: formData.notes,
          is_internal_referral: formData.is_internal_referral,
          is_sus: formData.is_sus || !!fallbackSpec?.is_sus_exclusive
        };

        const { error } = await supabase
          .from('appointments')
          .update(updatePayload)
          .eq('id', initialData.id);
        if (error) throw error;
        createdDate = updatePayload.date;
        createdStatus = finalStatus;
        addToast('Agendamento atualizado com sucesso!', 'success');
      } else if (appointmentsToInsert.length > 0) {
        const { data, error } = await supabase
          .from('appointments')
          .insert(appointmentsToInsert)
          .select('id, date, status');
        if (error) throw error;
        
        if (data && data.length > 0) {
            createdId = data[0].id;
            createdDate = data[0].date;
            createdStatus = data[0].status;
        }
        addToast(`${appointmentsToInsert.length} agendamento(s) registrado(s)!`, 'success');
      }

      if (onSuccess) onSuccess(createdId, createdDate, createdStatus);
    } catch (error: any) {
      console.error('Error processing appointments:', error);
      addToast(`Erro ao processar agendamentos: ${error.message || 'Erro inesperado'}`, 'error');
    } finally {
      setLoading(false);
    }
  };

  const hasBlockedSelection = rows.some(row => 
    row.specialtyId && patientAbsences[row.specialtyId] >= 2
  );

  return (
    <>
    <form onSubmit={handleSubmit} className="animate-in fade-in slide-in-from-bottom-4 duration-500 pb-1">
      <fieldset disabled={loading} className="space-y-3 group-disabled:opacity-70 transition-opacity">
        <div className="bg-white rounded-[1rem] shadow-sm border border-slate-200 z-[100] relative overflow-visible">
          <div className="px-4 py-2 border-b border-slate-100 flex items-center justify-between bg-slate-50/60">
            <h3 className="font-bold text-slate-700 text-xs uppercase tracking-wider flex items-center gap-2">
              <User size={14} className="text-teal-500" /> Identificação
            </h3>
          </div>

          <div className="p-4 grid grid-cols-12 gap-3">
            <div className="col-span-12 md:col-span-8 space-y-1">
              <div className="flex items-center justify-between px-1">
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Nome do Paciente</label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => copyToClipboard(formData.patientName, 'Nome', addToast)}
                    className="p-1 hover:bg-slate-100 rounded-md text-slate-400 hover:text-indigo-600 transition-colors"
                    title="Copiar Nome"
                  >
                    <Copy size={11} />
                  </button>
                  {formData.patientId && (
                    <button
                      type="button"
                      data-no-enter-submit
                      onClick={() => setIsPatientModalOpen(true)}
                      className="flex items-center gap-1 text-[9px] font-black text-indigo-600 hover:text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-lg transition-all uppercase tracking-tighter"
                    >
                      <Pencil size={10} /> Editar Cadastro
                    </button>
                  )}
                </div>
              </div>
              <div className="relative group z-[60]">
                <PatientSearchSelect
                  value={formData.patientName}
                  onChange={(text) => setFormData(prev => ({ ...prev, patientName: formatPatientName(text) }))}
                  onSelect={(patient) => {
                    setFormData(prev => ({
                      ...prev,
                      patientId: patient.id,
                      patientName: formatPatientName(patient.name),
                      cpf: patient.cpf || prev.cpf,
                      phone: patient.phone || prev.phone,
                      birthDate: patient.birth_date || prev.birthDate,
                      condition: (patient.condition as any) || 'none',
                      is_sus: !!patient.is_sus
                    }));
                    if (patient.is_blocked) {
                      addToast('Atenção: Este paciente possui pendências de faltas em alguma especialidade.', 'warning');
                    }
                    setIsBlocked(false);
                  }}
                  required
                  placeholder="Nome ou CPF"
                />
              </div>
            </div>

            <div className="col-span-12 md:col-span-4 space-y-1">
              <label className="text-[10px] font-bold text-slate-400 ml-1 uppercase tracking-widest">Data de Nascimento</label>
              <ModernDatePicker
                value={formData.birthDate}
                onChange={(date) => setFormData(prev => ({ ...prev, birthDate: date }))}
              />
              {calculatedAge !== null && !isNaN(calculatedAge) && (
                <p className="mt-1 text-[10px] text-slate-500 font-bold flex items-center gap-1">
                  <AlertCircle size={10} className="text-indigo-500" />
                  Idade: {calculatedAge} anos
                </p>
              )}
            </div>

            <div className="col-span-12 md:col-span-4 space-y-1">
              <label className="text-[10px] font-bold text-slate-400 ml-1 uppercase tracking-widest">CPF</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="000.000.000-00"
                  className="flex-1 px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-indigo-500 transition-all outline-none font-bold text-slate-700 text-xs placeholder:text-slate-400 h-[42px]"
                  value={formData.cpf}
                  onChange={handleCPFChange}
                  maxLength={14}
                />
                <button
                  type="button"
                  onClick={() => copyToClipboard(formData.cpf, 'CPF', addToast)}
                  className="p-2.5 bg-slate-50 text-slate-400 hover:text-indigo-600 border border-slate-200 rounded-xl transition-all hover:bg-white"
                  title="Copiar CPF"
                >
                  <Copy size={14} />
                </button>
              </div>
            </div>

            <div className="col-span-12 md:col-span-8 space-y-1">
              <label className="text-[10px] font-bold text-slate-400 ml-1 uppercase tracking-widest">Telefone</label>
              <div className="flex gap-2">
                <div className="flex-1 flex gap-2">
                  <input
                    type="text"
                    placeholder="(00) 00000-0000"
                    className="flex-1 px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-indigo-500 transition-all outline-none font-bold text-slate-700 text-xs placeholder:text-slate-400 h-[42px]"
                    value={formData.phone}
                    onChange={handlePhoneChange}
                    maxLength={15}
                  />
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => copyToClipboard(formData.phone, 'Telefone', addToast)}
                      className="p-1.5 hover:bg-slate-100 rounded-md text-slate-400 hover:text-indigo-600 transition-colors"
                      title="Copiar Telefone"
                    >
                      <Copy size={11} />
                    </button>
                    <button
                      type="button"
                      onClick={() => openWhatsApp(formData.phone)}
                      className="p-1.5 hover:bg-emerald-50 rounded-md text-emerald-500 hover:text-emerald-600 transition-colors"
                      title="Abrir WhatsApp"
                    >
                      <MessageCircle size={14} />
                    </button>
                  </div>
                </div>

                {!showPhone2 && (
                  <button type="button" onClick={() => setShowPhone2(true)} className="px-3 py-2 bg-teal-50 text-teal-600 rounded-xl hover:bg-teal-100 transition-colors">
                    <Plus size={16} />
                  </button>
                )}
                {showPhone2 && (
                  <div className="flex-1 flex gap-2 animate-in fade-in slide-in-from-left-2">
                    <input
                      type="text"
                      placeholder="Outro telefone"
                      className="flex-1 px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-indigo-500 transition-all outline-none font-bold text-slate-700 text-xs h-[42px]"
                      value={formData.phone2}
                      onChange={handlePhone2Change}
                      maxLength={15}
                    />
                    <div className="flex items-center gap-1 self-center ml-1">
                       <button
                        type="button"
                        onClick={() => copyToClipboard(formData.phone2, 'Telefone 2', addToast)}
                        className="p-1.5 hover:bg-slate-100 rounded-md text-slate-400 hover:text-indigo-600 transition-colors"
                        title="Copiar Telefone 2"
                      >
                        <Copy size={11} />
                      </button>
                      <button
                        type="button"
                        onClick={() => openWhatsApp(formData.phone2)}
                        className="p-1.5 hover:bg-emerald-50 rounded-md text-emerald-500 hover:text-emerald-600 transition-colors"
                        title="Abrir WhatsApp 2"
                      >
                        <MessageCircle size={14} />
                      </button>
                    </div>
                    <button type="button" onClick={() => { setShowPhone2(false); setFormData(p => ({ ...p, phone2: '' })) }} className="px-3 py-2 bg-rose-50 text-rose-600 rounded-xl hover:bg-rose-100 transition-colors">
                      <X size={16} />
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="px-4 pb-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setFormData(prev => ({ ...prev, is_sus: !prev.is_sus }))}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border transition-all ${formData.is_sus ? 'bg-blue-50 border-blue-200 text-blue-700 shadow-sm' : 'bg-slate-50 border-slate-100 text-slate-400 opacity-60'}`}
            >
              <div className={`w-3.5 h-3.5 rounded-full border-2 flex items-center justify-center transition-all ${formData.is_sus ? 'border-blue-600 bg-blue-600' : 'border-slate-300'}`}>
                {formData.is_sus && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
              </div>
              <span className="text-[10px] font-black uppercase tracking-widest leading-none">Paciente SUS</span>
            </button>

            <button
              type="button"
              onClick={() => setFormData(prev => ({ ...prev, is_internal_referral: !prev.is_internal_referral }))}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border transition-all ${formData.is_internal_referral ? 'bg-amber-50 border-amber-200 text-amber-700 shadow-sm' : 'bg-slate-50 border-slate-100 text-slate-400 opacity-60'}`}
            >
              <div className={`w-3.5 h-3.5 rounded-full border-2 flex items-center justify-center transition-all ${formData.is_internal_referral ? 'border-amber-600 bg-amber-600' : 'border-slate-300'}`}>
                {formData.is_internal_referral && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
              </div>
              <span className="text-[10px] font-black uppercase tracking-widest leading-none">Encaminhamento Interno</span>
            </button>
          </div>
        </div>

        {/* Inclusion Date Section — Permite ajustar data de inclusão e posição cronológica na fila */}
        <div className="bg-white rounded-[1rem] shadow-sm border border-slate-200 z-[90] relative overflow-visible">
          <div className="px-4 py-2 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 bg-slate-50/50">
            <h3 className="font-bold text-slate-700 text-xs uppercase tracking-wider flex items-center gap-2">
              <Calendar size={14} className="text-indigo-500" /> Data de Inclusão na Fila
            </h3>
            <span className="text-[10px] font-semibold text-slate-400">
              Define a ordem cronológica na lista de espera
            </span>
          </div>
          <div className="p-4">
            <div className="max-w-xs">
              <ModernDatePicker
                label="Selecione a Data"
                value={formData.selectedDate}
                onChange={(date) => setFormData(prev => ({ ...prev, selectedDate: date }))}
                required
              />
            </div>
          </div>
        </div>

        {/* Specialty Selection Section */}
        <div className="bg-white rounded-[1rem] shadow-sm border border-slate-200 relative overflow-visible">
          <div className="px-4 py-1.5 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
            <div className="flex items-center gap-2">
              <h3 className="font-bold text-slate-700 text-xs uppercase tracking-wider flex items-center gap-2">
                <Tag size={14} className="text-indigo-500" /> Especialidades Desejadas
              </h3>
              {!formData.is_sus && (
                <button
                  type="button"
                  onClick={() => setShowSusExclusive(!showSusExclusive)}
                  className={`px-2 py-1 rounded-lg text-[10px] font-black uppercase tracking-tight transition-all border ${showSusExclusive ? 'bg-indigo-600 text-white border-indigo-500 shadow-sm' : 'bg-slate-50 text-slate-400 border-slate-100 hover:text-indigo-600 hover:bg-white'}`}
                >
                  {showSusExclusive ? '🔒 Ocultar SUS' : '🔓 Liberar SUS'}
                </button>
              )}
            </div>
            <button
              type="button"
              data-no-enter-submit
              onClick={addRow}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-600 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-all"
            >
              <Plus size={12} />
              Adicionar
            </button>
          </div>

          <div className="p-3 space-y-2">
            {rows.map((row, index) => (
              <div key={row.id} className="relative animate-in fade-in slide-in-from-left-4 duration-300 grid grid-cols-12 gap-3 pb-3 border-b border-slate-100 last:border-0 last:pb-0 items-end">
                <div className="col-span-12 md:col-span-6 space-y-1">
                  <div className="flex items-center justify-between ml-1">
                    <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Especialidade</label>
                    {row.specialtyId && patientAbsences[row.specialtyId] >= 2 && (
                      <span className="text-[9px] font-black text-rose-600 uppercase tracking-wider animate-pulse flex items-center gap-1">
                        <AlertCircle size={10} /> BLOQUEADO ({patientAbsences[row.specialtyId]} FALTAS)
                      </span>
                    )}
                  </div>
                  <div className="relative group z-[60]">
                    <div className="relative">
                      <div className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">
                        <Tag size={14} />
                      </div>
                      <input
                        type="text"
                        placeholder="Especialidade..."
                        className="w-full px-3 py-2.5 pl-9 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-indigo-500 transition-all outline-none font-bold text-slate-700 text-xs placeholder:text-slate-400 h-[42px]"
                        value={row.specialtySearch}
                        onChange={(e) => {
                          const val = e.target.value;
                          const filtered = getFilteredSpecialties(val, row.id);
                          updateRow(row.id, {
                            specialtySearch: val,
                            isSpecOpen: true,
                            specialtyId: '', // Clear ID on search change
                            activeSpecIdx: filtered.length > 0 ? 0 : -1
                          });
                        }}
                        onFocus={() => {
                          const filtered = getFilteredSpecialties(row.specialtySearch, row.id);
                          updateRow(row.id, {
                            isSpecOpen: true,
                            activeSpecIdx: filtered.length > 0 ? 0 : -1
                          });
                        }}
                        onBlur={() => setTimeout(() => updateRow(row.id, { isSpecOpen: false }), 200)}
                        onKeyDown={(e) => {
                          if (!row.isSpecOpen) return;

                          const filtered = getFilteredSpecialties(row.specialtySearch, row.id);

                          if (e.key === 'ArrowDown') {
                            e.preventDefault();
                            updateRow(row.id, {
                              activeSpecIdx: row.activeSpecIdx < filtered.length - 1 ? row.activeSpecIdx + 1 : row.activeSpecIdx
                            });
                          } else if (e.key === 'ArrowUp') {
                            e.preventDefault();
                            updateRow(row.id, {
                              activeSpecIdx: row.activeSpecIdx > 0 ? row.activeSpecIdx - 1 : 0
                            });
                          } else if (e.key === 'Enter') {
                            e.preventDefault();
                            e.stopPropagation();
                            const targetIdx = row.activeSpecIdx >= 0 ? row.activeSpecIdx : 0;
                            if (filtered[targetIdx]) {
                              const s = filtered[targetIdx];
                              const filteredDocs = doctors.filter(d => d.specialty_id === s.id);
                              updateRow(row.id, {
                                specialtyId: s.id,
                                specialtySearch: s.name,
                                isSpecOpen: false,
                                doctorId: '',
                                doctorSearch: '',
                                filteredDoctors: filteredDocs,
                                activeSpecIdx: -1
                              });
                            }
                          } else if (e.key === 'Escape') {
                            e.preventDefault();
                            e.stopPropagation();
                            updateRow(row.id, { isSpecOpen: false });
                          }
                        }}
                      />
                      <div className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none">
                        <svg className={`w-4 h-4 transition-transform duration-200 ${row.isSpecOpen ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7" />
                        </svg>
                      </div>
                    </div>

                    {/* Dropdown de Especialidades */}
                    {row.isSpecOpen && (
                      <div className="absolute top-full left-0 right-0 mt-1 glass-dropdown rounded-xl z-[60] max-h-40 overflow-y-auto animate-in fade-in zoom-in-95 duration-200">
                        {getFilteredSpecialties(row.specialtySearch, row.id).length > 0 ? (
                          getFilteredSpecialties(row.specialtySearch, row.id).map((s, idx) => (
                            <button
                              key={s.id}
                              type="button"
                              onMouseDown={(e) => e.preventDefault()}
                              className={`w-full text-left px-4 py-2 hover:bg-slate-50 transition-colors flex flex-col gap-0.5 border-b border-slate-50 last:border-0 ${idx === row.activeSpecIdx ? 'bg-indigo-50 border-l-4 border-l-indigo-500 pl-4' : ''}`}
                              onClick={() => {
                                const filteredDocs = doctors.filter(d => d.specialty_id === s.id);
                                updateRow(row.id, {
                                  specialtyId: s.id,
                                  specialtySearch: s.name,
                                  isSpecOpen: false,
                                  doctorId: '', // Reset doctor when specialty changes
                                  doctorSearch: '',
                                  filteredDoctors: filteredDocs
                                });
                              }}
                              onMouseMove={() => updateRow(row.id, { activeSpecIdx: idx })}
                            >
                              <span className="font-bold text-slate-800 text-xs">{s.name}</span>
                              {s.is_sus_exclusive && <span className="text-[10px] text-indigo-500 font-bold uppercase tracking-wider">SUS Exclusivo</span>}
                            </button>
                          ))
                        ) : (
                          <div className="px-5 py-4 text-center text-slate-400 text-xs font-bold uppercase">
                            Nenhuma especialidade encontrada
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <div className="col-span-12 md:col-span-6 space-y-1">
                  <label className="text-[10px] font-bold text-slate-400 ml-1 uppercase tracking-widest">Médico (Opcional)</label>
                  <div className="relative group z-[50]">
                    <div className="relative">
                      <div className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">
                        <User size={14} />
                      </div>
                      <input
                        type="text"
                        placeholder={row.specialtyId ? "Busque pelo nome..." : "Selecione..."}
                        className={`w-full pl-9 pr-10 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-indigo-500 transition-all outline-none font-bold text-slate-700 text-xs placeholder:text-slate-400 h-[42px] ${!row.specialtyId ? 'opacity-50 cursor-not-allowed' : ''}`}
                        value={row.doctorSearch}
                        disabled={!row.specialtyId}
                        onChange={(e) => {
                          const val = e.target.value;
                          const filtered = getFilteredDoctors({ ...row, doctorSearch: val });
                          updateRow(row.id, {
                            doctorSearch: val,
                            isDocOpen: true,
                            doctorId: '',
                            activeDocIdx: filtered.length > 0 ? 0 : -1
                          });
                        }}
                        onFocus={() => {
                          if (row.specialtyId) {
                            const filtered = getFilteredDoctors(row);
                            updateRow(row.id, {
                              isDocOpen: true,
                              activeDocIdx: filtered.length > 0 ? 0 : -1
                            });
                          }
                        }}
                        onBlur={() => setTimeout(() => updateRow(row.id, { isDocOpen: false }), 200)}
                        onKeyDown={(e) => {
                          if (!row.isDocOpen) return;

                          const filtered = getFilteredDoctors(row);

                          if (e.key === 'ArrowDown') {
                            e.preventDefault();
                            updateRow(row.id, {
                              activeDocIdx: row.activeDocIdx < filtered.length - 1 ? row.activeDocIdx + 1 : row.activeDocIdx
                            });
                          } else if (e.key === 'ArrowUp') {
                            e.preventDefault();
                            updateRow(row.id, {
                              activeDocIdx: row.activeDocIdx > 0 ? row.activeDocIdx - 1 : 0
                            });
                          } else if (e.key === 'Enter') {
                            e.preventDefault();
                            e.stopPropagation();
                            const targetIdx = row.activeDocIdx >= 0 ? row.activeDocIdx : 0;
                            if (filtered[targetIdx]) {
                              const d = filtered[targetIdx];
                              updateRow(row.id, {
                                doctorId: d.id,
                                doctorSearch: d.name,
                                isDocOpen: false,
                                activeDocIdx: -1
                              });
                            } else if (row.doctorSearch.trim()) {
                              // Close if they typed something but nothing is available or they just hit enter on what they typed
                              updateRow(row.id, { isDocOpen: false });
                            }
                          } else if (e.key === 'Escape') {
                            e.preventDefault();
                            e.stopPropagation();
                            updateRow(row.id, { isDocOpen: false });
                          }
                        }}
                      />
                      {row.doctorSearch && (
                        <button
                          type="button"
                          onClick={() => {
                            updateRow(row.id, { doctorSearch: '', doctorId: '' });
                          }}
                          className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-rose-500 transition-colors"
                        >
                          <X size={12} />
                        </button>
                      )}
                    </div>

                    {/* Dropdown de Médicos */}
                    {row.isDocOpen && row.specialtyId && (
                      <div className="absolute top-full left-0 right-0 mt-2 glass-dropdown rounded-2xl z-[60] max-h-48 overflow-y-auto animate-in fade-in zoom-in-95 duration-200">
                        {getFilteredDoctors(row).length > 0 ? (
                          getFilteredDoctors(row).map((d, idx) => (
                            <button
                              key={d.id}
                              type="button"
                              onMouseDown={(e) => e.preventDefault()}
                              className={`w-full text-left px-5 py-3 hover:bg-slate-50 transition-colors flex flex-col gap-0.5 border-b border-slate-50 last:border-0 ${idx === row.activeDocIdx ? 'bg-indigo-50 border-l-4 border-l-indigo-500 pl-4' : ''}`}
                              onClick={() => {
                                updateRow(row.id, { doctorId: d.id, doctorSearch: d.name, isDocOpen: false });
                              }}
                              onMouseMove={() => updateRow(row.id, { activeDocIdx: idx })}
                            >
                              <span className="font-bold text-slate-800 text-sm">{d.name}</span>
                            </button>
                          ))
                        ) : (
                          <div className="px-5 py-4 text-center text-slate-400 text-xs font-bold uppercase">
                            Nenhum médico encontrado
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {rows.length > 1 && (
                  <button
                    type="button"
                    data-no-enter-submit
                    onClick={() => removeRow(row.id)}
                    className="absolute -right-2 -top-2 bg-rose-100 text-rose-600 p-2 rounded-full hover:bg-rose-200 transition-colors shadow-sm"
                    title="Remover especialidade"
                  >
                    <X size={14} strokeWidth={3} />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Observation Section — Destaque visual para informações importantes */}
        <div className={`rounded-[1rem] shadow-sm border overflow-hidden transition-all ${
          formData.notes.trim()
            ? 'bg-amber-50/55 border-amber-300 ring-2 ring-amber-200/60'
            : 'bg-white border-amber-200/80'
        }`}>
          <div className={`px-4 py-2 border-b flex items-center justify-between ${
            formData.notes.trim()
              ? 'bg-amber-200/80 border-amber-300/90'
              : 'bg-amber-100/90 border-amber-200/85'
          }`}>
            <h3 className="font-bold text-amber-950 text-xs uppercase tracking-wider flex items-center gap-1.5">
              <AlertCircle size={13} className="text-amber-700" />
              Observações Importantes
            </h3>
            {formData.notes.trim() && (
              <span className="text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-500 text-white shadow-2xs">
                Em destaque
              </span>
            )}
          </div>
          <div className="p-3">
            <textarea
              placeholder="Adicione informações importantes sobre o paciente ou atendimento..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-amber-200/90 bg-white focus:border-amber-500 focus:ring-2 focus:ring-amber-200/70 transition-all outline-none font-semibold text-slate-800 text-xs min-h-[60px] resize-none placeholder:font-normal placeholder:text-slate-400"
              value={formData.notes}
              onChange={e => setFormData({ ...formData, notes: e.target.value })}
            />
          </div>
        </div>

        {hasBlockedSelection && (
          <div className="w-full bg-rose-50 border border-rose-200 text-rose-700 px-5 py-3 rounded-xl mb-2 font-bold text-xs shadow-sm flex items-center gap-3 animate-in fade-in slide-in-from-bottom-2 duration-300">
            <AlertCircle size={20} className="shrink-0" />
            <p>Este paciente está bloqueado para agendamentos em uma ou mais especialidades selecionadas por excesso de faltas.</p>
          </div>
        )}

        {duplicateAlerts.length > 0 && (
          <div className="w-full bg-amber-50/90 border border-amber-300/60 text-amber-800 px-4 py-3 rounded-xl mb-2 text-xs shadow-sm flex items-start gap-3 animate-in fade-in slide-in-from-bottom-2 duration-300">
            <AlertCircle size={18} className="shrink-0 mt-0.5 text-amber-500" />
            <div className="flex-1 space-y-1">
              <p className="font-extrabold uppercase tracking-wider text-[10.5px]">
                Paciente já se encontra na lista de espera (duplicidade bloqueada)
              </p>
              <div className="space-y-1">
                {duplicateAlerts.map((dup) => (
                  <div key={dup.appointmentId} className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
                    <span className="font-extrabold">{dup.specialtyName}</span>
                    <span>•</span>
                    <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200/50 text-[10px] font-bold">
                      Posição #{dup.pos} de {dup.total}
                    </span>
                    {dup.doctorName && (
                      <>
                        <span>•</span>
                        <span>{dup.doctorName}</span>
                      </>
                    )}
                    {dup.date && (
                      <>
                        <span>•</span>
                        <span>Inclusão: {new Date(dup.date).toLocaleDateString('pt-BR')}</span>
                      </>
                    )}
                    {dup.status === 'urgent' && (
                      <span className="lumen-urgent-pill px-1.5 py-0.5 rounded bg-rose-500 text-white text-[9px] font-bold uppercase">Urgente</span>
                    )}
                    {dup.status === 'waiting_sus' && (
                      <span className="px-1.5 py-0.5 rounded bg-blue-600 text-white text-[9px] font-bold uppercase">Fila SUS</span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Urgency and Submit */}
        <div className="flex flex-col md:flex-row items-center justify-between gap-3 pt-0">
          <div
            className="flex items-center gap-2 bg-slate-50 p-1.5 pr-3 rounded-xl cursor-pointer hover:bg-slate-100 transition-colors select-none border border-slate-100"
            onClick={() => setFormData(prev => ({ ...prev, status: prev.status === 'urgent' ? 'scheduled' : 'urgent' }))}
          >
            <div className={`w-9 h-9 shrink-0 rounded-full flex items-center justify-center transition-all ${formData.status === 'urgent' ? 'bg-rose-500 text-white shadow-[0_0_16px_rgba(244,63,94,0.45)]' : 'bg-slate-300 text-slate-500'}`}>
              <AlertCircle size={18} />
            </div>
            <div className="flex flex-col">
              <span className={`text-xs font-black uppercase tracking-wider ${formData.status === 'urgent' ? 'text-rose-600' : 'text-slate-500'}`}>
                {formData.status === 'urgent' ? 'Urgência Alta' : 'Sem Urgência'}
              </span>
              <span className="text-[10px] font-bold text-slate-400">Clique para alternar</span>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading || isBlocked || hasBlockedSelection || duplicateAlerts.length > 0}
            className="w-full md:w-auto bg-gradient-to-r from-blue-800 to-indigo-700 hover:from-blue-700 hover:to-indigo-600 text-white px-6 py-2.5 rounded-xl font-bold text-xs uppercase tracking-widest border border-blue-400/25 shadow-[0_0_16px_rgba(37,99,235,0.28)] active:scale-95 transition-all flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
          >
            <Save size={15} />
            {loading ? 'Salvando...' : duplicateAlerts.length > 0 ? 'Já na Lista de Espera' : 'Confirmar Agendamento'}
          </button>
        </div>
      </fieldset >
    </form >
      <PatientModal
        isOpen={isPatientModalOpen}
        onClose={(updatedPatient) => {
          setIsPatientModalOpen(false);
          if (updatedPatient) {
            const [p1, p2] = (updatedPatient.phone || '').split(' / ');
            setFormData(prev => ({
              ...prev,
              patientName: formatPatientName(updatedPatient.name),
              cpf: updatedPatient.cpf || prev.cpf,
              phone: p1 || prev.phone,
              phone2: p2 || prev.phone2,
              birthDate: updatedPatient.birth_date || prev.birthDate,
              condition: (updatedPatient.condition as any) || 'none',
              is_sus: !!updatedPatient.is_sus
            }));
            if (p2) setShowPhone2(true);
          }
        }}
        patientId={formData.patientId}
      />
    </>
  );
});

export default FormPrimeiraConsulta;
