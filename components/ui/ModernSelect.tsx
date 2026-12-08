import React, { useState, useRef, useEffect } from 'react';
import { ChevronDown, Check } from 'lucide-react';

interface Option {
    value: string;
    label: string;
}

interface ModernSelectProps {
    value: string;
    onChange: (value: string) => void;
    options: Option[];
    label?: string;
    placeholder?: string;
    required?: boolean;
    disabled?: boolean;
}

const ModernSelect: React.FC<ModernSelectProps> = ({ value, onChange, options, label, placeholder = "Selecione uma opção", required, disabled }) => {
    const [isOpen, setIsOpen] = useState(false);
    const containerRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
                setIsOpen(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    const selectedOption = options.find(opt => opt.value === value);

    return (
        <div className="space-y-1.5 relative" ref={containerRef}>
            {label && <label className="text-[10px] font-black text-slate-400 ml-1 uppercase tracking-[0.2em]">{label}</label>}

            <button
                type="button"
                disabled={disabled}
                onClick={() => setIsOpen(!isOpen)}
                className={`
                    w-full px-4 py-2.5 rounded-2xl bg-slate-50 border transition-all flex items-center justify-between gap-3 group cursor-pointer
                    ${isOpen ? 'border-indigo-400/70 bg-white' : 'border-slate-200/70 hover:border-slate-300'}
                    ${disabled ? 'opacity-50 cursor-not-allowed bg-slate-100' : ''}
                `}
            >
                <span className={`text-sm font-bold ${value ? 'text-slate-700' : 'text-slate-400'}`}>
                    {selectedOption ? selectedOption.label : placeholder}
                </span>
                <ChevronDown size={18} className={`${isOpen ? 'text-indigo-500 rotate-180' : 'text-slate-400'} group-hover:text-indigo-500 transition-all duration-300`} />
            </button>

            {isOpen && (
                <div className="absolute top-full left-0 right-0 mt-3 glass-dropdown lumen-modal-enter rounded-[1.5rem] z-[60] overflow-hidden">
                    <div className="max-h-60 overflow-y-auto py-2 px-2 custom-scrollbar space-y-0.5">
                        {options.map((option) => (
                            <button
                                key={option.value}
                                type="button"
                                onClick={() => {
                                    onChange(option.value);
                                    setIsOpen(false);
                                }}
                                className={`
                                    lumen-dropdown-item w-full px-4 py-2.5 rounded-xl text-left text-sm font-semibold flex items-center justify-between cursor-pointer
                                    ${value === option.value
                                        ? 'lumen-dropdown-item-active'
                                        : 'text-slate-700'
                                    }
                                `}
                            >
                                {option.label}
                                {value === option.value && <Check size={14} className="text-indigo-500" />}
                            </button>
                        ))}
                        {options.length === 0 && (
                            <div className="px-4 py-8 text-center text-slate-400 text-xs font-bold uppercase tracking-widest">
                                Nenhuma opção
                            </div>
                        )}
                    </div>
                </div>
            )}

            <input type="hidden" name={label} value={value} required={required} />
        </div>
    );
};

export default ModernSelect;
