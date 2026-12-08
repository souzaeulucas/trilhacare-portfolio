import React, { useState, useRef, useEffect } from 'react';
import { ChevronDown, Check, Search, X, Stethoscope } from 'lucide-react';
import { normalizeText } from '../../utils/formatters';

interface Option {
    value: string;
    label: string;
}

interface ModernDoctorSelectProps {
    value: string;
    onChange: (value: string) => void;
    options: Option[];
    label?: string;
    placeholder?: string;
    required?: boolean;
    disabled?: boolean;
}

const ModernDoctorSelect: React.FC<ModernDoctorSelectProps> = ({
    value,
    onChange,
    options,
    label,
    placeholder = "Selecione o médico...",
    required,
    disabled = false
}) => {
    const [isOpen, setIsOpen] = useState(false);
    const [searchTerm, setSearchTerm] = useState('');
    const [activeIndex, setActiveIndex] = useState(0);
    const containerRef = useRef<HTMLDivElement>(null);
    const inputRef = useRef<HTMLInputElement>(null);

    const selectedOption = options.find(opt => opt.value === value);

    // Initial value for searchTerm should be selected label if not open
    useEffect(() => {
        if (!isOpen) {
            setSearchTerm(selectedOption ? selectedOption.label : '');
            setActiveIndex(0);
        }
    }, [isOpen, selectedOption]);

    // Close on click outside
    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
                setIsOpen(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    const filteredOptions = options.filter(opt =>
        normalizeText(opt.label).includes(normalizeText(searchTerm))
    );

    // Reset active index when filter changes
    useEffect(() => {
        setActiveIndex(0);
    }, [searchTerm]);

    const handleSelect = (option: Option) => {
        onChange(option.value);
        setSearchTerm(option.label);
        setIsOpen(false);
    };

    const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        setSearchTerm(e.target.value);
        if (!isOpen) setIsOpen(true);
        // If they clear it, we should probably clear the selection too
        if (e.target.value === '') {
            onChange('');
        }
    };

    const handleKeyDown = (e: React.KeyboardEvent) => {
        if (!isOpen) {
            if (e.key === 'ArrowDown') {
                setIsOpen(true);
            }
            return;
        }

        if (e.key === 'ArrowDown') {
            e.preventDefault();
            setActiveIndex(prev => (prev < filteredOptions.length - 1 ? prev + 1 : prev));
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActiveIndex(prev => (prev > 0 ? prev - 1 : 0));
        } else if (e.key === 'Enter') {
            e.preventDefault();
            if (filteredOptions.length > 0 && activeIndex >= 0) {
                handleSelect(filteredOptions[activeIndex]);
            }
        } else if (e.key === 'Escape') {
            if (isOpen) {
                e.preventDefault();
                e.stopPropagation();
                setIsOpen(false);
            }
        }
    };

    return (
        <div className="space-y-1.5 relative group" ref={containerRef}>
            {label && <label className="text-[10px] font-black text-slate-400 ml-1 uppercase tracking-[0.2em]">{label}</label>}

            <div className="relative">
                <div className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none group-focus-within:text-indigo-500 transition-colors">
                    <Stethoscope size={16} />
                </div>

                <input
                    ref={inputRef}
                    type="text"
                    disabled={disabled}
                    required={required}
                    placeholder={placeholder}
                    className={`
                        w-full pl-10 pr-10 py-2.5 rounded-xl border bg-slate-50/80
                        focus:bg-white focus:border-indigo-500/80
                        transition-all outline-none font-bold text-slate-700 text-xs sm:text-sm placeholder:text-slate-400
                        ${disabled ? 'opacity-50 cursor-not-allowed' : 'border-slate-200/80 hover:border-slate-300'}
                        ${isOpen ? 'border-indigo-500/80 bg-white' : ''}
                    `}
                    value={searchTerm}
                    onChange={handleInputChange}
                    onFocus={() => setIsOpen(true)}
                    onKeyDown={handleKeyDown}
                    autoComplete="off"
                />

                <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-1">
                    {searchTerm && (
                        <button
                            type="button"
                            onClick={() => {
                                setSearchTerm('');
                                onChange('');
                                setIsOpen(true);
                                inputRef.current?.focus();
                            }}
                            className="p-1 hover:bg-slate-200 rounded-full text-slate-400 hover:text-slate-600 transition-colors"
                        >
                            <X size={14} />
                        </button>
                    )}
                    <ChevronDown
                        size={18}
                        className={`transition-all duration-300 ${isOpen ? 'text-indigo-500 rotate-180' : 'text-slate-400'} cursor-pointer`}
                        onClick={() => setIsOpen(!isOpen)}
                    />
                </div>
            </div>

            {isOpen && (
                <div className="absolute top-full left-0 right-0 mt-1.5 glass-dropdown lumen-modal-enter rounded-xl z-[120] overflow-hidden">
                    <div className="max-h-60 overflow-y-auto p-1.5 space-y-0.5 custom-scrollbar">
                        {filteredOptions.length > 0 ? (
                            filteredOptions.map((option, index) => (
                                <button
                                    key={option.value}
                                    type="button"
                                    onMouseDown={(e) => e.preventDefault()}
                                    onClick={() => handleSelect(option)}
                                    onMouseEnter={() => setActiveIndex(index)}
                                    className={`lumen-dropdown-item w-full text-left px-3.5 py-2.5 text-xs sm:text-sm rounded-lg flex items-center justify-between cursor-pointer ${
                                        value === option.value || index === activeIndex
                                            ? 'lumen-dropdown-item-active'
                                            : 'text-slate-800'
                                    }`}
                                >
                                    <span>{option.label}</span>
                                    {value === option.value && <Check size={14} className="text-teal-500 shrink-0" />}
                                </button>
                            ))
                        ) : (
                            <div className="px-4 py-4 text-center text-slate-400 text-xs italic">
                                Nenhum médico encontrado
                            </div>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
};

export default ModernDoctorSelect;
