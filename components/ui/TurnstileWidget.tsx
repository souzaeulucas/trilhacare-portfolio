import React, { useEffect, useRef } from 'react';

declare global {
    interface Window {
        turnstile?: {
            render: (
                container: HTMLElement,
                options: {
                    sitekey: string;
                    theme?: 'light' | 'dark' | 'auto';
                    language?: string;
                    size?: 'normal' | 'compact' | 'flexible';
                    callback?: (token: string) => void;
                    'expired-callback'?: () => void;
                    'error-callback'?: () => void;
                }
            ) => string;
            reset: (widgetId?: string) => void;
            remove: (widgetId?: string) => void;
        };
    }
}

interface TurnstileWidgetProps {
    siteKey: string;
    theme: 'light' | 'dark';
    resetNonce: number;
    onVerify: (token: string) => void;
    onExpire: () => void;
}

const TURNSTILE_SCRIPT_ID = 'cf-turnstile-api-script';
const TURNSTILE_SCRIPT_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

let scriptLoadPromise: Promise<void> | null = null;

const ensureTurnstileScript = (): Promise<void> => {
    if (typeof window === 'undefined') return Promise.resolve();
    if (window.turnstile) return Promise.resolve();
    if (scriptLoadPromise) return scriptLoadPromise;

    scriptLoadPromise = new Promise((resolve, reject) => {
        const existing = document.getElementById(TURNSTILE_SCRIPT_ID) as HTMLScriptElement | null;
        if (existing) {
            existing.addEventListener('load', () => resolve(), { once: true });
            existing.addEventListener('error', () => reject(new Error('Falha ao carregar Turnstile')), { once: true });
            return;
        }

        const script = document.createElement('script');
        script.id = TURNSTILE_SCRIPT_ID;
        script.src = TURNSTILE_SCRIPT_SRC;
        script.async = true;
        script.defer = true;
        script.onload = () => resolve();
        script.onerror = () => {
            scriptLoadPromise = null;
            reject(new Error('Falha ao carregar verificação anti-bot'));
        };
        document.head.appendChild(script);
    });

    return scriptLoadPromise;
};

/**
 * Widget Cloudflare Turnstile para proteção contra bots em Login e Recuperação de Senha.
 */
const TurnstileWidget: React.FC<TurnstileWidgetProps> = ({
    siteKey,
    theme,
    resetNonce,
    onVerify,
    onExpire,
}) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const widgetIdRef = useRef<string | null>(null);
    const callbacksRef = useRef({ onVerify, onExpire });

    useEffect(() => {
        callbacksRef.current = { onVerify, onExpire };
    }, [onVerify, onExpire]);

    useEffect(() => {
        let cancelled = false;

        ensureTurnstileScript()
            .then(() => {
                if (cancelled || !containerRef.current || !window.turnstile) return;

                if (widgetIdRef.current) {
                    try {
                        window.turnstile.remove(widgetIdRef.current);
                    } catch {
                        // ignore cleanup error
                    }
                    widgetIdRef.current = null;
                }

                widgetIdRef.current = window.turnstile.render(containerRef.current, {
                    sitekey: siteKey,
                    theme,
                    language: 'pt-br',
                    size: 'flexible',
                    callback: (token: string) => callbacksRef.current.onVerify(token),
                    'expired-callback': () => callbacksRef.current.onExpire(),
                    'error-callback': () => callbacksRef.current.onExpire(),
                });
            })
            .catch(() => {
                callbacksRef.current.onExpire();
            });

        return () => {
            cancelled = true;
            if (widgetIdRef.current && window.turnstile) {
                try {
                    window.turnstile.remove(widgetIdRef.current);
                } catch {
                    // ignore cleanup error
                }
                widgetIdRef.current = null;
            }
        };
    }, [siteKey, theme]);

    useEffect(() => {
        if (resetNonce === 0) return;
        if (widgetIdRef.current && window.turnstile) {
            try {
                window.turnstile.reset(widgetIdRef.current);
            } catch {
                // ignore reset error
            }
        }
        callbacksRef.current.onExpire();
    }, [resetNonce]);

    return <div ref={containerRef} className="w-full min-h-[65px] flex items-center justify-center" />;
};

export default TurnstileWidget;
