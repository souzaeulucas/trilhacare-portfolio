import React, { useState, useEffect, useMemo } from 'react';
import { supabase } from '../services/supabase';
import { Save, User, X, Calendar, Clock, AlertCircle, Pencil, Copy, MessageCircle, Plus } from 'lucide-react';
import { useToast } from '../contexts/ToastContext';
import ModernDatePicker from './ui/ModernDatePicker';
import ModernSelect from './ui/ModernSelect';
import PatientSearchSelect from './ui/PatientSearchSelect';
import { copyToClipboard } from '../utils/clipboard';
import { openWhatsApp } from '../utils/whatsapp';
import PatientModal from './Modals/PatientModal';
import { formatPatientName } from '../utils/formatters';
import { normalizeString, includesNormalized } from '../utils/string';

interface ReturnFormProps {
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

const FormRetorno = React.forwardRef<any, ReturnFormProps>(({ initialData, syncedDraft, onSuccess, isModal }, ref) => {
  const { addToast } = useToast();

  const [loading, setLoading] = useState(false);
  const [doctors, setDoctors] = useState<any[]>([]);
  const [specialties, setSpecialties] = useState<any[]>([]);

  // Form State
  const [formData, setFormData] = useState({
    patientId: '',
    patientName: '',
    phone: '',
    phone2: '',
    cpf: '',
    doctorId: '',
    consultationDate: '',
    returnPeriodValue: '1',
    returnPeriodUnit: 'months',
    forecastDate: '',
    notes: '',
    birthDate: '',
    condition: 'none' as 'none' | 'priority' | 'dpoc',
    is_sus: false,
    status: (initialData?.status === 'try_sooner' ? 'try_sooner' : 'scheduled') as 'scheduled' | 'try_sooner' | 'urgent'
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
  const [doctorSearch, setDoctorSearch] = useState('');
  const [isDocDropdownOpen, setIsDocDropdownOpen] = useState(false);
  const [activeDocIndex, setActiveDocIndex] = useState(-1);
  const [isBlocked, setIsBlocked] = useState(false);
  const [patientAbsences, setPatientAbsences] = useState<{ [key: string]: number }>({});
  const [searchTerm, setSearchTerm] = useState('');
  const [activeSearchIndex, setActiveSearchIndex] = useState<number | null>(null);
  const [isPatientModalOpen, setIsPatientModalOpen] = useState(false);

  React.useImperativeHandle(ref, () => ({
    getFormData: () => formData
  }));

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
    if (syncedDraft.patientName) setSearchTerm(syncedDraft.patientName);
    if (syncedDraft.phone2) setShowPhone2(true);
  }, [syncedDraft?.nonce]);

  // Generic Selection State
  const [isGenericMode, setIsGenericMode] = useState(false);
  const [specialtySearch, setSpecialtySearch] = useState('');
  const [selectedSpecialtyId, setSelectedSpecialtyId] = useState('');
  const [isSpecDropdownOpen, setIsSpecDropdownOpen] = useState(false);
  const [activeSpecIndex, setActiveSpecIndex] = useState(-1);

  const [dischargeBlockWarning, setDischargeBlockWarning] = useState<string | null>(null);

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

  useEffect(() => {
    let isMounted = true;
    const checkDischarges = async () => {
      try {
        const cleanName = searchTerm.trim();
        if (!cleanName && !formData.cpf) {
           if (isMounted) setDischargeBlockWarning(null);
           return;
        }
        
        const checkSpecialtyId = isGenericMode ? selectedSpecialtyId : (doctors.find(d => d.id === formData.doctorId)?.specialty_id || null);
        const checkDoctorId = isGenericMode ? null : formData.doctorId;

        if (!checkSpecialtyId && !checkDoctorId) {
            if (isMounted) setDischargeBlockWarning(null);
            return;
        }

        const cleanCPF = formData.cpf.replace(/\D/g, '');
        let possiblePatientIds = formData.patientId ? [formData.patientId] : [];
        
        if (cleanCPF) {
          const { data: matchedCpf } = await supabase.from('patients').select('id').or(`cpf.eq.${formData.cpf},cpf.eq.${cleanCPF}`);
          if (matchedCpf && matchedCpf.length > 0) {
            possiblePatientIds = [...possiblePatientIds, ...matchedCpf.map(p => p.id)];
          }
        }
        
        if (cleanName) {
          const { data: matchedName } = await supabase.rpc('search_patients', { search_term: cleanName }).select('id');
          if (Array.isArray(matchedName) && matchedName.length > 0) {
            possiblePatientIds = [...possiblePatientIds, ...matchedName.map((p: any) => p.id)];
          }
        }

        const uniquePatientIds = Array.from(new Set(possiblePatientIds));
        if (uniquePatientIds.length === 0) {
            if (isMounted) setDischargeBlockWarning(null);
            return;
        }

        const { data: discharges, error: fetchErr } = await supabase
          .from('patient_discharges')
          .select('*')
          .in('patient_id', uniquePatientIds);
          
        if (fetchErr) throw fetchErr;

        if (discharges && discharges.length > 0) {
          const blockingDischarge = discharges.find(d => {
            if (!d.doctor_id && !d.specialty_id) return true; // Alta geral
            if (checkDoctorId && d.doctor_id === checkDoctorId) return true;
            if (checkSpecialtyId && d.specialty_id === checkSpecialtyId) return true;
            return false;
          });

          if (blockingDischarge && isMounted) {
             setDischargeBlockWarning('Este paciente possui registro de ALTA para esta especialidade ou profissional. O agendamento está bloqueado.');
          } else if (isMounted) {
             setDischargeBlockWarning(null);
          }
        } else if (isMounted) {
          setDischargeBlockWarning(null);
        }
      } catch (err: any) {
        // If there's an error, display it so we can debug!
        console.error("Discharge check error: ", err);
        if (isMounted) setDischargeBlockWarning(`Erro Crítico na Busca de Altas: ${err.message || 'Desconhecido'}`);
      }
    };

    const timeoutId = setTimeout(() => {
        checkDischarges();
    }, 600);

    return () => {
        isMounted = false;
        clearTimeout(timeoutId);
    };
  }, [searchTerm, formData.cpf, formData.patientId, formData.doctorId, selectedSpecialtyId, isGenericMode, doctors]);

  const filteredDoctorsList = useMemo(() => {
    return doctors.filter(d =>
      !d.is_generic && // Hide generic options from doctor list in this mode
      (d.name || '').toLowerCase().includes((doctorSearch || '').toLowerCase())
    );
  }, [doctors, doctorSearch]);

  const filteredSpecialtiesList = useMemo(() => {
    return specialties.filter(s =>
      (s.name || '').toLowerCase().includes((specialtySearch || '').toLowerCase())
    );
  }, [specialties, specialtySearch]);

  useEffect(() => {
    fetchData();
    if (initialData) {
      let consultDate = '';
      let periodValue = '1';
      let periodUnit = 'months';

      if (initialData.notes) {
        const matchDate = initialData.notes.match(/realizada em: (\d{2})\/(\d{2})\/(\d{4})/);
        if (matchDate) {
          consultDate = `${matchDate[3]}-${matchDate[2]}-${matchDate[1]}`;
        }

        const matchPeriod = initialData.notes.match(/Período de retorno: (\d+) (\w+)/);
        if (matchPeriod) {
          periodValue = matchPeriod[1];
          const unitLabel = matchPeriod[2].toLowerCase();
          if (unitLabel.includes('dia')) periodUnit = 'days';
          else if (unitLabel.includes('semana')) periodUnit = 'weeks';
          else if (unitLabel.includes('mês') || unitLabel.includes('meses')) periodUnit = 'months';
        } else {
          const matchOld = initialData.notes.match(/Período de retorno: (\d+)/);
          if (matchOld) periodValue = matchOld[1];
        }
      }

      let notesValue = '';
      if (initialData.notes) {
        const parts = initialData.notes.split('\n\nObservação: ');
        if (parts.length > 1) {
          notesValue = parts[1];
        }
      }

      const rawPhone = initialData.patients?.phone || '';
      const [p1, p2] = rawPhone.split(' / ');
      if (p2) setShowPhone2(true);

      setFormData({
        patientId: initialData.patient_id || '',
        patientName: initialData.patients?.name || '',
        phone: p1 || '',
        phone2: p2 || '',
        cpf: initialData.patients?.cpf || '',
        doctorId: initialData.doctor_id || '',
        consultationDate: consultDate,
        returnPeriodValue: periodValue,
        returnPeriodUnit: periodUnit,
        forecastDate: initialData.date ? initialData.date.split('T')[0] : '',
        notes: notesValue,
        birthDate: initialData.patients?.birth_date || '',
        condition: initialData.patients?.condition || 'none',
        is_sus: initialData.patients?.is_sus || false,
        status: (initialData.status === 'try_sooner'
          ? 'try_sooner'
          : initialData.status === 'urgent'
            ? 'urgent'
            : 'scheduled') as 'scheduled' | 'try_sooner' | 'urgent'
      });

      if (initialData.doctors?.name) {
        setDoctorSearch(initialData.doctors.name);
      }
      if (initialData.patients?.name) {
        setSearchTerm(initialData.patients.name);
      }
    }
  }, [initialData]);

  useEffect(() => {
    if (formData.consultationDate && formData.returnPeriodValue) {
      const [year, month, day] = formData.consultationDate.split('-').map(Number);
      const date = new Date(year, month - 1, day);
      const value = parseInt(formData.returnPeriodValue);

      if (formData.returnPeriodUnit === 'days') {
        date.setDate(date.getDate() + value);
      } else if (formData.returnPeriodUnit === 'weeks') {
        date.setDate(date.getDate() + value * 7);
      } else {
        date.setMonth(date.getMonth() + value);
      }

      const fYear = date.getFullYear();
      const fMonth = String(date.getMonth() + 1).padStart(2, '0');
      const fDay = String(date.getDate()).padStart(2, '0');

      setFormData(prev => ({ ...prev, forecastDate: `${fYear}-${fMonth}-${fDay}` }));
    }
  }, [formData.consultationDate, formData.returnPeriodValue, formData.returnPeriodUnit]);

  const fetchData = async () => {
    try {
      const [docRes, specRes] = await Promise.all([
        supabase.from('doctors').select('*').order('name'),
        supabase.from('specialties').select('*')
      ]);

      if (docRes.data) setDoctors(docRes.data);
      if (specRes.data) setSpecialties(specRes.data);
    } catch (error) {
      console.error('Error fetching data:', error);
      addToast('Erro ao carregar dados.', 'error');
    }
  };

  const handleCPFChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    let value = e.target.value.replace(/\D/g, '');
    if (value.length > 11) value = value.slice(0, 11);

    if (value.length > 3) value = `${value.slice(0, 3)}.${value.slice(3)}`;
    if (value.length > 7) value = `${value.slice(0, 7)}.${value.slice(7)}`;
    if (value.length > 11) value = `${value.slice(0, 11)}-${value.slice(11)}`;

    setFormData(prev => ({ ...prev, cpf: value }));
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

  const getDoctorSpecialty = (doctorId: string) => {
    if (isGenericMode) {
      const s = specialties.find(s => s.id === selectedSpecialtyId);
      return s ? s.name : '';
    }
    const doctor = doctors.find(d => d.id === doctorId);
    if (!doctor) return '';
    const specialty = specialties.find(s => s.id === doctor.specialty_id);
    return specialty ? specialty.name : 'Especialidade não encontrada';
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;

    // Validation
    if (!searchTerm.trim()) {
      addToast('O nome do paciente é obrigatório.', 'error');
      return;
    }

    if (isGenericMode) {
      if (!selectedSpecialtyId) {
        addToast('A especialidade é obrigatória no modo "Qualquer Profissional".', 'error');
        return;
      }
    } else {
      if (!formData.doctorId) {
        addToast('O médico responsável é obrigatório.', 'error');
        return;
      }
    }
    if (!formData.consultationDate) {
      addToast('A data da consulta base é obrigatória.', 'error');
      return;
    }
    if (!formData.returnPeriodValue) {
      addToast('O tempo para retorno é obrigatório.', 'error');
      return;
    }

    setLoading(true);

    try {
      let patientId = formData.patientId || initialData?.patient_id || '';
      const cleanName = searchTerm.trim();
      const cleanCPF = formData.cpf.replace(/\D/g, '');
      const finalCPF = cleanCPF ? formData.cpf.trim() : null;
      const finalPhone = [formData.phone, formData.phone2].filter(p => p.trim()).join(' / ');

      if (initialData?.id && patientId) {
        const selectedDoctorForCheck = doctors.find(d => d.id === formData.doctorId);
        let dupQuery = supabase
          .from('appointments')
          .select('id, specialty_id, doctor_id').is('deleted_at', null)
          .eq('patient_id', patientId)
          .in('status', ['scheduled', 'urgent', 'waiting_sus', 'try_sooner'])
          .neq('id', initialData.id);
        const { data: pendingAppointments } = await dupQuery;

        const isDuplicate = pendingAppointments?.some(apt =>
          (apt.doctor_id === formData.doctorId && !isGenericMode && formData.doctorId !== '') ||
          (apt.specialty_id === (isGenericMode ? selectedSpecialtyId : selectedDoctorForCheck?.specialty_id))
        );

        if (isDuplicate) {
          addToast(`Este paciente já possui um agendamento pendente para esta especialidade ou médico.`, 'warning');
          setLoading(false);
          return;
        }

        const { error: updatePatientError } = await supabase
          .from('patients')
          .update({
            name: cleanName,
            phone: finalPhone,
            cpf: finalCPF,
            birth_date: formData.birthDate || null,
            condition: formData.condition,
            is_sus: formData.is_sus
          })
          .eq('id', patientId);
        if (updatePatientError) throw updatePatientError;
      } else if (cleanCPF) {
        // Check if patient exists by CPF (formatted or raw)
        const { data: cpfResults } = await supabase
          .from('patients')
          .select('id, name, is_blocked')
          .or(`cpf.eq.${formData.cpf},cpf.eq.${cleanCPF}`);

        if (cpfResults && cpfResults.length > 0) {
          const existingPatient = cpfResults[0];
          patientId = existingPatient.id;

          const selectedDoctorForCheck = doctors.find(d => d.id === formData.doctorId);
          let dupQuery = supabase
            .from('appointments')
            .select('id, specialty_id, doctor_id').is('deleted_at', null)
            .eq('patient_id', patientId)
            .in('status', ['scheduled', 'urgent', 'waiting_sus', 'try_sooner']);
          if (initialData?.id) {
            dupQuery = dupQuery.neq('id', initialData.id);
          }
          const { data: pendingAppointments } = await dupQuery;

          const isDuplicate = pendingAppointments?.some(apt =>
            (apt.doctor_id === formData.doctorId && !isGenericMode && formData.doctorId !== '') ||
            (apt.specialty_id === (isGenericMode ? selectedSpecialtyId : selectedDoctorForCheck?.specialty_id))
          );

          if (isDuplicate) {
            addToast(`Este paciente já possui um agendamento pendente para esta especialidade ou médico.`, 'warning');
            setLoading(false);
            return;
          }

          const { error: updateCpfPatientError } = await supabase
            .from('patients')
            .update({
              name: cleanName,
              phone: finalPhone,
              cpf: finalCPF,
              birth_date: formData.birthDate || null,
              condition: formData.condition,
              is_sus: formData.is_sus
            })
            .eq('id', patientId);
          if (updateCpfPatientError) throw updateCpfPatientError;
        } else {
          const { data: nameResults } = await supabase
            .rpc('search_patients', { search_term: cleanName })
            .select('id, name, is_blocked, cpf');

          const matchedPatient = Array.isArray(nameResults) ? nameResults.find((p: any) =>
            normalizeString(p.name) === normalizeString(cleanName)
          ) : null;

          if (matchedPatient) {
            patientId = matchedPatient.id;

            const selectedDoctorForCheck = doctors.find(d => d.id === formData.doctorId);
            let dupQuery = supabase
              .from('appointments')
              .select('id, specialty_id, doctor_id').is('deleted_at', null)
              .eq('patient_id', patientId)
              .in('status', ['scheduled', 'urgent', 'waiting_sus', 'try_sooner']);
            if (initialData?.id) {
              dupQuery = dupQuery.neq('id', initialData.id);
            }
            const { data: pendingAppointments } = await dupQuery;

            const isDuplicate = pendingAppointments?.some(apt =>
              (apt.doctor_id === formData.doctorId && !isGenericMode && formData.doctorId !== '') ||
              (apt.specialty_id === (isGenericMode ? selectedSpecialtyId : selectedDoctorForCheck?.specialty_id))
            );

            if (isDuplicate) {
              addToast(`Este paciente já possui um agendamento pendente para esta especialidade ou médico.`, 'warning');
              setLoading(false);
              return;
            }

            const { error: updateMatchedPatientError } = await supabase
              .from('patients')
              .update({
                phone: finalPhone,
                cpf: finalCPF,
                birth_date: formData.birthDate || null,
                condition: formData.condition,
                is_sus: formData.is_sus
              })
              .eq('id', patientId);
            if (updateMatchedPatientError) throw updateMatchedPatientError;
          } else {
            const { data: newPatient, error: createError } = await supabase
            .from('patients')
            .insert([{ name: cleanName, phone: finalPhone, cpf: finalCPF, birth_date: formData.birthDate || null, condition: formData.condition, is_sus: formData.is_sus }])
            .select()
            .single();
            if (createError) throw createError;
            patientId = newPatient.id;
          }
        }
      } else {
        // Legacy flow without CPF
        const { data: nameResults } = await supabase
          .rpc('search_patients', { search_term: cleanName })
          .select('id, name, is_blocked');

        const matchedPatient = Array.isArray(nameResults) ? nameResults.find((p: any) =>
          normalizeString(p.name) === normalizeString(cleanName)
        ) : null;

        if (matchedPatient) {
          patientId = matchedPatient.id;

          const selectedDoctorForCheck = doctors.find(d => d.id === formData.doctorId);
          let dupQuery = supabase
            .from('appointments')
            .select('id, specialty_id, doctor_id').is('deleted_at', null)
            .eq('patient_id', patientId)
            .in('status', ['scheduled', 'urgent', 'waiting_sus', 'try_sooner']);
          if (initialData?.id) {
            dupQuery = dupQuery.neq('id', initialData.id);
          }
          const { data: pendingAppointments } = await dupQuery;

          const isDuplicate = pendingAppointments?.some(apt =>
            (apt.doctor_id === formData.doctorId && formData.doctorId !== '') ||
            (apt.specialty_id === (isGenericMode ? selectedSpecialtyId : selectedDoctorForCheck?.specialty_id))
          );

          if (isDuplicate) {
            addToast(`Este paciente já possui um agendamento pendente para esta especialidade ou médico.`, 'warning');
            setLoading(false);
            return;
          }

          await supabase
            .from('patients')
            .update({
              phone: finalPhone,
              birth_date: formData.birthDate || null,
              condition: formData.condition,
              is_sus: formData.is_sus
            })
            .eq('id', patientId);
        } else {
          const { data: newPatient, error: createError } = await supabase
          .from('patients')
          .insert([{ name: cleanName, phone: finalPhone, cpf: null, birth_date: formData.birthDate || null, condition: formData.condition, is_sus: formData.is_sus }])
          .select()
          .single();
          if (createError) throw createError;
          patientId = newPatient.id;
        }
      }

      // Discharge block verification is handled reactively by the useEffect hooks
      if (dischargeBlockWarning) {
          addToast(dischargeBlockWarning, 'error');
          setLoading(false);
          return;
      }
      // ----------------------------------------
      // Verify specialty-specific block in handleSubmit
      const checkDoc = doctors.find(d => d.id === formData.doctorId);
      const checkSpecId = isGenericMode ? selectedSpecialtyId : (checkDoc?.specialty_id || null);
      
      if (patientId && checkSpecId) {
        const { data: specAbs } = await supabase
          .from('appointments')
          .select('id')
          .eq('patient_id', patientId)
          .eq('specialty_id', checkSpecId)
          .eq('status', 'absent')
          .is('deleted_at', null);

        if (specAbs && specAbs.length >= 2) {
          setIsBlocked(true);
          const specName = specialties.find(s => s.id === checkSpecId)?.name || 'esta especialidade';
          addToast(`Este paciente está bloqueado para agendamentos em ${specName} por excesso de faltas.`, 'error');
          setLoading(false);
          return;
        }
      }
      // ----------------------------------------

      const [cYear, cMonth, cDay] = formData.consultationDate.split('-');

      const unitLabels: Record<string, string> = {
        days: parseInt(formData.returnPeriodValue) === 1 ? 'dia' : 'dias',
        weeks: parseInt(formData.returnPeriodValue) === 1 ? 'semana' : 'semanas',
        months: parseInt(formData.returnPeriodValue) === 1 ? 'mês' : 'meses'
      };

      const returnNotes = `Consulta base realizada em: ${cDay}/${cMonth}/${cYear}\nPeríodo de retorno: ${formData.returnPeriodValue} ${unitLabels[formData.returnPeriodUnit]}`;
      const finalNotes = `${returnNotes}${formData.notes ? '\n\nObservação: ' + formData.notes : ''}`;


      // Submit logic
      const selectedDoctor = doctors.find(d => d.id === formData.doctorId);
      const initialForecastOnly = initialData?.date ? initialData.date.split('T')[0] : null;
      const resolvedReturnDate = (initialData?.id && initialForecastOnly === formData.forecastDate)
        ? initialData.date
        : new Date(formData.forecastDate + 'T12:00:00').toISOString();

      const appointmentData = {
        patient_id: patientId,
        doctor_id: isGenericMode ? null : formData.doctorId,
        specialty_id: isGenericMode ? selectedSpecialtyId : (selectedDoctor?.specialty_id || null),
        type: 'Retorno',
        date: resolvedReturnDate,
        status: formData.status || 'scheduled',
        notes: finalNotes,
        is_sus: formData.is_sus
      };

      let createdId: string | undefined = initialData?.id;
      let createdDate: string | undefined = initialData?.date;
      let createdStatus: string | undefined = initialData?.status;

      if (initialData?.id) {
        // Garantir que o payload nunca seja undefined para evitar erro de JSON
        const updatePayload = appointmentData || {};
        const { error } = await supabase
          .from('appointments')
          .update(updatePayload)
          .eq('id', initialData.id);
        if (error) throw error;
        createdDate = appointmentData.date;
        createdStatus = appointmentData.status;
        addToast('Retorno atualizado com sucesso!', 'success');
      } else {
        const { data, error } = await supabase
          .from('appointments')
          .insert([appointmentData])
          .select('id, date, status');
        if (error) throw error;
        
        if (data && data.length > 0) {
            createdId = data[0].id;
            createdDate = data[0].date;
            createdStatus = data[0].status;
        }
        addToast('Retorno agendado com sucesso!', 'success');
      }

      if (onSuccess) {
        onSuccess(createdId, createdDate, createdStatus);
      }
    } catch (error: any) {
      console.error('Error creating appointment:', error);
      const errorMessage = error.message || error.details || 'Erro desconhecido';
      if (error.message?.includes('JWT')) {
        addToast('Sessão expirada. Por favor, recarregue a página.', 'error');
      } else {
        addToast(`Erro ao realizar agendamento: ${errorMessage}`, 'error');
      }
    } finally {
      setLoading(false);
    }
  };

  const selectedDoctorForRender = doctors.find(d => d.id === formData.doctorId);
  const targetSpecialtyIdForRender = isGenericMode ? selectedSpecialtyId : (selectedDoctorForRender?.specialty_id || null);
  const isSpecialtyBlocked = !!(targetSpecialtyIdForRender && patientAbsences[targetSpecialtyIdForRender] >= 2);

  return (
    <>
    <form onSubmit={handleSubmit} className="animate-in fade-in slide-in-from-bottom-4 duration-500 pb-4">
      <fieldset disabled={loading} className="space-y-3 group-disabled:opacity-70 transition-opacity">
        {/* Patient Data Section */}
        <div className="bg-white rounded-[1rem] shadow-sm border border-slate-200 z-[100] relative overflow-visible">
          <div className="px-4 py-2 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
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
                    onClick={() => copyToClipboard(searchTerm, 'Nome', addToast)}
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
                  value={searchTerm}
                  onChange={(text) => {
                    const formatted = formatPatientName(text);
                    setSearchTerm(formatted);
                    setFormData(prev => ({ ...prev, patientName: formatted, patientId: '' }));
                  }}
                  onSelect={(patient) => {
                    const formattedName = formatPatientName(patient.name);
                    const rawPhone = patient.phone || '';
                    const [p1, p2] = rawPhone.split(' / ');
                    setSearchTerm(formattedName);
                    setFormData(prev => ({
                      ...prev,
                      patientName: formattedName,
                      patientId: patient.id,
                      phone: p1 || '',
                      phone2: p2 || '',
                      cpf: patient.cpf || prev.cpf,
                      birthDate: patient.birth_date || prev.birthDate,
                      condition: (patient.condition as any) || 'none',
                      is_sus: !!patient.is_sus
                    }));
                    if (p2) setShowPhone2(true);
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
                value={formData.birthDate || ''}
                onChange={(date) => setFormData(p => ({ ...p, birthDate: date }))}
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

          <div className="px-4 pb-4">
            <button
              type="button"
              onClick={() => setFormData(prev => ({ ...prev, is_sus: !prev.is_sus }))}
              className={`flex items-center gap-2 px-3 py-2 rounded-xl border transition-all ${formData.is_sus ? 'bg-blue-50 border-blue-200 text-blue-700 shadow-sm' : 'bg-slate-50 border-slate-300 text-slate-400 opacity-60'}`}
            >
              <div className={`w-3.5 h-3.5 rounded-full border-2 flex items-center justify-center transition-all ${formData.is_sus ? 'border-blue-600 bg-blue-600' : 'border-slate-300'}`}>
                {formData.is_sus && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
              </div>
              <span className="text-[10px] font-black uppercase tracking-widest">Paciente SUS</span>
            </button>
          </div>
        </div>

        {/* Return Details Section */}
        <div className="bg-white rounded-[1rem] shadow-sm border border-slate-200 z-20 relative overflow-visible">
          <div className="px-4 py-2 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
            <h3 className="font-bold text-slate-700 text-xs uppercase tracking-wider flex items-center gap-2">
              <Calendar size={14} className="text-indigo-500" /> Detalhes do Retorno
            </h3>
          </div>

          <div className="p-4 grid grid-cols-12 gap-4">
            <div className="col-span-12 md:col-span-5 space-y-1">
              <div className="flex items-center justify-between mb-1">
                <label className="text-[10px] font-bold text-slate-400 ml-1 uppercase tracking-widest">
                  {isGenericMode ? 'Especialidade' : 'Profissional'}
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setIsGenericMode(!isGenericMode);
                    setFormData(prev => ({ ...prev, doctorId: '' }));
                    setDoctorSearch('');
                    setSelectedSpecialtyId('');
                    setSpecialtySearch('');
                  }}
                  className="text-[9px] font-bold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded transition-colors"
                >
                  {isGenericMode ? 'Buscar Médico' : 'Qualquer Um?'}
                </button>
              </div>

              <div className="relative group z-[60]">
                {/* Search Input for Doctor/Specialty - Compact */}
                <div className="relative">
                  <input
                    type="text"
                    disabled={isGenericMode}
                    placeholder={isGenericMode ? "Qualquer Profissional" : "Busque..."}
                    className={`w-full px-3 py-2.5 rounded-xl border ${isGenericMode ? 'border-slate-200 bg-slate-100 text-slate-400' : 'border-slate-200 bg-slate-50 focus:bg-white focus:border-indigo-500'} outline-none font-bold text-slate-700 text-xs h-[42px]`}
                    value={isGenericMode ? '' : doctorSearch}
                    onChange={(e) => {
                      if (isGenericMode) return;
                      const val = e.target.value;
                      setDoctorSearch(val);
                      const filtered = doctors.filter(d =>
                        !d.is_generic &&
                        (d.name || '').toLowerCase().includes(val.toLowerCase())
                      );
                      if (val.trim().length > 0) {
                        setIsDocDropdownOpen(true);
                        setActiveDocIndex(filtered.length > 0 ? 0 : -1);
                      } else {
                        setIsDocDropdownOpen(false);
                      }
                    }}
                    onFocus={() => {
                      if (!isGenericMode && doctorSearch.trim().length > 0) {
                        const filtered = doctors.filter(d =>
                          !d.is_generic &&
                          (d.name || '').toLowerCase().includes(doctorSearch.toLowerCase())
                        );
                        setIsDocDropdownOpen(true);
                        setActiveDocIndex(filtered.length > 0 ? 0 : -1);
                      }
                    }}
                    onBlur={() => setTimeout(() => setIsDocDropdownOpen(false), 200)}
                    onKeyDown={(e) => {
                      if (!isDocDropdownOpen) return;
                      const filtered = filteredDoctorsList;

                      if (e.key === 'ArrowDown') {
                        e.preventDefault();
                        setActiveDocIndex(prev => prev < filtered.length - 1 ? prev + 1 : prev);
                      } else if (e.key === 'ArrowUp') {
                        e.preventDefault();
                        setActiveDocIndex(prev => prev > 0 ? prev - 1 : 0);
                      } else if (e.key === 'Enter') {
                        e.preventDefault();
                        e.stopPropagation();
                        const targetIdx = activeDocIndex >= 0 ? activeDocIndex : 0;
                        if (filtered[targetIdx]) {
                          const d = filtered[targetIdx];
                          setFormData(p => ({ ...p, doctorId: d.id }));
                          setDoctorSearch(d.name);
                          setIsDocDropdownOpen(false);
                        } else if (doctorSearch.trim()) {
                          setIsDocDropdownOpen(false);
                        }
                      } else if (e.key === 'Escape') {
                        e.preventDefault();
                        e.stopPropagation();
                        setIsDocDropdownOpen(false);
                      }
                    }}
                  />
                  {/* Reuse existing dropdown logic but adapt styles if needed - kept existing logic structure for simplicity but applied compact classes */}
                  {!isGenericMode && isDocDropdownOpen && (
                    <div className="absolute top-full left-0 right-0 mt-1 glass-dropdown rounded-xl z-50 max-h-40 overflow-y-auto">
                      {filteredDoctorsList.map((d, i) => (
                        <button key={d.id} type="button" onMouseDown={(e) => e.preventDefault()} className={`w-full text-left px-4 py-2 hover:bg-slate-50 text-xs font-bold text-slate-700 border-b border-slate-50 last:border-0 ${i === activeDocIndex ? 'bg-indigo-50 border-l-4 border-l-indigo-500 pl-4' : ''}`}
                          onClick={() => { setFormData(p => ({ ...p, doctorId: d.id })); setDoctorSearch(d.name); setIsDocDropdownOpen(false); }}
                          onMouseMove={() => setActiveDocIndex(i)}>
                          {d.name}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Auto-populated Specialty Field */}
              {!isGenericMode && formData.doctorId && (
                <div className="mt-2 animate-in fade-in slide-in-from-top-2 duration-300">
                  <label className="text-[10px] font-bold text-slate-400 ml-1 uppercase tracking-widest">Especialidade</label>
                  <div className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-100 text-slate-500 font-bold text-xs h-[42px] flex items-center">
                    {getDoctorSpecialty(formData.doctorId)}
                  </div>
                </div>
              )}

              {/* Specialty Logic for Generic Mode */}
              {isGenericMode && (
                <div className="relative mt-2">
                  <input
                    type="text"
                    placeholder="Especialidade..."
                    className="w-full px-3 py-2.5 rounded-xl border border-indigo-200 bg-indigo-50/50 focus:bg-white outline-none font-bold text-slate-700 text-xs h-[42px]"
                    value={specialtySearch}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSpecialtySearch(val);
                      const filtered = specialties.filter(s =>
                        (s.name || '').toLowerCase().includes(val.toLowerCase())
                      );
                      if (val.length > 0) {
                        setIsSpecDropdownOpen(true);
                        setActiveSpecIndex(filtered.length > 0 ? 0 : -1);
                      } else {
                        setIsSpecDropdownOpen(false);
                      }
                    }}
                    onFocus={() => {
                      if (specialtySearch.trim().length > 0) {
                        const filtered = specialties.filter(s =>
                          (s.name || '').toLowerCase().includes(specialtySearch.toLowerCase())
                        );
                        setIsSpecDropdownOpen(true);
                        setActiveSpecIndex(filtered.length > 0 ? 0 : -1);
                      }
                    }}
                    onBlur={() => setTimeout(() => setIsSpecDropdownOpen(false), 200)}
                    onKeyDown={(e) => {
                      if (!isSpecDropdownOpen) return;
                      const filtered = filteredSpecialtiesList;

                      if (e.key === 'ArrowDown') {
                        e.preventDefault();
                        setActiveSpecIndex(prev => prev < filtered.length - 1 ? prev + 1 : prev);
                      } else if (e.key === 'ArrowUp') {
                        e.preventDefault();
                        setActiveSpecIndex(prev => prev > 0 ? prev - 1 : 0);
                      } else if (e.key === 'Enter') {
                        e.preventDefault();
                        e.stopPropagation();
                        const targetIdx = activeSpecIndex >= 0 ? activeSpecIndex : 0;
                        if (filtered[targetIdx]) {
                          const s = filtered[targetIdx];
                          setSelectedSpecialtyId(s.id);
                          setSpecialtySearch(s.name);
                          setIsSpecDropdownOpen(false);
                        } else if (specialtySearch.trim()) {
                          setIsSpecDropdownOpen(false);
                        }
                      } else if (e.key === 'Escape') {
                        e.preventDefault();
                        e.stopPropagation();
                        setIsSpecDropdownOpen(false);
                      }
                    }}
                  />
                  {isSpecDropdownOpen && (
                    <div className="absolute top-full left-0 right-0 mt-1 glass-dropdown rounded-xl z-50 max-h-40 overflow-y-auto">
                      {filteredSpecialtiesList.map((s, i) => (
                        <button key={s.id} type="button" onMouseDown={(e) => e.preventDefault()} className={`w-full text-left px-4 py-2 hover:bg-indigo-50 text-xs font-bold text-slate-700 border-b border-slate-50 ${i === activeSpecIndex ? 'bg-indigo-50 border-l-4 border-l-indigo-500 pl-4' : ''}`}
                          onClick={() => { setSelectedSpecialtyId(s.id); setSpecialtySearch(s.name); setIsSpecDropdownOpen(false); }}
                          onMouseMove={() => setActiveSpecIndex(i)}>
                          {s.name}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="col-span-12 md:col-span-7 space-y-1">
              <label className="text-[10px] font-bold text-slate-400 ml-1 uppercase tracking-widest">Data da Consulta</label>
              <div className="flex gap-2 items-center">
                <div className="flex-1 relative z-50">
                  <ModernDatePicker value={formData.consultationDate} onChange={d => setFormData({ ...formData, consultationDate: d })} required />
                </div>
                <div className="shrink-0 flex gap-2">
                  <input type="number" min="1" className="w-16 px-2 py-2.5 rounded-xl border border-slate-200 text-center text-xs font-bold outline-none h-[42px]" value={formData.returnPeriodValue} onChange={e => setFormData({ ...formData, returnPeriodValue: e.target.value })} />
                  <div className="w-28">
                    <ModernSelect value={formData.returnPeriodUnit} options={[{ value: 'days', label: 'Dias' }, { value: 'weeks', label: 'Semanas' }, { value: 'months', label: 'Meses' }]} onChange={v => setFormData({ ...formData, returnPeriodUnit: v })} />
                  </div>
                </div>
              </div>
              <div className="pt-2">
                <div className="bg-slate-50 px-3 py-2 rounded-lg border border-slate-100 flex items-center justify-between">
                  <span className="text-[9px] font-bold text-slate-400 uppercase">Data Final</span>
                  <span className="text-sm font-black text-indigo-600">{formData.forecastDate ? new Date(formData.forecastDate).toLocaleDateString('pt-BR') : '-'}</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Observation Section — Destaque visual para informações importantes */}
        <div className={`rounded-[1rem] shadow-sm border z-10 relative overflow-hidden mb-4 transition-all ${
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
              placeholder="Adicione informações importantes sobre o paciente ou retorno..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-amber-200/90 bg-white focus:border-amber-500 focus:ring-2 focus:ring-amber-200/70 transition-all outline-none font-semibold text-slate-800 text-xs min-h-[58px] resize-none placeholder:font-normal placeholder:text-slate-400"
              value={formData.notes}
              onChange={e => setFormData({ ...formData, notes: e.target.value })}
            />
          </div>
        </div>

        {isSpecialtyBlocked && (
          <div className="bg-rose-50 border-2 border-rose-200 text-rose-700 px-5 py-4 rounded-xl mb-6 font-bold text-sm shadow-sm flex items-center gap-3 animate-in fade-in slide-in-from-bottom-2 duration-300">
            <AlertCircle size={24} className="shrink-0" />
            <p>Este paciente está bloqueado para agendamentos em {isGenericMode ? specialties.find(s => s.id === selectedSpecialtyId)?.name : selectedDoctorForRender?.specialty?.name || specialties.find(s => s.id === selectedDoctorForRender?.specialty_id)?.name || 'esta especialidade'} por excesso de faltas.</p>
          </div>
        )}

        {dischargeBlockWarning && (
          <div className="bg-rose-50 border-2 border-rose-200 text-rose-700 px-5 py-4 rounded-xl mb-6 font-bold text-sm shadow-sm flex items-center gap-3 animate-in fade-in slide-in-from-bottom-2 duration-300">
            <AlertCircle size={24} className="shrink-0" />
            <p>{dischargeBlockWarning}</p>
          </div>
        )}

        <div className="flex flex-col md:flex-row items-center justify-between gap-3 pt-0">
          <div
            className="flex items-center gap-2 bg-slate-50 p-2 pr-3 rounded-xl cursor-pointer hover:bg-slate-100 transition-colors select-none border border-slate-100"
            onClick={() => setFormData(prev => ({ ...prev, status: prev.status === 'try_sooner' ? 'scheduled' : 'try_sooner' }))}
          >
            <div className={`w-10 h-10 shrink-0 rounded-full flex items-center justify-center transition-all ${formData.status === 'try_sooner' ? 'bg-amber-500 text-white shadow-[0_0_16px_rgba(245,158,11,0.45)]' : 'bg-slate-300 text-slate-500'}`}>
              <Clock size={20} />
            </div>
            <div className="flex flex-col">
              <span className={`text-sm font-black uppercase tracking-wider ${formData.status === 'try_sooner' ? 'text-amber-600' : 'text-slate-500'}`}>
                {formData.status === 'try_sooner' ? 'Tentar Antes' : 'Sem Prioridade'}
              </span>
              <span className="text-[10px] font-bold text-slate-400">Clique para alternar</span>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading || isBlocked || isSpecialtyBlocked || !!dischargeBlockWarning}
            className="w-full md:w-auto bg-gradient-to-r from-blue-800 to-indigo-700 hover:from-blue-700 hover:to-indigo-600 text-white px-8 py-3 rounded-xl font-bold text-xs uppercase tracking-widest border border-blue-400/25 shadow-[0_0_16px_rgba(37,99,235,0.28)] active:scale-95 transition-all flex items-center justify-center gap-2 disabled:opacity-70 disabled:cursor-not-allowed cursor-pointer"
          >
            <Save size={16} />
            {loading ? 'Salvando...' : (isBlocked || isSpecialtyBlocked || dischargeBlockWarning ? 'Operação Bloqueada' : 'Confirmar')}
          </button>
        </div>
      </fieldset>
    </form>
      <PatientModal
        isOpen={isPatientModalOpen}
        onClose={(updatedPatient) => {
          setIsPatientModalOpen(false);
          if (updatedPatient) {
            const [p1, p2] = (updatedPatient.phone || '').split(' / ');
            setSearchTerm(formatPatientName(updatedPatient.name));
            setFormData(prev => ({
              ...prev,
              patientName: formatPatientName(updatedPatient.name),
              cpf: updatedPatient.cpf || prev.cpf,
              phone: p1 || prev.phone,
              phone2: p2 || prev.phone2,
              birthDate: updatedPatient.birth_date || prev.birthDate,
              condition: (updatedPatient.condition as any) || prev.condition,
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

export default FormRetorno;
