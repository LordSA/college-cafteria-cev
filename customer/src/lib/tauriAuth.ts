import { supabase } from '@/lib/supabase';

const TAURI_REDIRECT_URL = 'cafeteria://auth/callback';
const TAURI_PAYMENT_PREFIX = 'cafeteria://payment';
export const TAURI_PAYMENT_EVENT = 'cafteria:tauri-payment';
export const TAURI_LAST_PAYMENT_SESSION_KEY = 'cafteria_last_tauri_payment_deeplink';
const GOOGLE_WEB_CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_WEB_CLIENT_ID;

export interface TauriPaymentDeepLinkDetail {
  status: 'success' | 'failed';
  type: 'order' | 'settlement';
  orderId?: string;
  razorpayOrderId?: string;
  reason?: string;
}

export function isTauriApp(): boolean {
    return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

async function signInWithChromeCustomTab() {
    const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
            redirectTo: TAURI_REDIRECT_URL,
            skipBrowserRedirect: true,
        },
    });

    if (error) throw error;
    if (!data?.url) throw new Error('No OAuth URL returned from Supabase');

    const { openUrl } = await import('@tauri-apps/plugin-opener');
    await openUrl(data.url);
}

export async function loginWithGoogle() {
    if (!isTauriApp()) {
        const { error } = await supabase.auth.signInWithOAuth({
            provider: 'google',
            options: {
                redirectTo: `${window.location.origin}/auth/callback`,
            },
        });
        if (error) throw error;
        return;
    }

    const androidBridge = (window as any).AndroidGoogleAuth;
    if (!androidBridge || !GOOGLE_WEB_CLIENT_ID) {
        return signInWithChromeCustomTab();
    }

    const rawNonce = crypto.randomUUID();
    const hashBuffer = await crypto.subtle.digest(
        'SHA-256',
        new TextEncoder().encode(rawNonce)
    );
    const hashedNonce = Array.from(new Uint8Array(hashBuffer))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');

    return new Promise<void>((resolve, reject) => {
        (window as any).__onNativeGoogleToken = async (
            idToken: string | null,
            err: string | null
        ) => {
            delete (window as any).__onNativeGoogleToken;

            if (err || !idToken) {
                try {
                    await signInWithChromeCustomTab();
                    resolve();
                } catch (fallbackErr) {
                    reject(fallbackErr);
                }
                return;
            }

            const { error } = await supabase.auth.signInWithIdToken({
                provider: 'google',
                token: idToken,
                nonce: rawNonce,
            });

            if (error) reject(error);
            else resolve();
        };

        androidBridge.signIn(GOOGLE_WEB_CLIENT_ID, hashedNonce);
    });
}

async function handleDeepLinkUrl(rawUrl: string) {
    if (rawUrl.startsWith(TAURI_PAYMENT_PREFIX)) {
        try {
            const url = new URL(rawUrl);
            const detail: TauriPaymentDeepLinkDetail = {
                status: url.searchParams.get('status') === 'success' ? 'success' : 'failed',
                type: url.searchParams.get('type') === 'settlement' ? 'settlement' : 'order',
                orderId: url.searchParams.get('order_id') || url.searchParams.get('order') || undefined,
                razorpayOrderId: url.searchParams.get('rzp_order') || undefined,
                reason: url.searchParams.get('reason') || undefined,
            };
            try {
                window.sessionStorage.setItem(TAURI_LAST_PAYMENT_SESSION_KEY, JSON.stringify(detail));
            } catch {}
            window.dispatchEvent(new CustomEvent<TauriPaymentDeepLinkDetail>(TAURI_PAYMENT_EVENT, { detail }));
            if (detail.type === 'order' && !window.location.pathname.startsWith('/checkout')) {
                window.location.assign('/checkout/');
            } else if (detail.type === 'settlement' && !window.location.pathname.startsWith('/profile')) {
                window.location.assign('/profile/');
            }
        } catch {}
        return;
    }

    if (!rawUrl.startsWith(TAURI_REDIRECT_URL)) return;

    const url = new URL(rawUrl);

    const code = url.searchParams.get('code');
    if (code) {
        const { error } = await supabase.auth.exchangeCodeForSession(code);
        if (error) console.error('Supabase exchangeCodeForSession failed:', error);
        return;
    }
    const hash = url.hash.startsWith('#') ? url.hash.slice(1) : url.hash;
    const hashParams = new URLSearchParams(hash);
    const access_token = hashParams.get('access_token');
    const refresh_token = hashParams.get('refresh_token');

    if (access_token && refresh_token) {
        const { error } = await supabase.auth.setSession({
            access_token,
            refresh_token,
        });
        if (error) console.error('Supabase setSession failed:', error);
    }
}

export async function setupTauriDeepLinkListener(): Promise<(() => void) | undefined> {
    if (!isTauriApp()) return;

    const { getCurrent, onOpenUrl } = await import('@tauri-apps/plugin-deep-link');

    const initialUrls = await getCurrent();
    if (initialUrls?.length) {
        for (const url of initialUrls) {
            await handleDeepLinkUrl(url);
        }
    }

    const unlisten = await onOpenUrl(async (urls) => {
        for (const url of urls) {
            await handleDeepLinkUrl(url);
        }
    });

    return unlisten;
}