// Copyright 2026 Signal Messenger, LLC
// SPDX-License-Identifier: AGPL-3.0-only

import '../sandboxedInit.dom.ts';
import type {
  AppLockApiType,
  AppLockResultType,
  AppLockStateType,
} from './types.std.ts';

declare global {
  // oxlint-disable-next-line typescript/consistent-type-definitions
  interface Window {
    AppLock: AppLockApiType;
  }
}

// These strings live here rather than in _locales so that the fork stays
// easy to rebase onto upstream.
const STRINGS = {
  en: {
    unlockTitle: 'App locked',
    unlockDescription: 'Enter your PIN to open the app.',
    setupTitle: 'Create a PIN',
    setupDescription:
      'You will need this PIN every time you open the app on this computer.',
    changeTitle: 'Lock settings',
    changeDescription:
      'Enter your current PIN. Leave the new PIN empty to keep it.',
    pin: 'PIN',
    currentPin: 'Current PIN',
    newPin: 'New PIN',
    confirmPin: 'Repeat PIN',
    timeout: 'Lock after minutes of inactivity (0 = never)',
    unlock: 'Unlock',
    save: 'Save',
    showSettings: 'Lock settings',
    hideSettings: 'Back',
    wrongPin: 'Wrong PIN.',
    tooShort: (min: number) => `The PIN needs at least ${min} characters.`,
    mismatch: 'The two PINs do not match.',
    badTimeout: 'Enter a number of minutes between 0 and 1440.',
    throttled: (seconds: number) =>
      `Too many attempts. Try again in ${seconds} s.`,
    failed: 'Something went wrong. Try again.',
  },
  es: {
    unlockTitle: 'Aplicación bloqueada',
    unlockDescription: 'Introduce tu PIN para abrir la aplicación.',
    setupTitle: 'Crea un PIN',
    setupDescription:
      'Necesitarás este PIN cada vez que abras la aplicación en este ordenador.',
    changeTitle: 'Ajustes de bloqueo',
    changeDescription:
      'Introduce tu PIN actual. Deja el PIN nuevo vacío para conservarlo.',
    pin: 'PIN',
    currentPin: 'PIN actual',
    newPin: 'PIN nuevo',
    confirmPin: 'Repite el PIN',
    timeout: 'Bloquear tras minutos de inactividad (0 = nunca)',
    unlock: 'Desbloquear',
    save: 'Guardar',
    showSettings: 'Ajustes de bloqueo',
    hideSettings: 'Volver',
    wrongPin: 'PIN incorrecto.',
    tooShort: (min: number) => `El PIN necesita al menos ${min} caracteres.`,
    mismatch: 'Los dos PIN no coinciden.',
    badTimeout: 'Introduce un número de minutos entre 0 y 1440.',
    throttled: (seconds: number) =>
      `Demasiados intentos. Vuelve a probar en ${seconds} s.`,
    failed: 'Algo ha fallado. Vuelve a intentarlo.',
  },
};

const locale = window.SignalContext.getResolvedMessagesLocale();
const t = locale.toLowerCase().startsWith('es') ? STRINGS.es : STRINGS.en;

function byId<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) {
    throw new Error(`Missing element #${id}`);
  }
  return element as T;
}

const form = byId<HTMLFormElement>('lock');
const title = byId('title');
const description = byId('description');
const pinLabel = byId('pin-label');
const pinInput = byId<HTMLInputElement>('pin');
const newPinRow = byId('new-pin-row');
const newPinInput = byId<HTMLInputElement>('new-pin');
const confirmRow = byId('confirm-row');
const confirmInput = byId<HTMLInputElement>('confirm');
const timeoutRow = byId('timeout-row');
const timeoutInput = byId<HTMLInputElement>('timeout');
const errorBox = byId('error');
const toggleButton = byId<HTMLButtonElement>('toggle');
const submitButton = byId<HTMLButtonElement>('submit');

byId('new-pin-label').textContent = t.newPin;
byId('confirm-label').textContent = t.confirmPin;
byId('timeout-label').textContent = t.timeout;

type ViewType = 'setup' | 'unlock' | 'change';

let view: ViewType = 'unlock';
let minPinLength = 4;
let busy = false;
let retryAt = 0;
let retryTimer: ReturnType<typeof setInterval> | undefined;

function render(): void {
  title.textContent = t[`${view}Title`];
  description.textContent = t[`${view}Description`];
  pinLabel.textContent = view === 'change' ? t.currentPin : t.pin;
  submitButton.textContent = view === 'unlock' ? t.unlock : t.save;

  newPinRow.hidden = view !== 'change';
  confirmRow.hidden = view === 'unlock';
  timeoutRow.hidden = view === 'unlock';

  toggleButton.hidden = view === 'setup';
  toggleButton.textContent =
    view === 'change' ? t.hideSettings : t.showSettings;

  updateDisabled();
}

function updateDisabled(): void {
  // Creating a PIN is never throttled; everything else checks the current one
  const throttled = view !== 'setup' && retryAt > Date.now();
  submitButton.disabled = busy || throttled;
}

function showError(message: string): void {
  errorBox.textContent = message;
}

function startThrottle(retryAfterMs: number): void {
  retryAt = Date.now() + retryAfterMs;
  if (retryTimer != null) {
    clearInterval(retryTimer);
  }

  const tick = () => {
    const remaining = retryAt - Date.now();
    if (remaining <= 0) {
      if (retryTimer != null) {
        clearInterval(retryTimer);
        retryTimer = undefined;
      }
      showError('');
    } else {
      showError(t.throttled(Math.ceil(remaining / 1000)));
    }
    updateDisabled();
  };

  retryTimer = setInterval(tick, 1000);
  tick();
}

function handleFailure(result: AppLockResultType): void {
  if (result.ok) {
    return;
  }
  pinInput.value = '';
  pinInput.focus();

  if (result.retryAfterMs > 0) {
    startThrottle(result.retryAfterMs);
  } else if (result.reason === 'wrong-pin') {
    showError(t.wrongPin);
  } else {
    showError(t.failed);
  }
}

function readTimeout(): number | undefined {
  const value = Number(timeoutInput.value);
  if (
    timeoutInput.value.trim() === '' ||
    !Number.isInteger(value) ||
    value < 0 ||
    value > 1440
  ) {
    return undefined;
  }
  return value;
}

async function submit(): Promise<AppLockResultType | undefined> {
  if (view === 'unlock') {
    return window.AppLock.unlock(pinInput.value);
  }

  const timeoutMinutes = readTimeout();
  if (timeoutMinutes == null) {
    showError(t.badTimeout);
    return undefined;
  }

  const newPin = view === 'setup' ? pinInput.value : newPinInput.value;
  const isChangingPin = view === 'setup' || newPin !== '';
  if (isChangingPin) {
    if (newPin.length < minPinLength) {
      showError(t.tooShort(minPinLength));
      return undefined;
    }
    if (newPin !== confirmInput.value) {
      showError(t.mismatch);
      return undefined;
    }
  }

  if (view === 'setup') {
    return window.AppLock.setup(newPin, timeoutMinutes);
  }
  return window.AppLock.change(pinInput.value, newPin, timeoutMinutes);
}

form.addEventListener('submit', event => {
  event.preventDefault();
  if (submitButton.disabled) {
    return;
  }

  void (async () => {
    busy = true;
    updateDisabled();
    showError('');
    try {
      const result = await submit();
      // On success the main process closes this window.
      if (result && !result.ok) {
        handleFailure(result);
      }
    } catch {
      showError(t.failed);
    } finally {
      busy = false;
      updateDisabled();
    }
  })();
});

toggleButton.addEventListener('click', () => {
  view = view === 'change' ? 'unlock' : 'change';
  newPinInput.value = '';
  confirmInput.value = '';
  if (retryAt <= Date.now()) {
    showError('');
  }
  render();
  pinInput.focus();
});

async function init(): Promise<void> {
  const state: AppLockStateType = await window.AppLock.getState();
  view = state.mode;
  minPinLength = state.minPinLength;
  timeoutInput.value = String(state.timeoutMinutes);
  render();
  if (state.retryAfterMs > 0) {
    startThrottle(state.retryAfterMs);
  }
  pinInput.focus();
}

void init();
